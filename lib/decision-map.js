/**
 * author ：m18cn
 * 更改时间：2026-12-16 18:35:00
 * 更新·新增：新增；五层 Decision Map 图模型（与执行任务共用数据源）
 * return：buildDecisionGraph / listDecisionMapCandidates / 常量
 */
import { EXECUTION_STATUS, EXECUTION_STATUS_LABELS } from './constants.js'

export const DECISION_MAP_SCHEMA_VERSION = 1

export const DECISION_MAP_LAYERS = Object.freeze([
  { id: 'L1', label: '目标层', description: '老板的原始目标' },
  { id: 'L2', label: '战略层', description: '核心战略选择' },
  { id: 'L3', label: '方案模块层', description: '方案拆解与验证模块' },
  { id: 'L4', label: '执行层', description: '阶段、任务与交付物' },
  { id: 'L5', label: '结果层', description: '实际结果与老板评价' },
])

export const DECISION_MAP_NODE_TYPES = Object.freeze({
  goal: '目标',
  decision: '战略决策',
  module: '方案模块',
  stage: '执行阶段',
  task: '执行任务',
  deliverable: '交付物',
  risk: '风险',
  constraint: '约束',
  result: '实际结果',
})

export const DECISION_MAP_EDGE_TYPES = Object.freeze({
  contains: '包含',
  depends: '依赖',
  supports: '支持',
  constrains: '约束',
  risks: '风险',
  validates: '验证',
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
  const { cycle, proposal, plan, approved } = selected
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
    description: task.requirement || planContent?.goal || '',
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
    layer: 'L2',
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
  })
  addEdge(goal.id, strategy.id, 'contains')

  const stepItems = asArray(proposal.steps).map((step) => {
    if (typeof step === 'string') return { title: step, description: '' }
    return {
      title: clean(step?.phase || step?.title || step?.name, 200) || '方案模块',
      description: clean(step?.detail || step?.description, 1200),
    }
  }).filter((step) => step.title)
  const moduleSpecs = stepItems.length
    ? stepItems
    : [{
        title: clean(proposal.coreIdea || proposal.title, 200) || '整体方案',
        description: clean(proposal.summary, 1200),
      }]
  const moduleNodes = moduleSpecs.map((spec, index) => {
    const module = addNode({
      id: `module-${index + 1}`,
      layer: 'L3',
      type: 'module',
      title: spec.title,
      description: spec.description,
      owner: strategyOwner,
      ownerEmployeeIds: sources,
      acceptanceCriteria: '',
      source: { type: 'proposal-step', cycle, proposalId: proposal.id, index },
    })
    addEdge(strategy.id, module.id, 'contains')
    addEdge(module.id, strategy.id, 'supports')
    return module
  })

  const riskNodes = asArray(planContent?.risks).map((risk, index) => {
    const title = typeof risk === 'string' ? risk : clean(risk?.risk || risk?.name || risk?.description, 300)
    const mitigation = typeof risk === 'string' ? '' : clean(risk?.mitigation || risk?.response || risk?.plan, 1200)
    const node = addNode({
      id: `risk-${index + 1}`,
      layer: 'L3',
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
      layer: 'L3',
      type: 'constraint',
      title: '预算约束',
      description: clean(planContent.budget, 2000),
      status: overallStatus,
      progress: overallProgress,
      source: { type: 'plan-budget', proposalId: proposal.id },
    })
    addEdge(node.id, strategy.id, 'constrains')
    constraintNodes.push(node)
  }
  for (const [index, dependency] of asArray(planContent?.dependencies).entries()) {
    const description = clean(dependency, 600)
    if (!description) continue
    const node = addNode({
      id: `constraint-dependency-${index + 1}`,
      layer: 'L3',
      type: 'constraint',
      title: '依赖约束',
      description,
      status: overallStatus,
      progress: overallProgress,
      source: { type: 'plan-dependency', proposalId: proposal.id, index },
    })
    addEdge(node.id, strategy.id, 'constrains')
    constraintNodes.push(node)
  }

  const stageNodes = []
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
      const module = moduleNodes[stageIndex % moduleNodes.length]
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
          description: '',
          status: item.status,
          progress: item.progress,
          owner: item.owner,
          ownerEmployeeIds: item.ownerEmployeeIds || ownersForText(item.owner, directory),
          plannedStart: item.plannedStart,
          plannedEnd: item.plannedEnd,
          blockers: item.blockers,
          acceptanceCriteria: item.acceptance,
          source: { type: 'execution-task', id: item.id, executionId: execution.id, stageId: stage.id },
        })
        taskNodeByExternalId.set(item.id, taskNode)
        addEdge(stageNode.id, taskNode.id, 'contains')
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
      const module = moduleNodes[phaseIndex % moduleNodes.length]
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
          description: '',
          status: EXECUTION_STATUS.NOT_STARTED,
          progress: 0,
          owner: stageNode.owner,
          acceptanceCriteria: stageNode.acceptanceCriteria,
          source: { type: 'plan-task', proposalId: proposal.id, cycle, phaseIndex, taskIndex },
        })
        addEdge(stageNode.id, taskNode.id, 'contains')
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
