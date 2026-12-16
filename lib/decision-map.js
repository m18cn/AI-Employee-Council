/**
 * author ：m18cn
 * 更改时间：2026-12-16 18:35:00
 * 更新·新增：新增；五层 Decision Map 图模型（与执行任务共用数据源）
 * return：buildDecisionGraph / listDecisionMapCandidates / 常量
 */
import { EXECUTION_STATUS, EXECUTION_STATUS_LABELS } from './constants.js'

export const DECISION_MAP_SCHEMA_VERSION = 2

export const DECISION_MAP_LAYERS = Object.freeze([
  { id: 'L1', label: '需求与目标', description: '原始需求、业务目标、成功标准与约束条件' },
  { id: 'L2', label: '分析与论证', description: '独立分析、关键假设、证据、争议与反对意见' },
  { id: 'L3', label: '方案与决策', description: '候选方案、方案差异、投票与老板最终决定' },
  { id: 'L4', label: '执行与交付', description: '功能模块、阶段、任务、负责人、依赖与交付物' },
  { id: 'L5', label: '结果与经验', description: '实际结果、目标差异、老板评价、员工经验与改进建议' },
])

export const DECISION_MAP_NODE_TYPES = Object.freeze({
  goal: '目标',
  decision: '战略决策',
  proposal: '候选方案',
  vote: '投票结果',
  approval: '老板决定',
  analysis: '独立分析',
  assumption: '关键假设',
  evidence: '事实与证据',
  objection: '反对意见',
  controversy: '争议焦点',
  module: '方案模块',
  feature: '功能模块',
  subfeature: '子功能',
  stage: '执行阶段',
  task: '执行任务',
  deliverable: '交付物',
  risk: '风险',
  constraint: '约束',
  result: '实际结果',
  experience: '员工经验',
  improvement: '后续改进建议',
})

export const DECISION_MAP_EDGE_TYPES = Object.freeze({
  contains: '包含',
  derivedFrom: '来源于',
  depends: '依赖',
  supports: '支持',
  rebuts: '反驳',
  constrains: '约束',
  risks: '风险',
  validates: '验证',
  delivers: '交付',
  alternative: '候选对比',
})

function clean(value, max = 1000) {
  return (typeof value === 'string' ? value : value == null ? '' : String(value)).trim().slice(0, max)
}

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function statusLabel(status, fallback = '') {
  return EXECUTION_STATUS_LABELS[status] || fallback || clean(status, 40) || '待开始'
}

function normalizeStatus(value) {
  return Object.values(EXECUTION_STATUS).includes(value) ? value : EXECUTION_STATUS.NOT_STARTED
}

function verdictIsSupporting(value) {
  const text = clean(value, 200)
  if (!text) return false
  if (/unverified|unsupported|contradict|false|refuted|无法验证|未验证|不成立|矛盾|伪造/i.test(text)) return false
  return /support|verified|true|confirmed|valid|支持|证实|成立|已验证/i.test(text)
}

function employeeDirectory(task) {
  return asArray(task?.team).map((employee) => ({
    id: clean(employee.id, 80),
    name: clean(employee.name, 80),
    role: clean(employee.role, 80),
  })).filter((employee) => employee.id)
}

function ownersForText(owner, directory) {
  const text = clean(owner, 120)
  if (!text) return []
  return directory
    .filter((employee) => text === employee.id || text === employee.name || text.includes(employee.name) || text.includes(employee.role))
    .map((employee) => employee.id)
}

function ownerNames(ids, directory) {
  const wanted = new Set(ids)
  return directory.filter((employee) => wanted.has(employee.id)).map((employee) => employee.name)
}

function candidateEntries(task) {
  const entries = []
  for (const cycleData of asArray(task?.cycles)) {
    const cycle = Number(cycleData.cycle) || 1
    for (const proposal of asArray(cycleData.proposals)) {
      if (!proposal || !proposal.id) continue
      const approved = Boolean(task.decision
        && Number(task.decision.cycle) === cycle
        && task.decision.proposalId === proposal.id)
      const ranking = asArray(cycleData.voteResult?.ranking).find((row) => row.proposalId === proposal.id)
      const plan = cycleData.plans?.[proposal.id] || cycleData.plans?.[proposal.proposalId] || null
      entries.push({
        key: `c${cycle}-${proposal.id}`,
        cycle,
        proposalId: proposal.id,
        title: clean(proposal.title, 160) || proposal.id,
        summary: clean(proposal.summary || proposal.coreIdea, 300),
        approved,
        hasPlan: Boolean(plan?.content),
        rank: ranking?.rank ?? null,
        score: ranking?.total ?? null,
        proposal,
        plan,
        cycleData,
      })
    }
  }
  return entries
}

export function listDecisionMapCandidates(task) {
  return candidateEntries(task).map(({ proposal: _proposal, plan: _plan, cycleData: _cycleData, ...entry }) => ({
    ...entry,
    approved: entry.approved,
  }))
}

function pickCandidate(task, options = {}) {
  const entries = candidateEntries(task)
  if (!entries.length) return null
  const requestedCycle = Number(options.cycle)
  const requestedProposalId = clean(options.proposalId, 80)
  if (requestedProposalId) {
    const exact = entries.find((entry) => entry.proposalId === requestedProposalId
      && (!Number.isFinite(requestedCycle) || entry.cycle === requestedCycle))
    if (exact) return exact
  }
  if (task?.decision) {
    const approved = entries.find((entry) => entry.approved)
    if (approved) return approved
  }
  const latestCycle = Number(asArray(task?.cycles).at(-1)?.cycle) || 1
  const latestEntries = entries.filter((entry) => entry.cycle === latestCycle)
  const top = latestEntries.find((entry) => entry.rank === 1)
  return top || latestEntries[0] || entries[0]
}

function aggregateStatus(nodes) {
  const list = nodes.filter(Boolean)
  if (!list.length) return EXECUTION_STATUS.NOT_STARTED
  if (list.every((node) => node.status === EXECUTION_STATUS.CANCELLED)) return EXECUTION_STATUS.CANCELLED
  if (list.every((node) => node.status === EXECUTION_STATUS.COMPLETED)) return EXECUTION_STATUS.COMPLETED
  if (list.some((node) => node.status === EXECUTION_STATUS.BLOCKED)) return EXECUTION_STATUS.BLOCKED
  if (list.some((node) => node.status === EXECUTION_STATUS.IN_PROGRESS || node.status === EXECUTION_STATUS.COMPLETED || Number(node.progress) > 0)) {
    return EXECUTION_STATUS.IN_PROGRESS
  }
  return EXECUTION_STATUS.NOT_STARTED
}

function aggregateProgress(nodes) {
  const list = nodes.filter(Boolean)
  if (!list.length) return 0
  return Math.round(list.reduce((sum, node) => sum + (Number(node.progress) || 0), 0) / list.length)
}

export function buildDecisionGraph(task, options = {}) {
  const selected = pickCandidate(task, options)
  if (!selected) return null
  const { cycle, proposal, plan, approved, cycleData } = selected
  const outcomeExperiences = asArray(options.experiences)
  const planContent = plan?.content && typeof plan.content === 'object' ? plan.content : null
  const execution = approved && task.execution && typeof task.execution === 'object' ? task.execution : null
  const finalOutcome = task.decisionRecord?.finalOutcome && typeof task.decisionRecord.finalOutcome === 'object'
    ? task.decisionRecord.finalOutcome
    : { status: 'pending', actualResults: '', lessons: '', bossEvaluation: '', evaluatedAt: null }
  const outcomeCompleted = finalOutcome.status === 'completed'
  const overallStatus = execution
    ? normalizeStatus(execution.status)
    : outcomeCompleted ? EXECUTION_STATUS.COMPLETED : EXECUTION_STATUS.NOT_STARTED
  const overallProgress = execution
    ? Math.max(0, Math.min(100, Math.round(Number(execution.progress) || 0)))
    : outcomeCompleted ? 100 : 0
  const directory = employeeDirectory(task)
  const nodes = []
  const edges = []
  const edgeKeys = new Set()
  const nodeById = new Map()

  function addNode(input) {
    const status = normalizeStatus(input.status)
    const node = {
      id: input.id,
      layer: input.layer,
      layerLabel: DECISION_MAP_LAYERS.find((layer) => layer.id === input.layer)?.label || input.layer,
      type: input.type,
      typeLabel: DECISION_MAP_NODE_TYPES[input.type] || input.type,
      title: clean(input.title, 300) || '未命名节点',
      description: clean(input.description, 4000),
      status,
      statusLabel: statusLabel(status, input.statusLabel),
      progress: Math.max(0, Math.min(100, Math.round(Number(input.progress) || 0))),
      owner: clean(input.owner, 160),
      ownerEmployeeIds: Array.isArray(input.ownerEmployeeIds) ? [...new Set(input.ownerEmployeeIds)] : ownersForText(input.owner, directory),
      plannedStart: input.plannedStart || null,
      plannedEnd: input.plannedEnd || null,
      blockers: asArray(input.blockers).map((item) => clean(item, 300)).filter(Boolean),
      acceptanceCriteria: clean(input.acceptanceCriteria, 1000),
      deliverables: asArray(input.deliverables).map((item) => clean(item, 300)).filter(Boolean),
      source: input.source && typeof input.source === 'object' ? input.source : null,
      details: input.details && typeof input.details === 'object' ? input.details : null,
      upstream: [],
      downstream: [],
    }
    nodes.push(node)
    nodeById.set(node.id, node)
    return node
  }

  function addEdge(from, to, type) {
    if (!from || !to || from === to) return
    if (!nodeById.has(from) || !nodeById.has(to)) return
    const key = `${from}->${to}:${type}`
    if (edgeKeys.has(key)) return
    edgeKeys.add(key)
    edges.push({
      id: `edge-${edges.length + 1}`,
      from,
      to,
      type,
      typeLabel: DECISION_MAP_EDGE_TYPES[type] || type,
    })
  }

  const goal = addNode({
    id: 'goal',
    layer: 'L1',
    type: 'goal',
    title: task.title || '老板原始目标',
    description: [
      task.requirement || '',
      planContent?.goal ? `业务目标：${planContent.goal}` : '',
    ].filter(Boolean).join('\n'),
    status: overallStatus,
    progress: overallProgress,
    owner: '老板',
    acceptanceCriteria: asArray(planContent?.successCriteria).join('；'),
    source: { type: 'task', id: task.id, requirement: task.requirement || '' },
  })

  const sources = asArray(proposal.sources).map((value) => clean(value, 80)).filter((id) => directory.some((employee) => employee.id === id))
  const sourceNames = ownerNames(sources, directory)
  const strategyOwner = sourceNames.join('、')
  const strategy = addNode({
    id: 'strategy',
    layer: 'L3',
    type: 'decision',
    title: proposal.title || '候选方案',
    description: proposal.coreIdea || proposal.summary || '',
    status: overallStatus,
    progress: overallProgress,
    owner: strategyOwner,
    ownerEmployeeIds: sources,
    acceptanceCriteria: asArray(proposal.successMetrics).join('；') || asArray(planContent?.successCriteria).join('；'),
    source: {
      type: 'proposal',
      cycle,
      proposalId: proposal.id,
      proposalTitle: proposal.title || '',
      sources,
      discussionRounds: Number(task.currentRound) || asArray(task.rounds).length || 0,
      messageCount: asArray(task.messages).length,
      keyAssumptions: asArray(task.decisionRecord?.keyAssumptions).map((item) => ({
        assumption: clean(item?.assumption, 300),
        verdict: clean(item?.verdict, 80),
        confidence: item?.confidence ?? null,
        evidenceGrade: clean(item?.evidenceGrade, 40),
        sourceRefs: asArray(item?.sourceRefs),
      })),
      planVersion: plan?.version ?? null,
      approved,
    },
    details: {
      summary: proposal.summary || '',
      coreIdea: proposal.coreIdea || '',
      benefits: asArray(proposal.benefits).slice(0, 10),
      weaknesses: asArray(proposal.weaknesses).slice(0, 10),
      ranking: asArray(cycleData?.voteResult?.ranking).find((row) => row.proposalId === proposal.id) || null,
    },
  })
  addEdge(goal.id, strategy.id, 'contains')
  addEdge(strategy.id, goal.id, 'derivedFrom')

  const analysisResults = task.analysis?.results && typeof task.analysis.results === 'object'
    ? task.analysis.results
    : {}
  for (const [employeeId, result] of Object.entries(analysisResults).slice(0, 12)) {
    if (!result || typeof result !== 'object') continue
    const employee = directory.find((item) => item.id === employeeId)
    const node = addNode({
      id: `analysis-${employeeId}`,
      layer: 'L2',
      type: 'analysis',
      title: `${employee?.name || employeeId} 的独立分析`,
      description: clean(result.position || result.recommendation || result.understanding, 1600),
      owner: employee?.name || employeeId,
      ownerEmployeeIds: [employeeId],
      status: overallStatus,
      progress: overallProgress,
      source: { type: 'analysis', employeeId, taskId: task.id },
      details: {
        position: clean(result.position, 1000),
        keyPoints: asArray(result.keyPoints).slice(0, 8),
        opportunities: asArray(result.opportunities).slice(0, 8),
        risks: asArray(result.risks).slice(0, 8),
        recommendation: clean(result.recommendation, 1000),
        confidence: result.confidence ?? null,
      },
    })
    addEdge(node.id, strategy.id, 'supports')
  }

  const keyAssumptions = asArray(task.decisionRecord?.keyAssumptions)
  for (const [index, item] of keyAssumptions.slice(0, 12).entries()) {
    const assumption = clean(item?.assumption, 500) || `关键假设 ${index + 1}`
    const verdict = clean(item?.verdict, 80)
    const node = addNode({
      id: `assumption-${index + 1}`,
      layer: 'L2',
      type: 'assumption',
      title: assumption,
      description: [
        verdict ? `判定：${verdict}` : '',
        item?.confidence != null ? `置信度：${item.confidence}` : '',
        item?.evidenceGrade ? `证据等级：${item.evidenceGrade}` : '',
      ].filter(Boolean).join('；'),
      status: overallStatus,
      progress: overallProgress,
      source: { type: 'key-assumption', index, sourceRefs: asArray(item?.sourceRefs) },
      details: {
        verdict,
        confidence: item?.confidence ?? null,
        evidenceGrade: clean(item?.evidenceGrade, 40),
        verification: clean(item?.verification, 500),
      },
    })
    addEdge(node.id, strategy.id, verdictIsSupporting(verdict) ? 'supports' : 'risks')
  }

  const factCheck = task.decisionRecord?.reviews?.factChecker || cycleData?.reviews?.factChecker || null
  for (const [index, claim] of asArray(factCheck?.claims).slice(0, 20).entries()) {
    if (!claim || typeof claim !== 'object') continue
    const verdict = clean(claim.verdict, 80)
    const node = addNode({
      id: `evidence-${index + 1}`,
      layer: 'L2',
      type: 'evidence',
      title: clean(claim.claim, 400) || `事实与证据 ${index + 1}`,
      description: [
        verdict ? `核查结论：${verdict}` : '',
        clean(claim.note, 800),
      ].filter(Boolean).join('；'),
      status: overallStatus,
      progress: overallProgress,
      source: {
        type: 'fact-check-claim',
        claimId: clean(claim.id, 80),
        sourceRefs: asArray(claim.sourceRefs),
        scopeLabel: clean(factCheck?.scopeLabel, 80),
      },
      details: {
        claimType: clean(claim.type, 80),
        verdict,
        confidence: claim.confidence ?? null,
      },
    })
    addEdge(node.id, strategy.id, verdictIsSupporting(verdict) ? 'supports' : 'risks')
  }

  const devil = task.decisionRecord?.reviews?.devilAdvocate || cycleData?.reviews?.devilAdvocate || null
  if (devil) {
    const node = addNode({
      id: 'objection-1',
      layer: 'L2',
      type: 'objection',
      title: '反方最强反对意见',
      description: clean(devil.strongestObjection, 3000) || clean(devil.summary, 3000),
      status: overallStatus,
      progress: overallProgress,
      source: { type: 'devil-advocate', role: 'devilAdvocate' },
      details: {
        alternativeProposal: clean(devil.alternativeProposal, 2000),
        targets: asArray(devil.targets).slice(0, 8).map((target) => ({
          proposalId: clean(target?.proposalId, 80),
          worstCase: clean(target?.worstCase, 600),
          failureModes: asArray(target?.failureModes).slice(0, 8),
          severity: clean(target?.severity, 40),
        })),
      },
    })
    addEdge(node.id, strategy.id, 'rebuts')
  }

  for (const [index, question] of asArray(task.unresolvedQuestions).slice(0, 10).entries()) {
    if (!question || typeof question !== 'object') continue
    const node = addNode({
      id: `controversy-${index + 1}`,
      layer: 'L2',
      type: 'controversy',
      title: '争议焦点',
      description: clean(question.content, 800) || clean(question.question, 800),
      status: overallStatus,
      progress: overallProgress,
      source: {
        type: 'unresolved-question',
        questionId: clean(question.id, 80),
        senderId: clean(question.senderId, 80),
        receiverId: clean(question.receiverId, 80),
      },
    })
    addEdge(node.id, strategy.id, 'rebuts')
  }

  if (!nodes.some((node) => node.layer === 'L2')) {
    const fallbackAnalysis = addNode({
      id: 'analysis-summary',
      layer: 'L2',
      type: 'analysis',
      title: '方案论证摘要',
      description: clean(proposal.summary || proposal.coreIdea || planContent?.approach, 1600)
        || '当前任务没有单独保存分析论证节点，仅保留方案摘要。',
      status: overallStatus,
      progress: overallProgress,
      source: { type: 'proposal-summary', cycle, proposalId: proposal.id },
    })
    addEdge(fallbackAnalysis.id, strategy.id, 'supports')
  }

  for (const other of asArray(cycleData?.proposals)) {
    if (!other || !other.id || other.id === proposal.id) continue
    const otherSources = asArray(other.sources)
      .map((value) => clean(value, 80))
      .filter((id) => directory.some((employee) => employee.id === id))
    const ranking = asArray(cycleData?.voteResult?.ranking).find((row) => row.proposalId === other.id)
    const node = addNode({
      id: `proposal-${cycle}-${other.id}`,
      layer: 'L3',
      type: 'proposal',
      title: clean(other.title, 200) || other.id,
      description: clean(other.coreIdea || other.summary, 1600),
      owner: ownerNames(otherSources, directory).join('、'),
      ownerEmployeeIds: otherSources,
      status: overallStatus,
      progress: overallProgress,
      source: {
        type: 'candidate-proposal',
        cycle,
        proposalId: other.id,
        sources: otherSources,
        rank: ranking?.rank ?? null,
        score: ranking?.total ?? null,
      },
      details: {
        summary: clean(other.summary, 1000),
        benefits: asArray(other.benefits).slice(0, 8),
        weaknesses: asArray(other.weaknesses).slice(0, 8),
        rank: ranking?.rank ?? null,
        score: ranking?.total ?? null,
      },
    })
    addEdge(strategy.id, node.id, 'alternative')
  }

  const voteResult = cycleData?.voteResult
  if (voteResult) {
    const ranking = asArray(voteResult.ranking)
    const voteNode = addNode({
      id: `vote-${cycle}`,
      layer: 'L3',
      type: 'vote',
      title: `第 ${cycle} 轮投票结果`,
      description: ranking.map((row) => `#${row.rank ?? '?'} ${row.proposalId} · ${row.total ?? '—'}`).join('；'),
      status: EXECUTION_STATUS.COMPLETED,
      progress: 100,
      source: { type: 'vote-result', cycle },
      details: {
        ranking: ranking.map((row) => ({
          proposalId: row.proposalId, rank: row.rank ?? null, total: row.total ?? null,
        })),
        margin: voteResult.margin ?? null,
        validBallotCount: voteResult.validBallotCount ?? null,
        abstentionCount: voteResult.abstentionCount ?? null,
      },
    })
    addEdge(voteNode.id, strategy.id, 'supports')
  }

  if (approved && task.decision) {
    const approvalNode = addNode({
      id: `approval-${clean(task.decision.id, 100) || 'decision'}`,
      layer: 'L3',
      type: 'approval',
      title: '老板最终决定',
      description: [
        `批准方案：${task.decision.proposalTitle || proposal.title || ''}`,
        task.decision.note ? `批注：${clean(task.decision.note, 1000)}` : '',
      ].filter(Boolean).join('\n'),
      owner: '老板',
      status: overallStatus,
      progress: overallProgress,
      source: {
        type: 'boss-approval',
        decisionId: clean(task.decision.id, 100),
        approvedAt: task.decision.approvedAt || null,
      },
    })
    addEdge(approvalNode.id, strategy.id, 'supports')
  }

  const planModules = asArray(planContent?.modules).map((module) => ({
    title: clean(module?.name, 200) || '方案模块',
    description: clean(module?.description, 1200),
    features: asArray(module?.features).map((feature) => ({
      title: clean(feature?.name, 200) || '功能模块',
      description: clean(feature?.description, 1200),
      subfeatures: asArray(feature?.subfeatures).map((item) => clean(item, 200)).filter(Boolean),
      technicalDesign: clean(feature?.technicalDesign, 2000),
      acceptanceCriteria: asArray(feature?.acceptanceCriteria).map((item) => clean(item, 400)).filter(Boolean).join('；'),
      deliverables: asArray(feature?.deliverables).map((item) => clean(item, 300)).filter(Boolean),
      developmentTasks: asArray(feature?.developmentTasks).map((item) => clean(item, 300)).filter(Boolean),
      testTasks: asArray(feature?.testTasks).map((item) => clean(item, 300)).filter(Boolean),
    })).filter((feature) => feature.title),
  })).filter((module) => module.title)
  const stepItems = asArray(proposal.steps).map((step) => {
    if (typeof step === 'string') return { title: step, description: '' }
    return {
      title: clean(step?.phase || step?.title || step?.name, 200) || '方案模块',
      description: clean(step?.detail || step?.description, 1200),
    }
  }).filter((step) => step.title)
  const moduleSpecs = planModules.length
    ? planModules
    : stepItems.length
      ? stepItems
      : [{
          title: clean(proposal.coreIdea || proposal.title, 200) || '整体方案',
          description: clean(proposal.summary, 1200),
        }]
  const moduleNodeByName = new Map()
  const featureNodeByName = new Map()
  const moduleNodes = moduleSpecs.map((spec, index) => {
    const module = addNode({
      id: `module-${index + 1}`,
      layer: 'L4',
      type: 'module',
      title: spec.title,
      description: spec.description,
      owner: strategyOwner,
      ownerEmployeeIds: sources,
      acceptanceCriteria: '',
      source: {
        type: spec.features !== undefined ? 'plan-module' : 'proposal-step',
        cycle, proposalId: proposal.id, index,
      },
      details: {
        features: asArray(spec.features).map((feature) => feature.title),
      },
    })
    addEdge(strategy.id, module.id, 'contains')
    addEdge(module.id, strategy.id, 'supports')
    moduleNodeByName.set(module.title, module)
    for (const [featureIndex, feature] of asArray(spec.features).entries()) {
      const featureNode = addNode({
        id: `feature-${index + 1}-${featureIndex + 1}`,
        layer: 'L4',
        type: 'feature',
        title: feature.title,
        description: [
          feature.description,
          feature.technicalDesign ? `技术设计：${feature.technicalDesign}` : '',
        ].filter(Boolean).join('\n'),
        owner: strategyOwner,
        ownerEmployeeIds: sources,
        acceptanceCriteria: feature.acceptanceCriteria,
        deliverables: feature.deliverables,
        source: {
          type: 'plan-feature',
          cycle, proposalId: proposal.id, module: spec.title, index: featureIndex,
        },
        details: {
          subfeatures: feature.subfeatures,
          technicalDesign: feature.technicalDesign,
          developmentTasks: feature.developmentTasks,
          testTasks: feature.testTasks,
        },
      })
      addEdge(module.id, featureNode.id, 'contains')
      featureNodeByName.set(featureNode.title, featureNode)
      for (const [subIndex, subfeature] of feature.subfeatures.entries()) {
        const subNode = addNode({
          id: `subfeature-${index + 1}-${featureIndex + 1}-${subIndex + 1}`,
          layer: 'L4',
          type: 'subfeature',
          title: subfeature,
          description: '',
          owner: strategyOwner,
          ownerEmployeeIds: sources,
          source: {
            type: 'plan-subfeature',
            cycle, proposalId: proposal.id, module: spec.title, feature: feature.title, index: subIndex,
          },
        })
        addEdge(featureNode.id, subNode.id, 'contains')
      }
    }
    return module
  })

  const riskNodes = asArray(planContent?.risks).map((risk, index) => {
    const title = typeof risk === 'string' ? risk : clean(risk?.risk || risk?.name || risk?.description, 300)
    const mitigation = typeof risk === 'string' ? '' : clean(risk?.mitigation || risk?.response || risk?.plan, 1200)
    const node = addNode({
      id: `risk-${index + 1}`,
      layer: 'L2',
      type: 'risk',
      title: title || `风险 ${index + 1}`,
      description: mitigation,
      status: overallStatus,
      progress: overallProgress,
      source: { type: 'plan-risk', proposalId: proposal.id, index },
    })
    addEdge(node.id, strategy.id, 'risks')
    return node
  })

  const constraintNodes = []
  if (clean(planContent?.budget, 2000)) {
    const node = addNode({
      id: 'constraint-budget',
      layer: 'L1',
      type: 'constraint',
      title: '预算约束',
      description: clean(planContent.budget, 2000),
      status: overallStatus,
      progress: overallProgress,
      source: { type: 'plan-budget', proposalId: proposal.id },
    })
    addEdge(node.id, goal.id, 'constrains')
    addEdge(node.id, strategy.id, 'constrains')
    constraintNodes.push(node)
  }
  for (const [index, dependency] of asArray(planContent?.dependencies).entries()) {
    const description = clean(dependency, 600)
    if (!description) continue
    const node = addNode({
      id: `constraint-dependency-${index + 1}`,
      layer: 'L1',
      type: 'constraint',
      title: '依赖约束',
      description,
      status: overallStatus,
      progress: overallProgress,
      source: { type: 'plan-dependency', proposalId: proposal.id, index },
    })
    addEdge(node.id, goal.id, 'constrains')
    addEdge(node.id, strategy.id, 'constrains')
    constraintNodes.push(node)
  }

  const stageNodes = []
  const deliverableNodes = []
  const taskNodeByExternalId = new Map()
  const moduleChildren = new Map(moduleNodes.map((module) => [module.id, []]))
  const phases = asArray(planContent?.phases)
  if (execution) {
    for (const [stageIndex, stage] of asArray(execution.stages).entries()) {
      const planPhase = phases[stageIndex] || {}
      const stageNode = addNode({
        id: `execution-stage-${stage.id}`,
        layer: 'L4',
        type: 'stage',
        title: stage.name || `阶段 ${stageIndex + 1}`,
        description: stage.duration ? `计划周期：${stage.duration}` : '',
        status: stage.status,
        progress: stage.progress,
        owner: stage.owner,
        ownerEmployeeIds: stage.ownerEmployeeIds || ownersForText(stage.owner, directory),
        plannedStart: stage.plannedStart,
        plannedEnd: stage.plannedEnd,
        blockers: stage.blockers,
        acceptanceCriteria: stage.acceptance,
        deliverables: asArray(planPhase.deliverables),
        source: { type: 'execution-stage', id: stage.id, executionId: execution.id, stageId: stage.id },
      })
      stageNodes.push(stageNode)
      const stageModuleName = asArray(stage.tasks).map((item) => clean(item.moduleName, 120)).find(Boolean)
      const module = (stageModuleName && moduleNodeByName.get(stageModuleName))
        || moduleNodes[stageIndex % moduleNodes.length]
      if (module) {
        addEdge(module.id, stageNode.id, 'contains')
        moduleChildren.get(module.id)?.push(stageNode)
      }
      for (const [taskIndex, item] of asArray(stage.tasks).entries()) {
        const taskNode = addNode({
          id: `execution-task-${item.id}`,
          layer: 'L4',
          type: 'task',
          title: item.title || `任务 ${taskIndex + 1}`,
          description: clean(item.description, 1600),
          status: item.status,
          progress: item.progress,
          owner: item.owner,
          ownerEmployeeIds: item.ownerEmployeeIds || ownersForText(item.owner, directory),
          plannedStart: item.plannedStart,
          plannedEnd: item.plannedEnd,
          blockers: item.blockers,
          acceptanceCriteria: item.acceptance,
          source: { type: 'execution-task', id: item.id, executionId: execution.id, stageId: stage.id },
          details: {
            moduleName: clean(item.moduleName, 120),
            featureName: clean(item.featureName, 120),
            subfeatures: asArray(item.subfeatures),
            technicalDesign: clean(item.technicalDesign, 2000),
            testTasks: asArray(item.testTasks),
          },
        })
        taskNodeByExternalId.set(item.id, taskNode)
        addEdge(stageNode.id, taskNode.id, 'contains')
        if (item.moduleName && moduleNodeByName.has(clean(item.moduleName, 120))) {
          addEdge(moduleNodeByName.get(clean(item.moduleName, 120)).id, taskNode.id, 'contains')
        }
        if (item.featureName && featureNodeByName.has(clean(item.featureName, 120))) {
          addEdge(featureNodeByName.get(clean(item.featureName, 120)).id, taskNode.id, 'contains')
        }
      }
      for (const [deliverableIndex, deliverable] of asArray(planPhase.deliverables).entries()) {
        const deliverableNode = addNode({
          id: `execution-deliverable-${stageIndex + 1}-${deliverableIndex + 1}`,
          layer: 'L4',
          type: 'deliverable',
          title: deliverable,
          description: '',
          status: stageNode.status,
          progress: stageNode.progress,
          owner: stageNode.owner,
          ownerEmployeeIds: stageNode.ownerEmployeeIds,
          source: { type: 'plan-deliverable', proposalId: proposal.id, stageId: stage.id, index: deliverableIndex },
        })
        deliverableNodes.push(deliverableNode)
        addEdge(stageNode.id, deliverableNode.id, 'contains')
      }
    }
  } else {
    for (const [phaseIndex, phase] of phases.entries()) {
      const stageNode = addNode({
        id: `plan-stage-${cycle}-${proposal.id}-${phaseIndex + 1}`,
        layer: 'L4',
        type: 'stage',
        title: phase.name || `阶段 ${phaseIndex + 1}`,
        description: phase.duration ? `计划周期：${phase.duration}` : '',
        status: EXECUTION_STATUS.NOT_STARTED,
        progress: 0,
        owner: asArray(planContent?.team)[0]?.role || '',
        acceptanceCriteria: asArray(phase.deliverables).join('；') || asArray(planContent?.successCriteria).join('；'),
        deliverables: asArray(phase.deliverables),
        source: { type: 'plan-stage', proposalId: proposal.id, cycle, phaseIndex },
      })
      stageNodes.push(stageNode)
      const phaseModuleName = asArray(phase.tasks)
        .map((item) => (item && typeof item === 'object' ? clean(item.module || item.moduleName, 120) : ''))
        .find(Boolean)
      const module = (phaseModuleName && moduleNodeByName.get(phaseModuleName))
        || moduleNodes[phaseIndex % moduleNodes.length]
      if (module) {
        addEdge(module.id, stageNode.id, 'contains')
        moduleChildren.get(module.id)?.push(stageNode)
      }
      for (const [taskIndex, title] of asArray(phase.tasks).entries()) {
        const taskTitle = typeof title === 'string' ? title : clean(title?.title || title?.detail, 300)
        if (!taskTitle) continue
        const taskNode = addNode({
          id: `plan-task-${cycle}-${proposal.id}-${phaseIndex + 1}-${taskIndex + 1}`,
          layer: 'L4',
          type: 'task',
          title: taskTitle,
          description: clean(title?.description || title?.detail, 1600),
          status: EXECUTION_STATUS.NOT_STARTED,
          progress: 0,
          owner: stageNode.owner,
          acceptanceCriteria: stageNode.acceptanceCriteria,
          source: { type: 'plan-task', proposalId: proposal.id, cycle, phaseIndex, taskIndex },
          details: {
            moduleName: clean(title?.module || title?.moduleName, 120),
            featureName: clean(title?.feature || title?.featureName, 120),
            subfeatures: asArray(title?.subfeatures),
            technicalDesign: clean(title?.technicalDesign, 2000),
            testTasks: asArray(title?.testTasks),
          },
        })
        addEdge(stageNode.id, taskNode.id, 'contains')
        const taskModuleName = clean(title?.module || title?.moduleName, 120)
        const taskFeatureName = clean(title?.feature || title?.featureName, 120)
        if (taskModuleName && moduleNodeByName.has(taskModuleName)) {
          addEdge(moduleNodeByName.get(taskModuleName).id, taskNode.id, 'contains')
        }
        if (taskFeatureName && featureNodeByName.has(taskFeatureName)) {
          addEdge(featureNodeByName.get(taskFeatureName).id, taskNode.id, 'contains')
        }
      }
      for (const [deliverableIndex, deliverable] of asArray(phase.deliverables).entries()) {
        const deliverableNode = addNode({
          id: `plan-deliverable-${cycle}-${proposal.id}-${phaseIndex + 1}-${deliverableIndex + 1}`,
          layer: 'L4',
          type: 'deliverable',
          title: deliverable,
          description: '',
          status: EXECUTION_STATUS.NOT_STARTED,
          progress: 0,
          owner: stageNode.owner,
          source: { type: 'plan-deliverable', proposalId: proposal.id, cycle, phaseIndex, index: deliverableIndex },
        })
        deliverableNodes.push(deliverableNode)
        addEdge(stageNode.id, deliverableNode.id, 'contains')
      }
    }
  }

  if (execution) {
    for (const stage of asArray(execution.stages)) {
      for (const item of asArray(stage.tasks)) {
        const toNode = taskNodeByExternalId.get(item.id)
        if (!toNode) continue
        for (const dependencyId of asArray(item.dependsOn)) {
          const fromNode = taskNodeByExternalId.get(dependencyId)
          if (fromNode) addEdge(fromNode.id, toNode.id, 'depends')
        }
      }
    }
  }

  if (!stageNodes.length) {
    const placeholder = addNode({
      id: 'execution-placeholder',
      layer: 'L4',
      type: 'stage',
      title: '执行计划待生成',
      description: '方案批准并生成执行计划后，这里会展开阶段、任务与交付物。',
      status: EXECUTION_STATUS.NOT_STARTED,
      progress: 0,
      source: { type: 'execution-placeholder', proposalId: proposal.id, cycle },
    })
    if (moduleNodes[0]) {
      addEdge(moduleNodes[0].id, placeholder.id, 'contains')
      moduleChildren.get(moduleNodes[0].id)?.push(placeholder)
    }
  }

  // 让模块状态随对应执行阶段实时汇总，执行中心更新后图节点无需重复维护。
  for (const module of moduleNodes) {
    const children = moduleChildren.get(module.id) || []
    if (children.length) {
      module.status = aggregateStatus(children)
      module.statusLabel = statusLabel(module.status)
      module.progress = aggregateProgress(children)
    }
  }

  const resultNode = addNode({
    id: 'result',
    layer: 'L5',
    type: 'result',
    title: '实际结果',
    description: outcomeCompleted ? finalOutcome.actualResults : '尚未录入实际结果',
    status: outcomeCompleted ? EXECUTION_STATUS.COMPLETED : EXECUTION_STATUS.NOT_STARTED,
    statusLabel: outcomeCompleted ? '已完成' : '待录入',
    progress: outcomeCompleted ? 100 : 0,
    owner: '老板',
    source: { type: 'finalOutcome', status: finalOutcome.status || 'pending', evaluatedAt: finalOutcome.evaluatedAt || null },
    details: {
      actualResults: finalOutcome.actualResults || '',
      lessons: finalOutcome.lessons || '',
      bossEvaluation: finalOutcome.bossEvaluation || '',
      evaluatedAt: finalOutcome.evaluatedAt || null,
    },
  })
  addEdge(resultNode.id, strategy.id, 'validates')
  addEdge(resultNode.id, goal.id, 'derivedFrom')
  for (const deliverable of deliverableNodes) {
    addEdge(deliverable.id, resultNode.id, 'delivers')
  }

  if (finalOutcome.lessons) {
    const improvementNode = addNode({
      id: 'improvement-1',
      layer: 'L5',
      type: 'improvement',
      title: '后续改进建议',
      description: clean(finalOutcome.lessons, 3000),
      status: outcomeCompleted ? EXECUTION_STATUS.COMPLETED : EXECUTION_STATUS.NOT_STARTED,
      statusLabel: outcomeCompleted ? '已记录' : '待记录',
      progress: outcomeCompleted ? 100 : 0,
      source: { type: 'finalOutcome-lessons', status: finalOutcome.status || 'pending' },
    })
    addEdge(improvementNode.id, resultNode.id, 'derivedFrom')
  }

  for (const [index, entry] of outcomeExperiences.slice(0, 40).entries()) {
    if (!entry || typeof entry !== 'object') continue
    const employee = directory.find((item) => item.id === entry.employeeId)
    const expired = Boolean(entry.expiredAt)
    const confirmed = entry.confirmed === true && entry.reviewStatus === 'confirmed' && !expired
    const node = addNode({
      id: `experience-${clean(entry.id, 100) || index + 1}`,
      layer: 'L5',
      type: 'experience',
      title: `${employee?.name || entry.employeeId || '员工'} 的经验`,
      description: clean(entry.actualResults || entry.assumptions, 1600),
      owner: employee?.name || '',
      ownerEmployeeIds: entry.employeeId ? [entry.employeeId] : [],
      status: expired
        ? EXECUTION_STATUS.CANCELLED
        : confirmed ? EXECUTION_STATUS.COMPLETED : EXECUTION_STATUS.NOT_STARTED,
      statusLabel: expired ? '已过期' : confirmed ? '已确认' : entry.reviewStatus === 'unconfirmed' ? '未确认' : '待确认',
      progress: confirmed ? 100 : 0,
      source: { type: 'employee-experience', id: entry.id, taskId: entry.taskId },
      details: {
        scope: clean(entry.scope, 1000),
        version: entry.version || 1,
        assumptions: clean(entry.assumptions, 1000),
        evidence: clean(entry.evidence, 1000),
        actualResults: clean(entry.actualResults, 1000),
        deviation: clean(entry.deviation, 1000),
        reviewStatus: entry.reviewStatus || 'pending',
        expiredAt: entry.expiredAt || null,
        confirmedAt: entry.confirmedAt || null,
        reviewedBy: entry.reviewedBy || '',
      },
    })
    addEdge(node.id, resultNode.id, 'derivedFrom')
    if (confirmed) addEdge(node.id, strategy.id, 'supports')
  }

  for (const edge of edges) {
    const from = nodeById.get(edge.from)
    const to = nodeById.get(edge.to)
    if (from) {
      from.downstream.push({
        id: to.id, title: to.title, type: edge.type, typeLabel: edge.typeLabel,
      })
    }
    if (to) {
      to.upstream.push({
        id: from.id, title: from.title, type: edge.type, typeLabel: edge.typeLabel,
      })
    }
  }

  return {
    schemaVersion: DECISION_MAP_SCHEMA_VERSION,
    taskId: task.id,
    taskTitle: task.title || '',
    requirement: task.requirement || '',
    candidateKey: selected.key,
    cycle,
    proposalId: proposal.id,
    proposalTitle: proposal.title || '',
    approved,
    isApprovedGraph: approved,
    executionId: execution?.id || null,
    executionStatus: execution ? normalizeStatus(execution.status) : null,
    executionStatusLabel: execution ? statusLabel(execution.status) : null,
    executionProgress: execution?.progress ?? null,
    generatedAt: new Date().toISOString(),
    layers: DECISION_MAP_LAYERS,
    edgeTypes: DECISION_MAP_EDGE_TYPES,
    nodeTypes: DECISION_MAP_NODE_TYPES,
    nodes,
    edges,
    candidates: listDecisionMapCandidates(task),
  }
}
