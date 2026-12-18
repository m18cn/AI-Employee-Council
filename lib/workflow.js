/**
 * author ：m18cn
 * 更改时间：2026-12-16 12:40:00
 * 更新·新增：新建；六阶段决策状态机（检查点、暂停/恢复、重试、重新讨论、审批）
 * return：createWorkflow
 */
import {
  ACTIVE_STATUSES, DEFAULT_CONFIG, DEFAULT_MAX_ROUNDS, DIMENSIONS, MAX_ROUNDS_OPTION, MAX_TEAM, MIN_TEAM,
  EXECUTION_STATUS, POST_DISCUSSION_STATUSES, REVIEWERS, REVIEW_SCOPE_LABEL, SNAPSHOT_SCHEMA_VERSION,
  STAGE_FLOW, STATUS, WEIGHTS, WORKFLOW_VERSION,
} from './constants.js'
import { clampText, parseJsonObject } from './json.js'
import { nowIso } from './store.js'
import {
  normalizePromptTemplateIds, PROMPT_TEMPLATE_LIBRARY_VERSION, promptTemplatesFor,
} from './prompt-templates.js'
import {
  composeEmployeeRules, roleTemplateFor, ROLE_TEMPLATE_LIBRARY_VERSION,
} from './role-templates.js'
import {
  buildDecisionGraph, DECISION_MAP_SCHEMA_VERSION, listDecisionMapCandidates,
} from './decision-map.js'
import {
  buildAnalysisPrompt, buildConsolidationPrompt, buildDevilAdvocatePrompt, buildDiscussionPrompt,
  buildFactCheckPrompt, buildPlanPrompt, buildProposalDraftPrompt, buildTranscriptArchive, buildVotingPrompt,
  devilAdvocateSystemPrompt, employeeLabel, employeeSystemPrompt, factCheckerSystemPrompt,
  knowledgeForTask, moderatorConsolidationSystem, moderatorPlanSystem,
} from './prompts.js'
import {
  computeBallotTotals, computeVoteResult, validateAnalysis, validateBallot, validateConsolidated,
  validateDevilAdvocate, validateDiscussion, validateFactCheck, validatePlan, validateProposalDraft,
} from './protocol.js'

export class ControlError extends Error {
  constructor(reason) {
    super(reason === 'cancelled' ? '任务已取消' : '任务已暂停')
    this.name = 'ControlError'
    this.reason = reason
  }
}

export class ReopenSignal extends Error {
  constructor() {
    super('老板追加要求，重新进入讨论')
    this.name = 'ReopenSignal'
  }
}

export class StageFailure extends Error {
  constructor(message, info) {
    super(message)
    this.name = 'StageFailure'
    this.info = info || {}
  }
}

const INTERRUPT = Symbol('interrupt')

function clean(value, max) {
  return (typeof value === 'string' ? value : value == null ? '' : String(value)).trim().slice(0, max)
}

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function classifyInterrupt(task) {
  if (task.cancelRequested) return new ControlError('cancelled')
  if (task.pauseRequested) return new ControlError('paused')
  if (task.reopenRequested && POST_DISCUSSION_STATUSES.includes(task.status)) return new ReopenSignal()
  return null
}

function repairPrompt(prompt, error, raw) {
  return [
    prompt,
    '',
    '【重试要求】',
    `你上一次的尝试未通过校验或调用失败：${clampText(error, 800)}`,
    raw ? `上一次输出（截断）：\n${clampText(raw, 1800)}` : '',
    '请直接输出一个满足上述字段要求的合法 JSON 对象，不要输出任何其他文字或 Markdown 代码块。',
  ].filter(Boolean).join('\n')
}

export function createWorkflow(options) {
  const { store, driver, knowledge } = options
  const config = { ...DEFAULT_CONFIG, ...(options.config || {}) }
  const now = options.now || nowIso
  const logger = options.logger || console
  const runners = new Map()
  const live = new Map()
  // 全局 Agent 并发闸门：跨圆桌共享配额，等待者按 FIFO 出队。
  const agentLimit = Math.max(1, Number(config.maxConcurrency) || 1)
  const agentQueue = []
  let agentActive = 0

  function releaseAgentSlot() {
    agentActive = Math.max(0, agentActive - 1)
    while (agentActive < agentLimit && agentQueue.length) {
      const entry = agentQueue.shift()
      entry.signal?.removeEventListener('abort', entry.onAbort)
      if (entry.signal?.aborted) {
        entry.reject(new Error('运行被中止'))
        continue
      }
      agentActive += 1
      entry.resolve(releaseAgentSlot)
    }
  }

  function acquireAgentSlot(signal) {
    if (signal?.aborted) return Promise.reject(new Error('运行被中止'))
    if (agentActive < agentLimit) {
      agentActive += 1
      return Promise.resolve(releaseAgentSlot)
    }
    return new Promise((resolve, reject) => {
      const entry = { resolve, reject, signal, onAbort: null }
      entry.onAbort = () => {
        const index = agentQueue.indexOf(entry)
        if (index >= 0) agentQueue.splice(index, 1)
        reject(new Error('运行被中止'))
      }
      signal?.addEventListener('abort', entry.onAbort, { once: true })
      agentQueue.push(entry)
    })
  }

  if (typeof store.recordKnowledgeVersions === 'function') store.recordKnowledgeVersions(knowledge)

  function snapshotPromptTemplates(ids) {
    return promptTemplatesFor(ids).map((template) => ({
      id: template.id, name: template.name, domain: template.domain, stage: template.stage,
      action: [...(template.action || [])], labels: [...(template.labels || [])], body: template.body,
    }))
  }

  function buildTaskSnapshot(team, promptTemplateIds, maxRounds, minProposals, budget, budgetCurrency, capturedAt) {
    const skillIds = new Set(team.flatMap((emp) => emp.skills || []))
    const skillVersions = {}
    for (const id of skillIds) {
      const skill = knowledge.skillMap.get(id)
      if (skill) skillVersions[id] = skill.version || null
    }
    const snapshotEmployees = team.map((emp) => {
      const roleTemplate = roleTemplateFor(emp)
      const personalRules = emp.agentsMd || ''
      return {
        id: emp.id, name: emp.name, role: emp.role, roleCategory: emp.roleCategory || '',
        version: Number(emp.version) || 1, skills: [...(emp.skills || [])],
        model: emp.model ? { ...emp.model } : null,
        roleTemplateKey: roleTemplate.key,
        roleTemplateTitle: roleTemplate.title,
        roleTemplate: roleTemplate.content,
        roleTemplateSource: roleTemplate.source,
        roleTemplateVersion: roleTemplate.version,
        personalRules,
        effectiveRules: composeEmployeeRules({
          companyRules: knowledge.rules,
          roleTemplate: roleTemplate.content,
          personalRules,
        }),
      }
    })
    return {
      schemaVersion: SNAPSHOT_SCHEMA_VERSION,
      capturedAt,
      employees: snapshotEmployees,
      employeeVersions: Object.fromEntries(team.map((emp) => [emp.id, Number(emp.version) || 1])),
      skillVersions,
      rules: knowledge.rules,
      skills: Object.fromEntries([...skillIds].map((id) => {
        const skill = knowledge.skillMap.get(id)
        return skill ? [id, {
          id: skill.id, name: skill.name, title: skill.title, description: skill.description,
          content: skill.content, version: skill.version || null,
        }] : null
      }).filter(Boolean)),
      rulesVersion: knowledge.rulesVersion || null,
      roleTemplateLibraryVersion: ROLE_TEMPLATE_LIBRARY_VERSION,
      promptTemplateLibraryVersion: PROMPT_TEMPLATE_LIBRARY_VERSION,
      promptTemplates: snapshotPromptTemplates(promptTemplateIds),
      experiences: Object.fromEntries(team.map((emp) => [
        emp.id,
        typeof store.listEmployeeExperiences === 'function'
          ? store.listEmployeeExperiences(emp.id, { confirmedOnly: true }).slice(0, 20)
          : [],
      ])),
      weights: { ...WEIGHTS },
      dimensions: DIMENSIONS.map((dim) => ({ ...dim })),
      workflow: {
        version: WORKFLOW_VERSION,
        stageFlow: [...STAGE_FLOW],
        maxRounds,
        minProposals,
        maxConcurrency: Number(config.maxConcurrency) || 2,
        runTimeoutMs: Number(config.runTimeoutMs) || 180000,
        maxAttempts: Number(config.maxAttempts) || 2,
        hardMaxRounds: Number(config.hardMaxRounds) || 8,
        budget,
        budgetCurrency,
        costCurrency: clean(config.costCurrency || 'USD', 12) || 'USD',
      },
    }
  }

  function mergePromptTemplateSnapshot(task, ids) {
    if (!task.snapshot || typeof task.snapshot !== 'object') return
    const existing = new Map((task.snapshot.promptTemplates || []).map((template) => [template.id, template]))
    for (const template of snapshotPromptTemplates(ids)) {
      if (!existing.has(template.id)) existing.set(template.id, template)
    }
    task.snapshot.promptTemplates = [...existing.values()]
  }

  function normalizeTextList(value, maxItems = 20, maxLength = 300) {
    const source = Array.isArray(value)
      ? value
      : typeof value === 'string' ? value.split(/[\n,，;；]+/) : []
    const seen = new Set()
    const result = []
    for (const item of source) {
      const text = clean(item, maxLength)
      if (!text || seen.has(text)) continue
      seen.add(text)
      result.push(text)
      if (result.length >= maxItems) break
    }
    return result
  }

  function normalizeExecutionDate(value) {
    if (value == null || value === '') return null
    const text = clean(value, 80)
    if (!text) return null
    if (Number.isNaN(Date.parse(text))) throw new Error('计划时间格式不合法')
    return text
  }

  function normalizeProgress(value, fallback = 0) {
    if (value == null || value === '') return fallback
    const number = Number(value)
    if (!Number.isFinite(number)) throw new Error('progress 必须为数字')
    return Math.max(0, Math.min(100, Math.round(number)))
  }

  function normalizeExecutionField(field, value) {
    switch (field) {
      case 'name': return clean(value, 120)
      case 'title': return clean(value, 300)
      case 'description': return clean(value, 1600)
      case 'moduleName': return clean(value, 120)
      case 'featureName': return clean(value, 120)
      case 'technicalDesign': return clean(value, 2000)
      case 'subfeatures':
      case 'testTasks': return normalizeTextList(value, 20, 300)
      case 'duration': return clean(value, 80)
      case 'owner': return clean(value, 80)
      case 'dependsOn': return normalizeTextList(value, 20, 120)
      case 'blockers': return normalizeTextList(value, 20, 300)
      case 'plannedStart':
      case 'plannedEnd': return normalizeExecutionDate(value)
      case 'progress': return normalizeProgress(value, 0)
      case 'acceptance': return clean(value, 500)
      case 'status': {
        const status = clean(value, 40)
        if (!Object.values(EXECUTION_STATUS).includes(status)) throw new Error(`执行状态不合法：${status}`)
        return status
      }
      default: return value
    }
  }

  function featureAcceptanceFor(content, moduleName, featureName) {
    for (const module of asArray(content?.modules)) {
      if (moduleName && clean(module.name, 200) !== moduleName) continue
      for (const feature of asArray(module.features)) {
        if (featureName && clean(feature.name, 200) !== featureName) continue
        const criteria = asArray(feature.acceptanceCriteria).map((item) => clean(item, 300)).filter(Boolean).join('；')
        if (criteria) return criteria
      }
    }
    return ''
  }

  function buildExecution(task, timestamp) {
    const decision = task.decision
    const cycle = currentCycle(task)
    const plan = decision ? cycle?.plans?.[decision.proposalId] : null
    const content = plan?.content
    if (!content || typeof content !== 'object') throw new Error('当前批准方案没有可用的执行计划')
    const defaultOwner = Array.isArray(content.team) && content.team[0]?.role
      ? clean(content.team[0].role, 80)
      : ''
    const defaultAcceptance = Array.isArray(content.successCriteria) && content.successCriteria.length
      ? content.successCriteria.map((item) => clean(item, 300)).filter(Boolean).join('；')
      : '按阶段交付物验收'
    let taskSeq = 0
    const stages = (Array.isArray(content.phases) ? content.phases : []).map((phase, index) => {
      const stageAcceptance = clean(phase?.acceptance, 500)
        || normalizeTextList(phase?.deliverables, 8, 300).join('；')
        || defaultAcceptance
      const owner = clean(phase?.owner, 80) || defaultOwner
      const tasks = asArray(phase?.tasks).map((source) => {
        const task = typeof source === 'string' ? { title: source } : (source && typeof source === 'object' ? source : {})
        const title = clean(task.title || task.name || task.detail, 300)
        if (!title) return null
        taskSeq += 1
        const moduleName = clean(task.module || task.moduleName, 120)
        const featureName = clean(task.feature || task.featureName, 120)
        return {
          id: `exec-task-${taskSeq}`,
          title,
          description: clean(task.description || task.detail, 1600),
          moduleName,
          featureName,
          subfeatures: normalizeTextList(task.subfeatures, 20, 300),
          technicalDesign: clean(task.technicalDesign, 2000),
          testTasks: normalizeTextList(task.testTasks, 20, 300),
          owner,
          dependsOn: [],
          plannedStart: null,
          plannedEnd: null,
          progress: 0,
          blockers: [],
          acceptance: clean(task.acceptance, 500)
            || featureAcceptanceFor(content, moduleName, featureName)
            || stageAcceptance,
          status: EXECUTION_STATUS.NOT_STARTED,
          updatedAt: timestamp,
        }
      }).filter(Boolean)
      return {
        id: `stage-${index + 1}`,
        name: clean(phase?.name, 120) || `阶段 ${index + 1}`,
        duration: clean(phase?.duration, 80),
        owner,
        dependsOn: [],
        plannedStart: null,
        plannedEnd: null,
        progress: 0,
        blockers: [],
        acceptance: stageAcceptance,
        status: EXECUTION_STATUS.NOT_STARTED,
        updatedAt: timestamp,
        tasks,
      }
    })
    if (!stages.length) throw new Error('执行计划没有可跟踪的阶段')
    return {
      id: `execution-${task.id}`,
      taskId: task.id,
      decisionId: decision.id,
      proposalId: decision.proposalId,
      proposalTitle: decision.proposalTitle,
      planVersion: plan.version ?? cycle?.cycle ?? null,
      status: EXECUTION_STATUS.NOT_STARTED,
      progress: 0,
      createdAt: timestamp,
      startedAt: null,
      completedAt: null,
      updatedAt: timestamp,
      modules: asArray(content.modules).map((module) => ({
        name: clean(module.name, 200),
        description: clean(module.description, 1200),
        features: asArray(module.features).map((feature) => ({
          name: clean(feature.name, 200),
          description: clean(feature.description, 1200),
          subfeatures: asArray(feature.subfeatures).map((item) => clean(item, 300)).filter(Boolean),
          technicalDesign: clean(feature.technicalDesign, 2000),
          developmentTasks: asArray(feature.developmentTasks).map((item) => clean(item, 300)).filter(Boolean),
          testTasks: asArray(feature.testTasks).map((item) => clean(item, 300)).filter(Boolean),
          acceptanceCriteria: asArray(feature.acceptanceCriteria).map((item) => clean(item, 300)).filter(Boolean),
          deliverables: asArray(feature.deliverables).map((item) => clean(item, 300)).filter(Boolean),
        })),
      })),
      stages,
      changeLog: [],
      changeSeq: 0,
    }
  }

  function recomputeStageFromTasks(stage) {
    if (!stage || !Array.isArray(stage.tasks) || !stage.tasks.length) return
    stage.progress = Math.round(stage.tasks.reduce((sum, entry) => sum + (Number(entry.progress) || 0), 0) / stage.tasks.length)
    if (stage.status === EXECUTION_STATUS.CANCELLED) return
    const statuses = stage.tasks.map((entry) => entry.status)
    if (statuses.every((status) => status === EXECUTION_STATUS.CANCELLED)) stage.status = EXECUTION_STATUS.CANCELLED
    else if (statuses.every((status) => status === EXECUTION_STATUS.COMPLETED)) stage.status = EXECUTION_STATUS.COMPLETED
    else if (statuses.some((status) => status === EXECUTION_STATUS.BLOCKED)) stage.status = EXECUTION_STATUS.BLOCKED
    else if (statuses.some((status) => status === EXECUTION_STATUS.IN_PROGRESS
      || status === EXECUTION_STATUS.COMPLETED) || stage.tasks.some((entry) => Number(entry.progress) > 0)) {
      stage.status = EXECUTION_STATUS.IN_PROGRESS
    } else stage.status = EXECUTION_STATUS.NOT_STARTED
  }

  function recomputeExecution(task) {
    const execution = task.execution
    if (!execution) return
    const stages = Array.isArray(execution.stages) ? execution.stages : []
    execution.progress = stages.length
      ? Math.round(stages.reduce((sum, stage) => sum + (Number(stage.progress) || 0), 0) / stages.length)
      : 0
    const active = stages.filter((stage) => stage.status !== EXECUTION_STATUS.CANCELLED)
    const timestamp = now()
    if (!active.length) {
      execution.status = EXECUTION_STATUS.CANCELLED
    } else if (active.every((stage) => stage.status === EXECUTION_STATUS.COMPLETED)) {
      execution.status = EXECUTION_STATUS.COMPLETED
    } else if (active.some((stage) => stage.status === EXECUTION_STATUS.IN_PROGRESS
      || stage.status === EXECUTION_STATUS.COMPLETED || Number(stage.progress) > 0)) {
      execution.status = EXECUTION_STATUS.IN_PROGRESS
    } else if (active.some((stage) => stage.status === EXECUTION_STATUS.BLOCKED)) {
      execution.status = EXECUTION_STATUS.BLOCKED
    } else {
      execution.status = EXECUTION_STATUS.NOT_STARTED
    }
    if (execution.status === EXECUTION_STATUS.COMPLETED) {
      execution.completedAt = execution.completedAt || timestamp
      task.status = STATUS.COMPLETED
    } else if ([EXECUTION_STATUS.IN_PROGRESS, EXECUTION_STATUS.BLOCKED].includes(execution.status)
      || execution.startedAt) {
      execution.completedAt = null
      task.status = STATUS.IN_EXECUTION
    }
    execution.updatedAt = timestamp
  }

  function ensureDecisionMap(task) {
    if (!task.decisionMap || typeof task.decisionMap !== 'object') {
      task.decisionMap = {
        schemaVersion: DECISION_MAP_SCHEMA_VERSION,
        createdAt: now(),
        updatedAt: now(),
        versionSeq: 0,
        activeVersionId: null,
        versions: [],
      }
    }
    const map = task.decisionMap
    map.schemaVersion = map.schemaVersion || DECISION_MAP_SCHEMA_VERSION
    if (!Array.isArray(map.versions)) map.versions = []
    map.versionSeq = Math.max(Number(map.versionSeq) || 0, map.versions.length)
    return map
  }

  function versionSummary(version) {
    return {
      id: version.id,
      version: version.version,
      createdAt: version.createdAt,
      reason: version.reason,
      trigger: version.trigger,
      candidateKey: version.candidateKey,
      cycle: version.cycle,
      proposalId: version.proposalId,
      proposalTitle: version.proposalTitle,
      active: Boolean(version.active),
      nodeCount: Array.isArray(version.nodes) ? version.nodes.length : 0,
      edgeCount: Array.isArray(version.edges) ? version.edges.length : 0,
      executionStatus: version.executionStatus || null,
      executionProgress: version.executionProgress ?? null,
    }
  }

  function createDecisionMapSnapshot(task, options = {}) {
    if (!task.decision) throw new Error('任务尚未批准方案，无法生成正式决策关系图')
    const experiences = typeof store.listExperiencesByTask === 'function'
      ? store.listExperiencesByTask(task.id)
      : []
    const graph = buildDecisionGraph(task, { experiences })
    if (!graph) throw new Error('当前没有可用的方案关系图')
    const map = ensureDecisionMap(task)
    map.versionSeq = (Number(map.versionSeq) || 0) + 1
    const version = {
      id: `decision-map-v${map.versionSeq}`,
      version: map.versionSeq,
      createdAt: now(),
      reason: clean(options.reason, 500) || '决策关系图版本',
      trigger: clean(options.trigger, 80) || 'manual',
      candidateKey: graph.candidateKey,
      cycle: graph.cycle,
      proposalId: graph.proposalId,
      proposalTitle: graph.proposalTitle,
      active: true,
      schemaVersion: graph.schemaVersion,
      nodes: graph.nodes,
      edges: graph.edges,
      executionStatus: graph.executionStatus,
      executionProgress: graph.executionProgress,
    }
    for (const existing of map.versions) existing.active = false
    map.versions.push(version)
    map.activeVersionId = version.id
    map.updatedAt = version.createdAt
    return version
  }

  function getDecisionMap(taskId, options = {}) {
    const task = loadTask(taskId)
    const experiences = typeof store.listExperiencesByTask === 'function'
      ? store.listExperiencesByTask(task.id)
      : []
    const graph = buildDecisionGraph(task, { ...options, experiences })
    const map = task.decisionMap && typeof task.decisionMap === 'object' ? task.decisionMap : null
    return {
      graph,
      candidates: listDecisionMapCandidates(task),
      versions: map && Array.isArray(map.versions) ? map.versions.map(versionSummary) : [],
      activeVersionId: map?.activeVersionId || null,
    }
  }

  function getDecisionMapVersion(taskId, versionId) {
    const task = loadTask(taskId)
    const id = clean(versionId, 120)
    if (!id) return null
    return (task.decisionMap?.versions || []).find((version) => version.id === id) || null
  }

  function snapshotDecisionMap(taskId, reason = '') {
    const task = loadTask(taskId)
    const version = createDecisionMapSnapshot(task, { reason, trigger: 'manual' })
    logEvent(task, 'decision-map', `已保存决策关系图版本 v${version.version}`)
    save(task)
    return { task, version }
  }

  function createDecisionRecord(timestamp) {
    return {
      schemaVersion: SNAPSHOT_SCHEMA_VERSION,
      createdAt: timestamp,
      updatedAt: timestamp,
      keyAssumptions: [],
      reviews: { factChecker: null, devilAdvocate: null },
      decision: null,
      decisions: [],
      finalOutcome: {
        status: 'pending', actualResults: '', lessons: '', bossEvaluation: '', evaluatedAt: null,
      },
    }
  }

  function ensureDecisionRecord(task) {
    const fallback = createDecisionRecord(task.createdAt || now())
    if (!task.decisionRecord || typeof task.decisionRecord !== 'object') {
      task.decisionRecord = fallback
    } else {
      task.decisionRecord.schemaVersion = task.decisionRecord.schemaVersion || fallback.schemaVersion
      task.decisionRecord.createdAt = task.decisionRecord.createdAt || fallback.createdAt
      task.decisionRecord.updatedAt = task.decisionRecord.updatedAt || fallback.updatedAt
      if (!Array.isArray(task.decisionRecord.keyAssumptions)) task.decisionRecord.keyAssumptions = []
      if (!task.decisionRecord.reviews || typeof task.decisionRecord.reviews !== 'object') task.decisionRecord.reviews = fallback.reviews
      if (!task.decisionRecord.reviews.factChecker) task.decisionRecord.reviews.factChecker = null
      if (!task.decisionRecord.reviews.devilAdvocate) task.decisionRecord.reviews.devilAdvocate = null
      if (!Array.isArray(task.decisionRecord.decisions)) task.decisionRecord.decisions = []
      if (!task.decisionRecord.finalOutcome || typeof task.decisionRecord.finalOutcome !== 'object') task.decisionRecord.finalOutcome = fallback.finalOutcome
    }
    return task.decisionRecord
  }

  function roundCost(value) {
    return Math.round((Number(value) + Number.EPSILON) * 1e6) / 1e6
  }

  function normalizeModelRoute(value) {
    if (!value || typeof value !== 'object') return { provider: null, model: null, reasoningEffort: null }
    return {
      provider: clean(value.provider, 160) || null,
      model: clean(value.model, 200) || null,
      reasoningEffort: clean(value.reasoningEffort ?? value.reasoning_effort ?? '', 80) || null,
    }
  }

  function pricingForModel(model) {
    const table = config.modelPricing && typeof config.modelPricing === 'object' ? config.modelPricing : {}
    if (!model?.provider || !model?.model) return null
    for (const key of [`${model.provider}/${model.model}`, `${model.provider}:${model.model}`, model.model]) {
      const entry = table[key]
      if (!entry || typeof entry !== 'object') continue
      const inputPerMillion = Number(entry.inputPerMillion ?? entry.inputPer1M ?? entry.input)
      const outputPerMillion = Number(entry.outputPerMillion ?? entry.outputPer1M ?? entry.output)
      if (!Number.isFinite(inputPerMillion) || !Number.isFinite(outputPerMillion)) continue
      return {
        inputPerMillion, outputPerMillion,
        currency: clean(entry.currency || config.costCurrency || 'USD', 12) || 'USD',
      }
    }
    return null
  }

  function numberOrNull(value) {
    if (value === null || value === undefined || value === '') return null
    const number = Number(value)
    return Number.isFinite(number) ? number : null
  }

  function normalizeUsage(rawUsage, model) {
    if (!rawUsage || typeof rawUsage !== 'object') return null
    const inputTokens = numberOrNull(rawUsage.inputTokens)
    const outputTokens = numberOrNull(rawUsage.outputTokens)
    const totalTokens = numberOrNull(rawUsage.totalTokens)
      ?? (inputTokens != null || outputTokens != null ? (inputTokens || 0) + (outputTokens || 0) : null)
    let cost = numberOrNull(rawUsage.cost)
    let currency = clean(rawUsage.currency || '', 12) || null
    let costStatus = cost != null ? (clean(rawUsage.costStatus || '', 40) || 'reported') : 'pricing-unavailable'
    if (cost == null) {
      const pricing = pricingForModel(model)
      if (pricing && inputTokens != null && outputTokens != null) {
        cost = roundCost((inputTokens / 1000000) * pricing.inputPerMillion + (outputTokens / 1000000) * pricing.outputPerMillion)
        currency = pricing.currency
        costStatus = 'configured-pricing'
      }
    }
    const captured = inputTokens != null || outputTokens != null || totalTokens != null || cost != null
    return {
      inputTokens, outputTokens, totalTokens, cost, currency, costStatus, captured,
      cacheReadTokens: numberOrNull(rawUsage.cacheReadTokens),
      cacheWriteTokens: numberOrNull(rawUsage.cacheWriteTokens),
      reasoningTokens: numberOrNull(rawUsage.reasoningTokens),
    }
  }

  function emptyUsageBucket() {
    return { runs: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, cost: 0, costUnavailable: 0, currency: null }
  }

  function addUsageBucket(bucket, run) {
    bucket.runs += 1
    const usage = run.usage || {}
    const captured = usage.captured === true || usage.inputTokens != null || usage.outputTokens != null || usage.cost != null
    if (!captured) {
      if (run.ok === true) bucket.costUnavailable += 1
      return
    }
    bucket.inputTokens += numberOrNull(usage.inputTokens) || 0
    bucket.outputTokens += numberOrNull(usage.outputTokens) || 0
    bucket.totalTokens += numberOrNull(usage.totalTokens) || 0
    const cost = numberOrNull(usage.cost)
    if (cost == null) {
      bucket.costUnavailable += 1
      return
    }
    bucket.cost = roundCost(bucket.cost + cost)
    if (!bucket.currency && usage.currency) bucket.currency = usage.currency
  }

  function summarizeUsage(task) {
    const total = emptyUsageBucket()
    const byEmployee = {}
    const byStage = {}
    for (const run of task.agentRuns || []) {
      const employeeKey = run.employeeId || (run.reviewRole ? `review:${run.reviewRole}` : 'moderator')
      const stageKey = run.kind || 'unknown'
      if (!byEmployee[employeeKey]) byEmployee[employeeKey] = emptyUsageBucket()
      if (!byStage[stageKey]) byStage[stageKey] = emptyUsageBucket()
      addUsageBucket(total, run)
      addUsageBucket(byEmployee[employeeKey], run)
      addUsageBucket(byStage[stageKey], run)
    }
    return {
      updatedAt: now(),
      currency: clean(task.budgetCurrency || config.costCurrency || '', 12) || null,
      total, byEmployee, byStage,
    }
  }

  function updateUsageSummary(task) {
    task.usageSummary = summarizeUsage(task)
  }

  function normalizeBudget(value, fallbackCurrency) {
    const defaultCurrency = clean(fallbackCurrency || config.costCurrency || 'USD', 12) || 'USD'
    if (value == null || value === '') return { budget: null, budgetCurrency: defaultCurrency }
    const amount = typeof value === 'object' ? Number(value.amount ?? value.value ?? value.limit) : Number(value)
    const currency = clean(typeof value === 'object' ? value.currency || '' : '', 12) || defaultCurrency
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('任务预算 budget 必须是正数')
    return { budget: roundCost(amount), budgetCurrency: currency }
  }

  function assertBudget(task, phase) {
    const budget = Number(task.budget)
    if (!Number.isFinite(budget) || budget <= 0) return
    const summary = summarizeUsage(task)
    const spent = summary.total.cost
    const currency = task.budgetCurrency || config.costCurrency || 'USD'
    if (summary.total.costUnavailable > 0) {
      throw new StageFailure(
        `预算限制无法执行：${summary.total.costUnavailable} 次已执行运行缺少可用费用，请在 modelPricing 中配置模型价格`,
        { stage: task.status, code: 'budget-unverifiable', budget, spent, currency },
      )
    }
    const exceeded = phase === 'after' ? spent > budget : spent >= budget
    if (exceeded) {
      throw new StageFailure(`任务预算已用尽（已花费 ${spent}，预算 ${budget} ${currency}）`, {
        stage: task.status, code: 'budget-exceeded', budget, spent, currency,
      })
    }
  }

  function save(task) {
    task.updatedAt = now()
    store.saveTask(task)
  }

  function logEvent(task, type, text, extra = {}) {
    if (!Array.isArray(task.events)) task.events = []
    task.events.push({ at: now(), type, text, ...extra })
    if (task.events.length > 400) task.events.splice(0, task.events.length - 400)
  }

  function refreshTranscriptArchive(task) {
    const archive = buildTranscriptArchive(task, task.currentRound || 0, 26000)
    if (!archive) return task.transcriptArchive || null
    const existing = task.transcriptArchive
    const same = existing && Array.isArray(existing.archivedMessageIds)
      && existing.archivedMessageIds.length === archive.archivedMessageIds.length
      && existing.archivedMessageIds[existing.archivedMessageIds.length - 1] === archive.archivedMessageIds[archive.archivedMessageIds.length - 1]
    if (same) return existing
    task.transcriptArchive = { ...archive, updatedAt: now() }
    save(task)
    return task.transcriptArchive
  }

  function loadTask(taskId) {
    const id = clean(taskId, 80)
    const existing = live.get(id)
    if (existing) return existing
    const loaded = store.getTask(id)
    if (!loaded) throw new Error('任务不存在')
    ensureDecisionRecord(loaded)
    live.set(id, loaded)
    return loaded
  }

  function addMessage(task, fields) {
    task.messageSeq = (task.messageSeq || 0) + 1
    const message = {
      id: `m${task.messageSeq}`,
      taskId: task.id,
      discussionRound: fields.discussionRound ?? 0,
      senderId: fields.senderId,
      receiverId: fields.receiverId,
      messageType: fields.messageType,
      content: fields.content,
      referencedMessageIds: fields.referencedMessageIds || [],
      createdAt: now(),
    }
    if (fields.structured !== undefined) message.structured = fields.structured
    task.messages.push(message)
    return message
  }

  function setActive(task, key, info) {
    if (!task.activeRuns) task.activeRuns = {}
    task.activeRuns[key] = { key, ...info, startedAt: now() }
    save(task)
  }

  function clearActive(task, key) {
    if (!task.activeRuns) return
    if (key in task.activeRuns) {
      delete task.activeRuns[key]
      save(task)
    }
  }

  function createCycle(task) {
    task.cycleSeq = (task.cycleSeq || 0) + 1
    const cycle = {
      cycle: task.cycleSeq,
      createdAt: now(),
      closed: false,
      consolidation: null,
      drafts: {},
      proposals: [],
      frozenAt: null,
      reviews: { factChecker: null, devilAdvocate: null },
      ballots: {},
      voteResult: null,
      votesLocked: false,
      revealedAt: null,
      plans: {},
      plansAt: null,
    }
    if (!Array.isArray(task.cycles)) task.cycles = []
    task.cycles.push(cycle)
    task.proposalDrafts = {}
    save(task)
    return cycle
  }

  function currentCycle(task) {
    return Array.isArray(task.cycles) && task.cycles.length ? task.cycles[task.cycles.length - 1] : null
  }

  function ensureRound(task, roundNumber) {
    if (!Array.isArray(task.rounds)) task.rounds = []
    let round = task.rounds.find((item) => item.round === roundNumber)
    if (!round) {
      round = { round: roundNumber, startedAt: now(), endedAt: null, endReason: null, results: {}, materialized: false }
      task.rounds.push(round)
    }
    // 已开工的轮次不接受中途插入的老板要求；它们留给下一轮（追加要求必须开启新讨论轮次）。
    const startedWork = round.materialized || Object.keys(round.results || {}).length > 0
    if (!startedWork) {
      const unapplied = (task.bossNotes || []).filter((note) => note.appliedRound == null)
      for (const note of unapplied) {
        note.appliedRound = roundNumber
        addMessage(task, {
          discussionRound: roundNumber, senderId: 'boss', receiverId: 'public',
          messageType: 'boss-note', content: note.text,
        })
      }
    }
    task.currentRound = Math.max(task.currentRound || 0, roundNumber)
    save(task)
  }

  function pendingQuestions(task) {
    const messages = task.messages || []
    const questions = messages.filter((m) => (m.messageType === 'challenge' || m.messageType === 'question')
      && m.senderId !== 'boss' && m.receiverId !== 'public')
    return questions.filter((q) => !messages.some((r) => r !== q
      && r.senderId === q.receiverId
      && r.receiverId === q.senderId
      && Array.isArray(r.referencedMessageIds)
      && r.referencedMessageIds.includes(q.id)))
  }

  function materializeAnalyses(task) {
    if (task.analysis.materialized) return
    for (const emp of task.team) {
      const result = task.analysis.results[emp.id]
      if (!result) continue
      if ((task.messages || []).some((m) => m.messageType === 'analysis' && m.senderId === emp.id)) continue
      const message = addMessage(task, {
        discussionRound: 0, senderId: emp.id, receiverId: 'public',
        messageType: 'analysis', content: result.position, structured: result,
      })
      if (!task.positions[emp.id]) task.positions[emp.id] = []
      task.positions[emp.id].push({
        round: 0, phase: 'analysis', position: result.position, change: 'initial', reason: '',
        before: '', after: result.position, messageId: message.id, replyMessageIds: [], at: now(),
      })
    }
    task.analysis.materialized = true
    save(task)
  }

  function materializeRound(task, round) {
    if (round.materialized) return
    for (const emp of task.team) {
      const result = round.results[emp.id]
      if (!result) continue
      const statement = addMessage(task, {
        discussionRound: round.round, senderId: emp.id, receiverId: 'public',
        messageType: 'statement', content: result.statement,
        structured: { position: result.position, continueDebate: result.continueDebate, continueReason: result.continueReason },
      })
      if (!task.positions[emp.id]) task.positions[emp.id] = []
      const previous = task.positions[emp.id].slice(-1)[0]
      const before = previous?.position || ''
      const textChanged = before.trim() !== result.position.trim()
      // 模型明确声明 changed=false 时，文本扩写/措辞调整不应被记为观点修正。
      const changed = result.revisionChanged === false ? false : textChanged
      const positionEntry = {
        round: round.round, phase: 'discussion', position: result.position,
        change: changed ? 'modified' : 'retained',
        reason: changed ? (result.revisionReason || '') : (result.revisionReason || ''),
        before, after: result.position, messageId: statement.id, replyMessageIds: [], at: now(),
      }
      task.positions[emp.id].push(positionEntry)
      for (const reply of result.replies) {
        const message = addMessage(task, {
          discussionRound: round.round, senderId: emp.id, receiverId: reply.toEmployeeId,
          messageType: reply.type, content: reply.content, referencedMessageIds: reply.referencedMessageIds,
        })
        positionEntry.replyMessageIds.push(message.id)
      }
    }
    round.materialized = true
    round.endedAt = now()
    save(task)
  }

  function decideNextRound(task, round) {
    const unapplied = (task.bossNotes || []).filter((note) => note.appliedRound == null)
    const hardMax = Math.max(task.maxRounds, Number(config.hardMaxRounds) || 8)
    if (unapplied.length) {
      if (round.round < hardMax) return { continue: true, reason: 'boss-requirement' }
      return { continue: false, reason: 'max-rounds' }
    }
    if (round.round >= task.maxRounds) return { continue: false, reason: 'max-rounds' }
    if (pendingQuestions(task).length) return { continue: true, reason: 'pending-questions' }
    // 员工明确表示无需继续，且没有待回应问题时提前结束
    const anyContinue = task.team.some((emp) => round.results[emp.id]?.continueDebate)
    if (anyContinue) return { continue: true, reason: 'employees-requested-more' }
    return { continue: false, reason: 'sufficient' }
  }

  async function runValidated(task, signal, spec, validate) {
    let lastError = ''
    let lastRaw = ''
    const maxAttempts = Math.max(1, Number(spec.attempts || config.maxAttempts) || 1)
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const before = classifyInterrupt(task)
      if (before) throw before
      if (signal.aborted) throw classifyInterrupt(task) || new Error('运行被中止')
      assertBudget(task, 'before')
      const userPrompt = attempt === 1 ? spec.prompt : repairPrompt(spec.prompt, lastError, lastRaw)
      task.runSeq = (task.runSeq || 0) + 1
      const run = {
        id: `run-${task.runSeq}`, taskId: task.id, employeeId: spec.employeeId || null,
        kind: spec.kind, reviewRole: spec.reviewRole || null, round: spec.round ?? null, attempt,
        startedAt: now(), endedAt: null,
        sessionId: '', ok: false, error: '', output: '',
        model: { provider: null, model: null, reasoningEffort: null },
        usage: { inputTokens: null, outputTokens: null, totalTokens: null, cost: null, currency: null, captured: false },
      }
      task.agentRuns.push(run)
      setActive(task, spec.key, {
        kind: spec.kind, label: spec.label || spec.kind, employeeId: spec.employeeId || null,
        round: spec.round ?? null, attempt,
      })
      let releaseSlot = null
      try {
        releaseSlot = await acquireAgentSlot(signal)
        if (signal.aborted) throw classifyInterrupt(task) || new Error('运行被中止')
        const driverResult = await driver.run({
          taskId: task.id, kind: spec.kind, employeeId: spec.employeeId || null, round: spec.round ?? null,
          reviewRole: spec.reviewRole || null,
          systemPrompt: spec.systemPrompt, userPrompt, modelOverride: spec.modelOverride || null,
          signal, timeoutMs: config.runTimeoutMs, maxTokens: config.maxTokens,
          onAgentCreated: (info) => {
            if (info?.sessionId) run.sessionId = info.sessionId
            if (info?.provider || info?.model || info?.reasoningEffort) {
              run.model = normalizeModelRoute(info)
            }
            if (info?.sessionId || info?.provider || info?.model || info?.reasoningEffort) save(task)
          },
        })
        const raw = typeof driverResult === 'string'
          ? driverResult
          : typeof driverResult?.text === 'string' ? driverResult.text : ''
        if (driverResult && typeof driverResult === 'object') {
          if (driverResult.model) run.model = normalizeModelRoute({ ...run.model, ...driverResult.model })
          if (driverResult.usage) {
            const usage = normalizeUsage(driverResult.usage, run.model)
            if (usage) run.usage = usage
            updateUsageSummary(task)
            save(task)
          }
        }
        lastRaw = raw
        if (Number(task.budget) > 0 && !run.usage?.captured) {
          throw new StageFailure('预算限制无法执行：本次 Agent 运行未返回可用 usage', {
            stage: task.status, code: 'budget-unverifiable', budget: Number(task.budget),
            spent: summarizeUsage(task).total.cost, currency: task.budgetCurrency || config.costCurrency || 'USD',
          })
        }
        assertBudget(task, 'after')
        const parsed = parseJsonObject(raw)
        const result = validate(parsed)
        run.ok = true
        run.endedAt = now()
        run.output = clampText(raw, 6000)
        clearActive(task, spec.key)
        save(task)
        return result
      } catch (error) {
        run.endedAt = now()
        run.error = clampText(error?.message ? String(error.message) : String(error), 1200)
        clearActive(task, spec.key)
        const interrupt = classifyInterrupt(task)
        if (interrupt) throw interrupt
        if (signal.aborted) throw classifyInterrupt(task) || new Error('运行被中止')
        if (error instanceof StageFailure && String(error.info?.code || '').startsWith('budget-')) throw error
        lastError = run.error
        if (attempt >= maxAttempts) {
          throw new StageFailure(`「${spec.label || spec.kind}」在 ${maxAttempts} 次尝试后仍失败：${lastError}`, {
            stage: task.status, employeeId: spec.employeeId || null, kind: spec.kind,
            round: spec.round ?? null, attempts: attempt, message: lastError,
          })
        }
      } finally {
        if (releaseSlot) {
          const release = releaseSlot
          releaseSlot = null
          release()
        }
      }
    }
    throw new StageFailure('运行失败', { stage: task.status, employeeId: spec.employeeId || null, kind: spec.kind })
  }

  async function runPool(task, signal, items, worker) {
    if (!items.length) return
    const pool = new AbortController()
    const onAbort = () => pool.abort()
    if (signal.aborted) pool.abort()
    else signal.addEventListener('abort', onAbort, { once: true })
    let firstError = null
    const stop = (error) => {
      if (!firstError) firstError = error
      pool.abort()
    }
    const check = () => classifyInterrupt(task) || (signal.aborted ? (firstError || new Error('运行被中止')) : null)
    let index = 0
    const workers = Math.max(1, Math.min(items.length, Number(config.maxConcurrency) || 1))
    const runOne = async () => {
      for (;;) {
        const before = check()
        if (before) { stop(before); return }
        const my = index
        index += 1
        if (my >= items.length) return
        try {
          await worker(items[my], my, pool.signal)
        } catch (error) {
          if (error !== INTERRUPT) stop(error)
          return
        }
        const after = check()
        if (after) { stop(after); return }
      }
    }
    try {
      await Promise.all(Array.from({ length: workers }, () => runOne()))
    } finally {
      signal.removeEventListener('abort', onAbort)
    }
    if (firstError) throw firstError
    const after = check()
    if (after) throw after
  }

  async function stageAnalyzing(task, signal) {
    if (!task.analysis || typeof task.analysis !== 'object') task.analysis = { results: {}, materialized: false }
    if (!task.analysis.results) task.analysis.results = {}
    if (!task.analysis.startedAt) task.analysis.startedAt = now()
    const missing = task.team.filter((emp) => !task.analysis.results[emp.id])
    if (missing.length) {
      await runPool(task, signal, missing, async (emp, _index, poolSignal) => {
        const result = await runValidated(task, poolSignal, {
          key: emp.id, kind: 'analysis', employeeId: emp.id, round: 0,
          label: `独立分析 · ${employeeLabel(emp)}`,
          systemPrompt: employeeSystemPrompt(emp, knowledge, task),
          prompt: buildAnalysisPrompt(emp, task),
          modelOverride: emp.model,
        }, validateAnalysis)
        task.analysis.results[emp.id] = result
        save(task)
      })
    }
    if (task.team.some((emp) => !task.analysis.results[emp.id])) {
      throw new StageFailure('独立分析结果不完整', { stage: task.status })
    }
    materializeAnalyses(task)
    ensureRound(task, Math.max(1, task.currentRound || 1))
    task.status = STATUS.DISCUSSING
    logEvent(task, 'status', '独立分析完成，进入圆桌讨论')
    save(task)
  }

  async function stageDiscussing(task, signal) {
    for (let guard = 0; guard < 30; guard += 1) {
      const roundNumber = task.currentRound || 1
      ensureRound(task, roundNumber)
      refreshTranscriptArchive(task)
      const round = task.rounds.find((item) => item.round === roundNumber)
      const missing = task.team.filter((emp) => !round.results[emp.id])
      if (missing.length) {
        await runPool(task, signal, missing, async (emp, _index, poolSignal) => {
          const pending = pendingQuestions(task).filter((q) => q.receiverId === emp.id)
          const result = await runValidated(task, poolSignal, {
            key: emp.id, kind: 'discussion', employeeId: emp.id, round: roundNumber,
            label: `圆桌第 ${roundNumber} 轮 · ${employeeLabel(emp)}`,
            systemPrompt: employeeSystemPrompt(emp, knowledge, task),
            prompt: buildDiscussionPrompt(emp, task, roundNumber, pending),
            modelOverride: emp.model,
          }, (obj) => validateDiscussion(obj, { task, employee: emp, round: roundNumber, pending }))
          round.results[emp.id] = result
          save(task)
        })
      }
      if (task.team.some((emp) => !round.results[emp.id])) {
        throw new StageFailure(`第 ${roundNumber} 轮讨论仍有员工未完成`, { stage: task.status, round: roundNumber })
      }
      materializeRound(task, round)
      task.unresolvedQuestions = pendingQuestions(task).map((m) => ({
        id: m.id, senderId: m.senderId, receiverId: m.receiverId, type: m.messageType, content: clampText(m.content, 400),
      }))
      const decision = decideNextRound(task, round)
      if (decision.continue) {
        logEvent(task, 'round', `第 ${roundNumber} 轮结束，继续下一轮（${decision.reason}）`)
        ensureRound(task, roundNumber + 1)
        continue
      }
      round.endReason = decision.reason
      round.endedAt = now()
      task.discussionEndReason = decision.reason
      logEvent(task, 'round', `第 ${roundNumber} 轮结束，讨论结束（${decision.reason}）`)
      task.status = STATUS.PROPOSING
      save(task)
      return
    }
    throw new StageFailure('讨论轮次超过保护上限', { stage: task.status })
  }

  async function stageProposing(task, signal) {
    const minProposals = Math.min(4, Math.max(2, Number(task.minProposals) || 2))
    let cycle = currentCycle(task)
    if (!cycle || cycle.closed || cycle.voteResult) cycle = createCycle(task)
    if (!task.proposalDrafts) task.proposalDrafts = {}
    refreshTranscriptArchive(task)
    const missingDrafts = task.team.filter((emp) => !task.proposalDrafts[emp.id])
    if (missingDrafts.length) {
      await runPool(task, signal, missingDrafts, async (emp, _index, poolSignal) => {
        const draft = await runValidated(task, poolSignal, {
          key: emp.id, kind: 'proposal', employeeId: emp.id, round: task.currentRound || null,
          label: `方案草案 · ${employeeLabel(emp)}`,
          systemPrompt: employeeSystemPrompt(emp, knowledge, task),
          prompt: buildProposalDraftPrompt(emp, task),
          modelOverride: emp.model,
        }, validateProposalDraft)
        task.proposalDrafts[emp.id] = draft
        save(task)
      })
    }
    const drafts = task.team.filter((emp) => task.proposalDrafts[emp.id])
      .map((emp) => ({ employee: emp, draft: task.proposalDrafts[emp.id] }))
    if (drafts.length < 2) {
      throw new StageFailure(`可用方案草案只有 ${drafts.length} 个，无法形成多个候选方案`, { stage: task.status })
    }
    if (!cycle.consolidation?.done) {
      let consolidation
      try {
        const result = await runValidated(task, signal, {
          key: 'moderator:consolidation', kind: 'consolidation', employeeId: null, round: task.currentRound || null,
          label: '决策记录员 · 整合候选方案',
          systemPrompt: moderatorConsolidationSystem(knowledgeForTask(task, knowledge)),
          prompt: buildConsolidationPrompt(task, drafts),
          modelOverride: null,
        }, (obj) => ({ proposals: validateConsolidated(obj, task.team, minProposals) }))
        consolidation = { done: true, mode: 'moderator', proposals: result.proposals, at: now() }
      } catch (error) {
        if (error instanceof ControlError || error instanceof ReopenSignal) throw error
        consolidation = {
          done: true, mode: 'fallback', reason: clampText(error?.message || String(error), 600),
          proposals: drafts.map(({ employee, draft }) => ({ ...draft, sources: [employee.id] })),
          at: now(),
        }
        logEvent(task, 'fallback', `主持整合失败，直接采用员工方案草案：${consolidation.reason}`)
      }
      cycle.consolidation = consolidation
      save(task)
    }
    if (!cycle.proposals || !cycle.proposals.length) {
      const list = (cycle.consolidation.proposals || []).slice(0, 4).map((proposal, index) => ({ id: `p${index + 1}`, ...proposal }))
      if (list.length < minProposals) throw new StageFailure(`候选方案少于最低方案数 ${minProposals} 个`, { stage: task.status })
      cycle.proposals = list
      cycle.frozenAt = now()
      cycle.drafts = { ...task.proposalDrafts }
      task.proposalDrafts = {}
      save(task)
    }
    await ensureReviews(task, signal, cycle)
    task.status = STATUS.VOTING
    logEvent(task, 'status', `已冻结 ${cycle.proposals.length} 个候选方案，完成独立审查，进入独立密封投票`)
    save(task)
  }

  async function ensureReviews(task, signal, cycle) {
    if (!cycle.reviews || typeof cycle.reviews !== 'object') {
      cycle.reviews = { factChecker: null, devilAdvocate: null }
    }
    const roles = [REVIEWERS.factChecker.key, REVIEWERS.devilAdvocate.key]
    const missing = roles.filter((key) => !cycle.reviews[key])
    if (!missing.length) return cycle.reviews
    refreshTranscriptArchive(task)
    await runPool(task, signal, missing, async (roleKey, _index, poolSignal) => {
      const reviewer = REVIEWERS[roleKey]
      const isFactChecker = roleKey === REVIEWERS.factChecker.key
      const result = await runValidated(task, poolSignal, {
        key: `review:${roleKey}`,
        kind: 'review',
        reviewRole: reviewer.id,
        employeeId: null,
        round: task.currentRound || null,
        label: isFactChecker ? `独立审查 · ${reviewer.name}（${REVIEW_SCOPE_LABEL}）` : `独立审查 · ${reviewer.name}`,
        systemPrompt: isFactChecker
          ? factCheckerSystemPrompt(knowledgeForTask(task, knowledge))
          : devilAdvocateSystemPrompt(knowledgeForTask(task, knowledge)),
        prompt: isFactChecker ? buildFactCheckPrompt(task, cycle) : buildDevilAdvocatePrompt(task, cycle),
        modelOverride: null,
      }, (obj) => (isFactChecker ? validateFactCheck(obj, task, cycle) : validateDevilAdvocate(obj, cycle)))
      const report = { ...result, role: reviewer.key, reviewerId: reviewer.id, label: reviewer.name, at: now() }
      cycle.reviews[roleKey] = report
      const record = ensureDecisionRecord(task)
      record.reviews[roleKey] = report
      if (isFactChecker) {
        record.keyAssumptions = (result.keyAssumptions || []).map((item) => ({
          ...item, scopeLabel: REVIEW_SCOPE_LABEL,
        }))
      }
      record.updatedAt = now()
      save(task)
    })
    cycle.reviews.at = now()
    const record = ensureDecisionRecord(task)
    record.updatedAt = now()
    logEvent(task, 'review', `独立审查完成：事实核查（${REVIEW_SCOPE_LABEL}）与反方审查已写入决策记录`)
    save(task)
    return cycle.reviews
  }

  async function stageVoting(task, signal) {
    const cycle = currentCycle(task)
    if (!cycle || !cycle.proposals?.length) {
      throw new StageFailure('没有已冻结的候选方案，无法投票', { stage: task.status })
    }
    if (cycle.voteResult) {
      task.status = STATUS.PLANNING
      save(task)
      return
    }
    if (!cycle.ballots) cycle.ballots = {}
    const missing = task.team.filter((emp) => !cycle.ballots[emp.id])
    if (missing.length) {
      await runPool(task, signal, missing, async (emp, _index, poolSignal) => {
        const result = await runValidated(task, poolSignal, {
          key: emp.id, kind: 'vote', employeeId: emp.id, round: task.currentRound || null,
          label: `独立投票 · ${employeeLabel(emp)}`,
          systemPrompt: employeeSystemPrompt(emp, knowledge, task),
          prompt: buildVotingPrompt(emp, task, cycle),
          modelOverride: emp.model,
        }, (obj) => validateBallot(obj, cycle.proposals))
        const totals = computeBallotTotals(result, cycle.proposals)
        cycle.ballots[emp.id] = {
          id: `ballot-${cycle.cycle}-${emp.id}`,
          employeeId: emp.id, employeeName: emp.name, employeeRole: emp.role,
          cycle: cycle.cycle, sealed: true, revealed: false,
          ...result, totals, submittedAt: now(),
        }
        save(task)
      })
    }
    const absent = task.team.filter((emp) => !cycle.ballots[emp.id])
    if (absent.length) {
      throw new StageFailure(`仍有 ${absent.length} 名员工未提交选票`, { stage: task.status })
    }
    const ballots = task.team.map((emp) => cycle.ballots[emp.id]).filter(Boolean)
    const validBallots = ballots.filter((b) => !b.abstain && b.scores)
    const lockedAt = now()
    if (validBallots.length) {
      const result = computeVoteResult(cycle.proposals, ballots)
      cycle.voteResult = { ...result, computedAt: lockedAt, lockedAt }
    } else {
      cycle.voteResult = {
        weights: {}, proposalCount: cycle.proposals.length, ballotCount: ballots.length,
        validBallotCount: 0, abstentionCount: ballots.length, ranking: [], top: null, margin: null,
        allAbstain: true, computedAt: lockedAt, lockedAt,
      }
    }
    cycle.votesLocked = true
    cycle.revealedAt = lockedAt
    for (const ballot of ballots) { ballot.sealed = false; ballot.revealed = true; ballot.revealedAt = lockedAt }
    save(task)
    const top = cycle.voteResult.ranking[0]
    logEvent(task, 'vote', top
      ? `投票已全部提交并揭晓：第一名「${top.title}」${top.total} 分`
      : '投票已全部提交并揭晓：所有选票均为弃权，没有排名')
    task.status = STATUS.PLANNING
    save(task)
  }

  async function stagePlanning(task, signal) {
    const cycle = currentCycle(task)
    if (!cycle || !cycle.proposals?.length) {
      throw new StageFailure('没有可编制计划的候选方案', { stage: task.status })
    }
    if (!cycle.plans) cycle.plans = {}
    const missing = cycle.proposals.filter((proposal) => !cycle.plans[proposal.id])
    if (missing.length) {
      await runPool(task, signal, missing, async (proposal, _index, poolSignal) => {
        const plan = await runValidated(task, poolSignal, {
          key: `planner:${proposal.id}`, kind: 'plan', employeeId: null, round: task.currentRound || null,
          label: `执行计划 · ${proposal.title}`,
          systemPrompt: moderatorPlanSystem(knowledgeForTask(task, knowledge)),
          prompt: buildPlanPrompt(task, cycle, proposal),
          modelOverride: null,
        }, validatePlan)
        cycle.plans[proposal.id] = {
          proposalId: proposal.id, proposalTitle: proposal.title, version: cycle.cycle,
          content: plan, createdAt: now(),
        }
        save(task)
      })
    }
    if (cycle.proposals.some((proposal) => !cycle.plans[proposal.id])) {
      throw new StageFailure('仍有候选方案缺少执行计划', { stage: task.status })
    }
    cycle.plansAt = now()
    task.status = STATUS.PENDING_APPROVAL
    logEvent(task, 'status', '方案与执行计划已生成，等待老板审批')
    save(task)
  }

  async function runStage(task, signal) {
    switch (task.status) {
      case STATUS.CREATED:
        task.status = STATUS.TEAM_BUILDING
        save(task)
        return
      case STATUS.TEAM_BUILDING: {
        if (!Array.isArray(task.team) || task.team.length < MIN_TEAM) {
          throw new StageFailure('参与员工不足 2 人，无法组建决策团队', { stage: task.status })
        }
        task.startedAt = task.startedAt || now()
        task.status = STATUS.ANALYZING
        logEvent(task, 'status', `团队已组建（${task.team.length} 名员工），进入独立分析`)
        save(task)
        return
      }
      case STATUS.ANALYZING:
        await stageAnalyzing(task, signal)
        return
      case STATUS.DISCUSSING:
        await stageDiscussing(task, signal)
        return
      case STATUS.PROPOSING:
        await stageProposing(task, signal)
        return
      case STATUS.VOTING:
        await stageVoting(task, signal)
        return
      case STATUS.PLANNING:
        await stagePlanning(task, signal)
        return
      case STATUS.PENDING_APPROVAL:
      case STATUS.APPROVED:
        return 'stop'
      default:
        throw new Error(`无法从状态 ${task.status} 继续工作流`)
    }
  }

  function reopenForDiscussion(task, reason) {
    task.reopenRequested = false
    const cycle = currentCycle(task)
    if (cycle && !cycle.closed) {
      cycle.closed = true
      cycle.closedAt = now()
      cycle.closedReason = reason || '重新讨论'
    }
    task.status = STATUS.DISCUSSING
    task.discussionEndReason = null
    const nextRound = Math.max(1, (task.currentRound || 0) + 1)
    ensureRound(task, nextRound)
    logEvent(task, 'round', `${reason || '重新讨论'} → 开启第 ${nextRound} 轮讨论`)
    save(task)
  }

  async function loop(task, runner) {
    for (let guard = 0; guard < 80; guard += 1) {
      const interrupt = classifyInterrupt(task)
      if (interrupt) throw interrupt
      if (task.reopenRequested && POST_DISCUSSION_STATUSES.includes(task.status)) {
        reopenForDiscussion(task, '老板补充要求')
        continue
      }
      const stage = new AbortController()
      runner.stage = stage
      const onAbort = () => stage.abort()
      if (runner.ctrl.signal.aborted) stage.abort()
      else runner.ctrl.signal.addEventListener('abort', onAbort, { once: true })
      try {
        const outcome = await runStage(task, stage.signal)
        if (outcome === 'stop') return
      } catch (error) {
        if (error instanceof ReopenSignal || (task.reopenRequested && POST_DISCUSSION_STATUSES.includes(task.status))) {
          reopenForDiscussion(task, '老板补充要求')
          continue
        }
        throw error
      } finally {
        runner.ctrl.signal.removeEventListener('abort', onAbort)
        if (runner.stage === stage) runner.stage = null
      }
    }
    throw new Error('工作流超过最大状态转移次数')
  }

  async function execute(taskId, runner) {
    const task = loadTask(taskId)
    try {
      await loop(task, runner)
    } catch (error) {
      if (error instanceof ControlError) {
        if (task.cancelRequested) {
          task.status = STATUS.CANCELLED
          task.cancelledAt = now()
          task.cancelRequested = false
          task.pauseRequested = false
          logEvent(task, 'status', '任务已取消')
        } else {
          task.pausedFrom = ACTIVE_STATUSES.includes(task.status) ? task.status : (task.pausedFrom || STATUS.ANALYZING)
          task.status = STATUS.PAUSED
          task.pausedAt = now()
          task.pauseRequested = false
          logEvent(task, 'status', `任务已暂停（断点：${task.pausedFrom}）`)
        }
      } else if (error instanceof ReopenSignal) {
        reopenForDiscussion(task, '老板补充要求')
      } else {
        const info = error instanceof StageFailure ? error.info : {}
        task.failedFrom = ACTIVE_STATUSES.includes(task.status) ? task.status : (task.failedFrom || task.status)
        task.status = STATUS.FAILED
        task.failure = {
          ...info,
          stage: info.stage || task.failedFrom,
          message: clampText(error?.message || String(error), 1500),
          at: now(),
        }
        logEvent(task, 'error', `任务失败：${task.failure.message}`)
      }
    } finally {
      if (ACTIVE_STATUSES.includes(task.status)) {
        // 防御：任何未知退出都必须留下可恢复断点，不能停在「运行中」假象。
        task.pausedFrom = task.status
        task.status = STATUS.PAUSED
        task.pausedAt = now()
        logEvent(task, 'status', `任务运行中断（断点：${task.pausedFrom}）`)
      }
      task.activeRuns = {}
      task.pauseRequested = false
      save(task)
      live.delete(taskId)
    }
  }

  function start(taskId) {
    const existing = runners.get(taskId)
    if (existing) return existing.promise
    const lock = typeof store.acquireTaskLock === 'function' ? store.acquireTaskLock(taskId) : null
    if (typeof store.acquireTaskLock === 'function' && !lock) {
      throw new Error(`任务 ${taskId} 正在运行或运行锁被占用，无法重复启动`)
    }
    const runner = { ctrl: new AbortController(), stage: null, promise: null, lockToken: lock?.token || null }
    runner.promise = Promise.resolve()
      .then(() => execute(taskId, runner))
      .catch((error) => { logger.error?.('[ai-employee-council] runner crashed:', error) })
      .finally(() => {
        if (runners.get(taskId) === runner) runners.delete(taskId)
        if (runner.lockToken && typeof store.releaseTaskLock === 'function') {
          store.releaseTaskLock(taskId, runner.lockToken)
        }
      })
    runners.set(taskId, runner)
    return runner.promise
  }

  function recoverInterrupted() {
    for (const task of store.listTasks()) {
      if (!ACTIVE_STATUSES.includes(task.status) || runners.has(task.id)) continue
      task.pausedFrom = task.status
      task.status = STATUS.PAUSED
      task.pausedAt = now()
      task.pauseReason = '运行被中断（插件重载或进程退出）'
      task.activeRuns = {}
      task.pauseRequested = false
      logEvent(task, 'status', `恢复检查：任务原处于 ${task.pausedFrom}，标记为已暂停待继续`)
      save(task)
    }
  }

  function createTask(input) {
    const source = input && typeof input === 'object' ? input : {}
    const idempotencyKey = clean(source.idempotencyKey, 200)
    if (idempotencyKey && typeof store.getIdempotentTaskId === 'function') {
      const existingId = store.getIdempotentTaskId(idempotencyKey)
      const existing = existingId ? (live.get(existingId) || store.getTask(existingId)) : null
      if (existing) {
        if (!live.has(existing.id)) live.set(existing.id, existing)
        return existing
      }
    }
    const requirement = clean(source.requirement, 8000)
    if (requirement.length < 4) throw new Error('客户需求描述过短，请至少输入 4 个字符')
    const rawParentTaskId = clean(source.parentTaskId, 80)
    let parentTaskId = null
    if (rawParentTaskId) {
      const parent = store.getTask(rawParentTaskId)
      if (!parent) throw new Error(`来源圆桌不存在：${rawParentTaskId}`)
      parentTaskId = parent.id
    }
    const employees = store.listEmployees()
    const rawIds = Array.isArray(source.employeeIds) ? source.employeeIds : []
    const employeeIds = [...new Set(rawIds.map((id) => clean(id, 80)).filter(Boolean))]
    if (employeeIds.length < MIN_TEAM) throw new Error(`至少需要选择 ${MIN_TEAM} 名参与员工`)
    if (employeeIds.length > MAX_TEAM) throw new Error(`最多选择 ${MAX_TEAM} 名参与员工`)
    const team = []
    for (const id of employeeIds) {
      const employee = employees.find((emp) => emp.id === id)
      if (!employee) throw new Error(`员工不存在：${id}`)
      if (employee.enabled === false) throw new Error(`员工「${employee.name}」已停用，无法参与任务`)
      team.push({
        ...employee,
        version: Number(employee.version) || 1,
        skills: [...(employee.skills || [])],
        model: employee.model ? { ...employee.model } : null,
      })
    }
    let maxRounds = Number(source.maxRounds)
    if (!Number.isFinite(maxRounds)) maxRounds = DEFAULT_MAX_ROUNDS
    maxRounds = Math.min(MAX_ROUNDS_OPTION, Math.max(1, Math.round(maxRounds)))
    const id = store.newTaskId()
    const title = clean(source.title, 100) || `${requirement.replace(/\s+/g, ' ').slice(0, 34)}`
    const promptTemplateIds = normalizePromptTemplateIds(source.promptTemplateIds)
    const minProposals = Math.min(4, Math.max(2, Math.round(Number(source.minProposals) || 2)))
    const { budget, budgetCurrency } = normalizeBudget(source.budget, source.budgetCurrency ?? source.currency)
    const timestamp = now()
    const snapshot = buildTaskSnapshot(team, promptTemplateIds, maxRounds, minProposals, budget, budgetCurrency, timestamp)
    const task = {
      id, title, requirement, maxRounds, minProposals, budget, budgetCurrency, promptTemplateIds,
      parentTaskId,
      status: STATUS.CREATED,
      team, employeeIds: team.map((emp) => emp.id),
      snapshot,
      decisionRecord: createDecisionRecord(timestamp),
      createdAt: timestamp, updatedAt: timestamp,
      bossNotes: [], messages: [], messageSeq: 0, positions: {},
      analysis: { results: {}, startedAt: null, materialized: false },
      currentRound: 0, rounds: [], discussionEndReason: null, unresolvedQuestions: [],
      proposalDrafts: {}, cycles: [], cycleSeq: 0,
      activeRuns: {}, agentRuns: [], runSeq: 0, events: [],
      failure: null, pausedFrom: null, failedFrom: null, decision: null, approvalHistory: [],
      execution: null,
      decisionMap: null,
      pauseRequested: false, cancelRequested: false, reopenRequested: false,
      transcriptArchive: null, usageSummary: null,
    }
    task.usageSummary = summarizeUsage(task)
    live.set(id, task)
    if (idempotencyKey && typeof store.setIdempotentTaskId === 'function') {
      store.setIdempotentTaskId(idempotencyKey, id)
    }
    logEvent(task, 'status', '任务已创建，等待启动')
    save(task)
    if (source.autoStart !== false) start(id)
    return task
  }

  function getTask(taskId) {
    return loadTask(taskId)
  }

  function waitForIdle(taskId) {
    const runner = runners.get(taskId)
    return runner ? runner.promise : Promise.resolve()
  }

  async function shutdown() {
    const ids = [...runners.keys()]
    for (const id of ids) {
      const task = live.get(id)
      if (task) { task.pauseRequested = true; save(task) }
      runners.get(id)?.ctrl.abort()
    }
    await Promise.all(ids.map((id) => runners.get(id)?.promise).filter(Boolean))
  }

  function pause(taskId) {
    const task = loadTask(taskId)
    if (!ACTIVE_STATUSES.includes(task.status)) throw new Error(`当前状态（${task.status}）不能暂停`)
    const runner = runners.get(taskId)
    if (runner) {
      task.pauseRequested = true
      save(task)
      runner.ctrl.abort()
    } else {
      task.pausedFrom = task.status
      task.status = STATUS.PAUSED
      task.pausedAt = now()
      task.activeRuns = {}
      logEvent(task, 'status', `任务已暂停（断点：${task.pausedFrom}）`)
      save(task)
    }
    return task
  }

  function resume(taskId) {
    const task = loadTask(taskId)
    if (task.status !== STATUS.PAUSED) throw new Error('只有已暂停的任务可以继续')
    if (runners.has(taskId)) throw new Error('任务仍在停止中，请稍候')
    const previous = task.pausedFrom
    if (!ACTIVE_STATUSES.includes(previous)) throw new Error('暂停断点状态无效，无法继续')
    task.status = previous
    task.pausedFrom = null
    task.pausedAt = null
    task.pauseRequested = false
    task.cancelRequested = false
    if (task.reopenRequested && POST_DISCUSSION_STATUSES.includes(task.status)) {
      reopenForDiscussion(task, '老板补充要求')
    } else {
      logEvent(task, 'status', `继续运行（从 ${previous} 恢复）`)
      save(task)
    }
    start(taskId)
    return task
  }

  function cancel(taskId) {
    const task = loadTask(taskId)
    if (task.status === STATUS.CANCELLED) return task
    if (task.status === STATUS.APPROVED) throw new Error('已批准的任务不能取消')
    const runner = runners.get(taskId)
    if (runner) {
      task.cancelRequested = true
      task.pauseRequested = false
      save(task)
      runner.ctrl.abort()
    } else {
      task.status = STATUS.CANCELLED
      task.cancelledAt = now()
      task.activeRuns = {}
      logEvent(task, 'status', '任务已取消')
      save(task)
    }
    return task
  }

  function retry(taskId) {
    const task = loadTask(taskId)
    if (task.status !== STATUS.FAILED) throw new Error('只有失败的任务可以重试')
    if (runners.has(taskId)) throw new Error('任务仍在运行中')
    const previous = task.failedFrom
    if (!ACTIVE_STATUSES.includes(previous)) throw new Error('失败断点状态无效，无法重试')
    task.status = previous
    task.failedFrom = null
    task.failure = null
    task.pauseRequested = false
    task.cancelRequested = false
    logEvent(task, 'status', `重试失败任务（从 ${previous} 恢复）`)
    save(task)
    start(taskId)
    return task
  }

  function createExecution(taskId) {
    const task = loadTask(taskId)
    if (![STATUS.APPROVED, STATUS.IN_EXECUTION, STATUS.COMPLETED].includes(task.status)) {
      throw new Error('只有已批准的任务可以创建执行计划')
    }
    if (task.execution && task.execution.decisionId === task.decision?.id) return task
    task.execution = buildExecution(task, now())
    createDecisionMapSnapshot(task, { reason: '从批准方案生成执行计划', trigger: 'execution-create' })
    logEvent(task, 'execution', '已从批准方案生成执行任务')
    save(task)
    return task
  }

  function startExecution(taskId) {
    const task = loadTask(taskId)
    if (task.status === STATUS.COMPLETED) return task
    if (![STATUS.APPROVED, STATUS.IN_EXECUTION].includes(task.status)) {
      throw new Error('只有已批准的任务可以开始执行')
    }
    if (!task.execution) createExecution(taskId)
    const execution = task.execution
    if (execution.status === EXECUTION_STATUS.CANCELLED) throw new Error('执行计划已取消')
    const timestamp = now()
    if (execution.status === EXECUTION_STATUS.NOT_STARTED) execution.status = EXECUTION_STATUS.IN_PROGRESS
    execution.startedAt = execution.startedAt || timestamp
    execution.updatedAt = timestamp
    task.status = STATUS.IN_EXECUTION
    logEvent(task, 'execution', '开始跟踪执行计划')
    save(task)
    return task
  }

  function updateExecution(taskId, payload = {}) {
    const task = loadTask(taskId)
    if (![STATUS.APPROVED, STATUS.IN_EXECUTION, STATUS.COMPLETED].includes(task.status)) {
      throw new Error('当前任务状态不可修改执行计划')
    }
    if (!task.execution) createExecution(taskId)
    const execution = task.execution
    if (execution.status === EXECUTION_STATUS.CANCELLED) throw new Error('执行计划已取消')
    const stageId = clean(payload.stageId, 80)
    const executionTaskId = clean(payload.executionTaskId, 100)
    let target = null
    let targetType = null
    let parentStage = null
    if (executionTaskId) {
      for (const stage of execution.stages || []) {
        const found = (stage.tasks || []).find((entry) => entry.id === executionTaskId)
        if (found) {
          target = found
          targetType = 'task'
          parentStage = stage
          break
        }
      }
    }
    if (!target && stageId) {
      const stage = (execution.stages || []).find((entry) => entry.id === stageId)
      if (stage) {
        target = stage
        targetType = 'stage'
        parentStage = stage
      }
    }
    if (!target) throw new Error('未找到执行阶段或执行任务')
    const rawChanges = payload.changes && typeof payload.changes === 'object' && !Array.isArray(payload.changes)
      ? payload.changes
      : {}
    const incoming = { ...rawChanges }
    if (!Object.keys(incoming).length) throw new Error('缺少要修改的字段')
    if (incoming.status === EXECUTION_STATUS.COMPLETED && incoming.progress === undefined) incoming.progress = 100
    const allowed = targetType === 'stage'
      ? ['name', 'duration', 'owner', 'dependsOn', 'plannedStart', 'plannedEnd', 'progress', 'blockers', 'acceptance', 'status']
      : [
        'title', 'description', 'moduleName', 'featureName', 'subfeatures', 'technicalDesign', 'testTasks',
        'owner', 'dependsOn', 'plannedStart', 'plannedEnd', 'progress', 'blockers', 'acceptance', 'status',
      ]
    const changes = []
    for (const field of allowed) {
      if (!Object.prototype.hasOwnProperty.call(incoming, field)) continue
      const before = target[field]
      const after = normalizeExecutionField(field, incoming[field])
      if (JSON.stringify(before ?? null) === JSON.stringify(after ?? null)) continue
      target[field] = after
      changes.push({ field, before: before ?? null, after: after ?? null })
    }
    if (!changes.length) throw new Error('修改内容没有产生任何变更')
    target.updatedAt = now()
    if (targetType === 'task') recomputeStageFromTasks(parentStage)
    recomputeExecution(task)
    const timestamp = now()
    execution.changeSeq = (Number(execution.changeSeq) || 0) + 1
    const entry = {
      id: `exec-change-${execution.changeSeq}`,
      seq: execution.changeSeq,
      at: timestamp,
      actor: clean(payload.actor, 80) || 'boss',
      targetType,
      targetId: target.id,
      targetName: targetType === 'stage' ? target.name : target.title,
      reason: clean(payload.reason, 500),
      changes,
    }
    execution.changeLog = [...(execution.changeLog || []), entry]
    execution.updatedAt = timestamp
    logEvent(task, 'execution', `${targetType === 'stage' ? '阶段' : '任务'}「${entry.targetName}」已更新 ${changes.map((item) => item.field).join(', ')}`)
    const structuralFields = [
      'name', 'title', 'description', 'moduleName', 'featureName', 'subfeatures', 'technicalDesign', 'testTasks',
      'duration', 'owner', 'dependsOn', 'plannedStart', 'plannedEnd', 'acceptance',
    ]
    if (task.decision && changes.some((item) => structuralFields.includes(item.field))) {
      createDecisionMapSnapshot(task, {
        reason: clean(payload.reason, 500) || '执行计划结构变更',
        trigger: 'execution-change',
      })
    }
    save(task)
    return task
  }

  function getExecution(taskId) {
    return loadTask(taskId).execution || null
  }

  function listExecutions() {
    return store.listTasks()
      .filter((task) => task.execution && typeof task.execution === 'object')
      .map((task) => ({
        taskId: task.id,
        title: task.title,
        requirement: task.requirement || '',
        taskStatus: task.status,
        taskUpdatedAt: task.updatedAt || null,
        decision: task.decision ? {
          proposalId: task.decision.proposalId,
          proposalTitle: task.decision.proposalTitle,
          approvedAt: task.decision.approvedAt,
        } : null,
        execution: task.execution,
      }))
  }

  function archiveTask(taskId, actor = '老板') {
    const task = loadTask(taskId)
    if (runners.has(taskId) || Object.keys(task.activeRuns || {}).length) {
      throw new Error('运行中的任务不能归档')
    }
    if (task.archivedAt) return task
    task.archivedAt = now()
    task.archivedBy = clean(actor, 80) || '老板'
    logEvent(task, 'archive', `任务已归档（历史保留，操作人：${task.archivedBy}）`)
    save(task)
    return task
  }

  function unarchiveTask(taskId) {
    const task = loadTask(taskId)
    if (!task.archivedAt) return task
    task.archivedAt = null
    task.archivedBy = null
    logEvent(task, 'archive', '任务已取消归档，恢复到正常工作区')
    save(task)
    return task
  }

  function taskDeleteCheck(taskId) {
    const task = loadTask(taskId)
    const cycles = Array.isArray(task.cycles) ? task.cycles : []
    const proposals = cycles.reduce((total, cycle) => total + (Array.isArray(cycle.proposals) ? cycle.proposals.length : 0), 0)
    const ballots = cycles.reduce((total, cycle) => total + Object.keys(cycle.ballots || {}).length, 0)
    const childTaskIds = store.listTasks()
      .filter((item) => item && item.id !== task.id && item.parentTaskId === task.id)
      .map((item) => item.id)
    const outcome = task.decisionRecord?.finalOutcome || {}
    const finalOutcomePresent = outcome.status === 'completed'
      || Boolean(outcome.actualResults || outcome.lessons || outcome.bossEvaluation || outcome.evaluatedAt)
    const experiences = typeof store.listExperiencesByTask === 'function'
      ? store.listExperiencesByTask(taskId)
      : []
    const confirmedExperiences = experiences.filter((entry) => entry.confirmed === true).length
    const associations = {
      taskId: task.id,
      title: task.title || '',
      status: task.status,
      archived: Boolean(task.archivedAt),
      messages: Array.isArray(task.messages) ? task.messages.length : 0,
      rounds: Array.isArray(task.rounds) ? task.rounds.length : 0,
      agentRuns: Array.isArray(task.agentRuns) ? task.agentRuns.length : 0,
      proposals,
      ballots,
      execution: Boolean(task.execution),
      finalOutcome: finalOutcomePresent,
      experienceReferences: experiences.length,
      confirmedExperienceReferences: confirmedExperiences,
      parentTaskId: task.parentTaskId || null,
      childTaskIds,
    }
    const reasons = []
    if (runners.has(taskId) || Object.keys(task.activeRuns || {}).length) {
      reasons.push('任务仍在运行中，不能删除')
    }
    if (task.execution || ['APPROVED', 'IN_EXECUTION', 'COMPLETED'].includes(task.status)) {
      reasons.push('任务已批准或已生成执行实体，不能直接删除，请使用归档')
    }
    if (finalOutcomePresent) reasons.push('任务已存在最终结果或复盘记录，不能直接删除')
    if (experiences.length) {
      reasons.push(`任务存在 ${experiences.length} 条员工经验引用（已确认 ${confirmedExperiences} 条），不能删除以免丢失经验来源`)
    }
    if (childTaskIds.length) {
      reasons.push(`任务存在 ${childTaskIds.length} 个派生圆桌引用，不能删除以免丢失 lineage 关系`)
    }
    if (associations.messages || associations.rounds || associations.agentRuns || proposals || ballots || task.decision) {
      reasons.push('任务存在讨论、方案、投票或审批历史，不能直接删除，请使用归档')
    }
    return {
      ...associations,
      canDelete: reasons.length === 0,
      reasons,
      suggestedAction: reasons.length ? 'archive' : null,
    }
  }

  function deleteTask(taskId) {
    const check = taskDeleteCheck(taskId)
    if (!check.canDelete) throw new Error(check.reasons[0] || '任务不满足删除条件')
    const lock = typeof store.acquireTaskLock === 'function' ? store.acquireTaskLock(taskId) : null
    if (typeof store.acquireTaskLock === 'function' && !lock) {
      throw new Error('任务正在运行或已被锁定，无法删除')
    }
    try {
      live.delete(taskId)
      const deleted = typeof store.deleteTask === 'function' ? store.deleteTask(taskId) : false
      if (!deleted) throw new Error('任务文件不存在或删除失败')
      return { taskId, deleted: true, title: check.title }
    } finally {
      if (lock) store.releaseTaskLock(taskId, lock.token)
    }
  }

  function createOutcomeExperiences(task, outcome) {
    if (typeof store.saveEmployeeExperience !== 'function' || !outcome) return []
    const team = Array.isArray(task.team) ? task.team : []
    if (!team.length) return []
    const cycle = currentCycle(task)
    const proposal = task.decision
      ? asArray(cycle?.proposals).find((item) => item.id === task.decision.proposalId)
      : null
    const assumptions = asArray(task.decisionRecord?.keyAssumptions)
      .map((item) => clean(item?.assumption, 300))
      .filter(Boolean)
      .join('；') || clean(proposal?.conditions, 1000)
    const evidence = asArray(task.decisionRecord?.reviews?.factChecker?.claims)
      .map((item) => `${clean(item?.claim, 200)}（${clean(item?.verdict, 80)}）`)
      .filter(Boolean)
      .join('；')
    const scope = clean(task.title, 300)
    const createdIds = []
    for (const employee of team) {
      if (!employee?.id) continue
      const existing = typeof store.listEmployeeExperiences === 'function'
        ? store.listEmployeeExperiences(employee.id).some((entry) => entry.taskId === task.id)
        : false
      if (existing) continue
      try {
        const experience = store.saveEmployeeExperience(employee.id, {
          taskId: task.id,
          taskTitle: task.title,
          assumptions,
          evidence,
          actualResults: outcome.actualResults,
          deviation: outcome.lessons,
          scope,
        })
        if (experience?.id) createdIds.push(experience.id)
      } catch {
        // 员工可能已被删除或不再属于任务；最终结果仍应保持可读。
      }
    }
    return createdIds
  }

  function recordFinalOutcome(taskId, payload = {}) {
    const task = loadTask(taskId)
    if (![STATUS.APPROVED, STATUS.IN_EXECUTION, STATUS.COMPLETED].includes(task.status)) {
      throw new Error('只有已批准的任务可以录入最终结果')
    }
    const actualResults = clean(payload.actualResults, 6000)
    if (!actualResults) throw new Error('实际结果不能为空')
    const lessons = clean(payload.lessons, 4000)
    const bossEvaluation = clean(payload.bossEvaluation, 4000)
    const rawEvaluatedAt = clean(payload.evaluatedAt, 80)
    if (rawEvaluatedAt && Number.isNaN(Date.parse(rawEvaluatedAt))) {
      throw new Error('evaluatedAt 不是合法时间')
    }
    const timestamp = now()
    const record = ensureDecisionRecord(task)
    record.finalOutcome = {
      ...(record.finalOutcome && typeof record.finalOutcome === 'object' ? record.finalOutcome : {}),
      status: 'completed',
      actualResults,
      lessons,
      bossEvaluation,
      evaluatedAt: rawEvaluatedAt || timestamp,
      updatedAt: timestamp,
    }
    record.updatedAt = timestamp
    if (task.decision) {
      createDecisionMapSnapshot(task, { reason: '老板录入最终结果', trigger: 'final-outcome' })
    }
    logEvent(task, 'final-outcome', '老板已录入最终结果')
    save(task)
    const createdExperiences = createOutcomeExperiences(task, record.finalOutcome)
    if (createdExperiences.length) {
      logEvent(task, 'experience', `已为参与员工生成 ${createdExperiences.length} 条待确认经验`)
      save(task)
    }
    return task
  }

  function approve(taskId, payload = {}) {
    const task = loadTask(taskId)
    if (task.status !== STATUS.PENDING_APPROVAL) throw new Error('只有等待老板审批的任务可以批准')
    const cycle = currentCycle(task)
    if (!cycle || !cycle.proposals?.length) throw new Error('当前周期没有候选方案')
    const requested = clean(payload.proposalId, 40)
    let target
    if (requested) target = cycle.proposals.find((p) => p.id === requested)
    else {
      const top = cycle.voteResult?.ranking?.[0]
      if (!top) throw new Error('没有可用的排名结果，请指定要批准的方案')
      target = cycle.proposals.find((p) => p.id === top.proposalId)
    }
    if (!target) throw new Error('所选方案不存在')
    const rank = cycle.voteResult?.ranking?.find((row) => row.proposalId === target.id)?.rank ?? null
    const decision = {
      id: `decision-${Date.now()}`, cycle: cycle.cycle, proposalId: target.id,
      proposalTitle: target.title, rank, note: clean(payload.note, 1000),
      approvedAt: now(), action: 'approved',
    }
    task.decision = decision
    if (!Array.isArray(task.approvalHistory)) task.approvalHistory = []
    task.approvalHistory.push(decision)
    const record = ensureDecisionRecord(task)
    record.decision = decision
    if (!Array.isArray(record.decisions)) record.decisions = []
    record.decisions.push(decision)
    record.updatedAt = now()
    task.status = STATUS.APPROVED
    task.approvedAt = decision.approvedAt
    task.execution = buildExecution(task, decision.approvedAt)
    createDecisionMapSnapshot(task, { reason: '老板批准方案并生成正式决策关系图', trigger: 'approval' })
    logEvent(task, 'approval', `老板批准方案「${target.title}」`)
    save(task)
    return task
  }

  function rediscuss(taskId) {
    const task = loadTask(taskId)
    if (![STATUS.PENDING_APPROVAL, STATUS.APPROVED].includes(task.status)) {
      throw new Error('只有等待审批或已批准的任务可以重新讨论')
    }
    if (runners.has(taskId)) throw new Error('任务仍在运行中')
    if (task.status === STATUS.APPROVED && task.decision) {
      if (!Array.isArray(task.approvalHistory)) task.approvalHistory = []
      task.approvalHistory.push({ ...task.decision, action: 'superseded' })
      task.decision = null
      task.approvedAt = null
      task.execution = null
      const record = ensureDecisionRecord(task)
      record.decision = null
      record.updatedAt = now()
    }
    task.bossNotes = task.bossNotes || []
    task.bossNotes.push({
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: '老板要求重新讨论：请结合已有记录重新审视立场与方案，形成新的讨论轮次。',
      kind: 'rediscuss', round: null, appliedRound: null, at: now(),
    })
    reopenForDiscussion(task, '老板要求重新讨论')
    start(taskId)
    return task
  }

  function addRequirement(taskId, text, options = {}) {
    const task = loadTask(taskId)
    const content = clean(text, 4000)
    if (!content) throw new Error('补充要求不能为空')
    if ([STATUS.CANCELLED, STATUS.APPROVED].includes(task.status)) {
      throw new Error('已批准或已取消的任务不能追加要求，请先重新讨论或新建任务')
    }
    if (!Array.isArray(task.bossNotes)) task.bossNotes = []
    const promptTemplateIds = normalizePromptTemplateIds(options?.promptTemplateIds)
    if (promptTemplateIds.length) {
      task.promptTemplateIds = normalizePromptTemplateIds([...(task.promptTemplateIds || []), ...promptTemplateIds])
      mergePromptTemplateSnapshot(task, task.promptTemplateIds)
    }
    task.bossNotes.push({
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: content, kind: 'requirement', round: null, appliedRound: null, at: now(),
    })
    logEvent(task, 'note', `老板追加要求：${clampText(content, 240)}`)
    if (promptTemplateIds.length) {
      logEvent(task, 'note', `老板追加讨论方向模板：${promptTemplateIds.join(', ')}`)
    }
    save(task)
    const runner = runners.get(taskId)
    if (task.status === STATUS.PENDING_APPROVAL) {
      reopenForDiscussion(task, '老板补充要求')
      start(taskId)
    } else if (POST_DISCUSSION_STATUSES.includes(task.status)) {
      task.reopenRequested = true
      save(task)
      if (runner) runner.stage?.abort()
      else { reopenForDiscussion(task, '老板补充要求'); start(taskId) }
    } else if (task.status === STATUS.FAILED) {
      if (POST_DISCUSSION_STATUSES.includes(task.failedFrom)) task.reopenRequested = true
      save(task)
    } else if (task.status === STATUS.PAUSED) {
      if (POST_DISCUSSION_STATUSES.includes(task.pausedFrom)) task.reopenRequested = true
      save(task)
    }
    return task
  }

  recoverInterrupted()

  return {
    config, createTask, getTask, waitForIdle, start, shutdown,
    pause, resume, cancel, retry, approve, rediscuss, addRequirement,
    createExecution, startExecution, updateExecution, getExecution, listExecutions, recordFinalOutcome,
    getDecisionMap, getDecisionMapVersion, snapshotDecisionMap,
    archiveTask, unarchiveTask, taskDeleteCheck, deleteTask,
    isRunning: (taskId) => runners.has(taskId),
  }
}
