// Host API adapter for the embedded DSH plugin. Pure functions only, so the
// mapping can be unit-tested without React or a browser.

export const AEC_API_BASE = '/ai-employee-council/v1'

async function apiRequest(path, options = {}) {
  const headers = { Accept: 'application/json' }
  let body
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.body)
  }
  const response = await fetch(`${AEC_API_BASE}${path}`, {
    method: options.method || 'GET',
    credentials: 'same-origin',
    headers,
    body,
  })
  const text = await response.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  if (!response.ok || !json || json.ok === false) {
    throw new Error(json?.error || `请求失败（HTTP ${response.status}）`)
  }
  return json
}

export function apiGet(path) {
  return apiRequest(path)
}

export function apiPost(path, body) {
  return apiRequest(path, { method: 'POST', body })
}

export function inferRoleCategory(role = '') {
  const text = String(role)
  if (/财务|会计|投资|经济|成本/.test(text)) return '财务'
  if (/技术|架构|工程|研发|开发/.test(text)) return '技术'
  if (/风控|法务|合规|安全|审计/.test(text)) return '风控'
  if (/运营|交付|客户成功|客服/.test(text)) return '运营'
  if (/市场|增长|品牌|营销|销售|商务/.test(text)) return '市场'
  return '产品'
}

export function adaptEmployee(employee) {
  const source = employee && typeof employee === 'object' ? employee : {}
  return {
    id: source.id || '',
    name: source.name || '',
    role: source.role || '',
    roleCategory: source.roleCategory || inferRoleCategory(source.role),
    model: source.model?.model || '继承默认模型',
    modelProvider: source.model?.provider || '',
    modelReasoningEffort: source.model?.reasoningEffort || '',
    skills: Array.isArray(source.skills) ? [...source.skills] : [],
    enabled: source.enabled !== false,
    persona: source.persona || '',
    expertise: source.expertise || '',
    thinkingStyle: source.thinkingStyle || '',
    decisionBias: source.decisionBias || '',
    speakingRule: source.speakingRule || '',
    roleTemplate: source.roleTemplate || '',
    roleTemplateEffective: source.roleTemplateEffective || '',
    roleTemplateTitle: source.roleTemplateTitle || '',
    roleTemplateSource: source.roleTemplateSource || '',
    agentsMd: source.agentsMd || '',
    history: [],
  }
}

export function employeeToHost(employee, defaultProvider = '') {
  const source = employee && typeof employee === 'object' ? employee : {}
  const modelName = typeof source.model === 'string' ? source.model.trim() : ''
  let model = null
  if (modelName && modelName !== '继承默认模型') {
    model = {
      provider: source.modelProvider || defaultProvider || 'deepseek-official',
      model: modelName,
    }
    if (source.modelReasoningEffort) model.reasoningEffort = source.modelReasoningEffort
  }
  return {
    ...(source.id ? { id: source.id } : {}),
    name: source.name || '',
    role: source.role || '',
    roleCategory: source.roleCategory || inferRoleCategory(source.role),
    persona: source.persona || '',
    expertise: source.expertise || '',
    thinkingStyle: source.thinkingStyle || '',
    decisionBias: source.decisionBias || '',
    speakingRule: source.speakingRule || '',
    roleTemplate: source.roleTemplate || '',
    agentsMd: source.agentsMd || '',
    skills: Array.isArray(source.skills) ? [...source.skills] : [],
    model,
    enabled: source.enabled !== false,
  }
}

function pad(value) {
  return String(value).padStart(2, '0')
}

function formatTime(iso, seconds = false) {
  const date = iso ? new Date(iso) : null
  if (!date || Number.isNaN(date.getTime())) return ''
  const base = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  return seconds ? `${base}:${pad(date.getSeconds())}` : base
}

function formatDateTime(iso) {
  const date = iso ? new Date(iso) : null
  if (!date || Number.isNaN(date.getTime())) return ''
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${formatTime(iso)}`
}

function finiteNumber(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function toTextList(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item
        if (item && typeof item === 'object') {
          if (item.name && item.criteria) return `${item.name}：${item.criteria}`
          return item.name || item.title || item.detail || item.text || ''
        }
        return ''
      })
      .filter(Boolean)
  }
  if (typeof value === 'string' && value.trim()) return [value.trim()]
  return []
}

function mapHostDimensions(dims) {
  return {
    market: finiteNumber(dims?.marketValue),
    tech: finiteNumber(dims?.techFeasibility),
    commercial: finiteNumber(dims?.commercialReturn),
    cost: finiteNumber(dims?.implementationCost),
    risk: finiteNumber(dims?.riskControl),
    longTerm: finiteNumber(dims?.longTerm),
  }
}

function adaptProposal(proposal, cycleNo, plan) {
  const idPrefix = `c${cycleNo}-`
  const planContent = plan?.content && typeof plan.content === 'object' ? plan.content : null
  const phases = Array.isArray(planContent?.phases) ? planContent.phases : []
  const steps = Array.isArray(proposal.steps) ? proposal.steps : []
  let roadmap = []
  if (phases.length) {
    roadmap = phases.map((phase, index) => ({
      phase: `Phase ${index + 1}`,
      title: phase.name || `阶段 ${index + 1}`,
      duration: phase.duration || '待评估',
      ownerRole: planContent?.team?.[0]?.role || '项目组',
      deliverables: toTextList(phase.deliverables).length ? toTextList(phase.deliverables) : toTextList(phase.tasks),
      milestones: toTextList(phase.milestones),
      acceptance:
        toTextList(phase.deliverables).join('；') ||
        toTextList(planContent?.successCriteria).join('；') ||
        '按阶段交付物验收',
    }))
  } else if (steps.length) {
    roadmap = steps.map((step, index) => ({
      phase: `Phase ${index + 1}`,
      title: step.phase || `阶段 ${index + 1}`,
      duration: '待评估',
      ownerRole: '项目组',
      deliverables: [step.detail].filter(Boolean),
      milestones: [],
      acceptance: '完成该阶段交付物并确认',
    }))
  }
  if (!roadmap.length) {
    roadmap = [
      {
        phase: 'Phase 1',
        title: '方案实施',
        duration: '待评估',
        ownerRole: '项目组',
        deliverables: [proposal.coreIdea || proposal.summary || '按候选方案推进'].filter(Boolean),
        milestones: [],
        acceptance: proposal.conditions || '按成功标准验收',
      },
    ]
  }
  const risks = proposal.risks || planContent?.risks
  const architecture = proposal.technical || planContent?.approach || '待评审确认'
  const stack = toTextList(proposal.stack || planContent?.stack)
  const dataFlow = [planContent?.approach, ...toTextList(planContent?.dependencies)].filter(Boolean)
  return {
    id: `${idPrefix}${proposal.id}`,
    sourceId: proposal.id,
    cycle: cycleNo,
    title: proposal.title || '未命名方案',
    tagline: proposal.summary || proposal.coreIdea || '',
    keyAdvantage: toTextList(proposal.benefits)[0] || proposal.summary || '—',
    keyWeakness: toTextList(proposal.weaknesses)[0] || toTextList(risks)[0] || '—',
    summary: proposal.summary || '',
    coreIdea: proposal.coreIdea || proposal.summary || '—',
    advantages: toTextList(proposal.benefits),
    disadvantages: toTextList(proposal.weaknesses),
    targetUser: proposal.conditions || planContent?.approach || '待讨论确认',
    assumptions: toTextList(proposal.conditions).length ? toTextList(proposal.conditions) : ['待验证关键假设'],
    rawScores: {},
    roadmap,
    technical: {
      architecture,
      stack,
      dataFlow,
      risks: toTextList(risks),
    },
    budget: {
      oneTime: proposal.cost || (planContent?.budget ? String(planContent.budget) : '—'),
      monthly: proposal.resources || '—',
      pricing: proposal.revenue || '—',
      unitEconomics: proposal.conditions || '—',
      successMetrics: toTextList(proposal.successMetrics).length
        ? toTextList(proposal.successMetrics)
        : toTextList(planContent?.kpis),
    },
  }
}

function adaptBallots(cycle, cycleNo) {
  const proposals = {}
  const rawScores = {}
  const ballots = []
  if (!cycle || !cycle.ballots || typeof cycle.ballots !== 'object') return { proposals, rawScores, ballots }
  for (const [employeeId, ballot] of Object.entries(cycle.ballots)) {
    if (!ballot) continue
    ballots.push({
      employeeId: ballot.employeeId || employeeId,
      preferredProposalId: ballot.preferredProposalId ? `c${cycleNo}-${ballot.preferredProposalId}` : null,
      rationale: ballot.rationale || '',
      opposition: ballot.opposition || '',
      abstain: Boolean(ballot.abstain),
      abstainReason: ballot.abstainReason || '',
      sealed: Boolean(ballot.sealed),
    })
    if (!ballot.scores || ballot.abstain || typeof ballot.scores !== 'object') continue
    for (const [proposalId, dims] of Object.entries(ballot.scores)) {
      const mappedId = `c${cycleNo}-${proposalId}`
      if (!rawScores[mappedId]) rawScores[mappedId] = {}
      rawScores[mappedId][employeeId] = mapHostDimensions(dims)
    }
  }
  return { proposals, rawScores, ballots }
}

function adaptMessages(task) {
  const revisions = new Map()
  for (const entries of Object.values(task.positions || {})) {
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (entry?.messageId && entry.change === 'modified' && entry.after) {
        revisions.set(entry.messageId, entry)
      }
    }
  }
  const teamIds = new Set((task.team || []).map((employee) => employee.id))
  return (Array.isArray(task.messages) ? task.messages : []).map((message) => {
    const hostType = message.messageType || 'statement'
    let type = hostType === 'boss-note' ? 'boss' : hostType
    const isAnalysis = type === 'analysis'
    const revision = revisions.get(message.id)
    const structured = message.structured && typeof message.structured === 'object' ? message.structured : null
    const receiver = message.receiverId
    const targetEmployeeId =
      receiver && receiver !== message.senderId && teamIds.has(receiver) ? receiver : undefined
    const adapted = {
      id: message.id,
      employeeId: type === 'boss' ? 'boss' : message.senderId,
      stage: isAnalysis ? 'analysis' : 'debate',
      round: isAnalysis ? 0 : Math.max(1, Number(message.discussionRound || 1)),
      type,
      time: formatTime(message.createdAt),
      content: message.content || '',
      targetEmployeeId,
      refId:
        Array.isArray(message.referencedMessageIds) && message.referencedMessageIds.length
          ? message.referencedMessageIds[0]
          : undefined,
    }
    if (isAnalysis) {
      adapted.points = Array.isArray(structured?.keyPoints) ? structured.keyPoints : []
      if (typeof structured?.confidence === 'number') adapted.confidence = structured.confidence
    }
    if (revision) {
      adapted.type = 'revision'
      adapted.before = revision.before || ''
      adapted.after = revision.after || revision.position || ''
      adapted.reason = revision.reason || ''
      adapted.refId = undefined
    }
    return adapted
  })
}

function adaptSeatStatus(task, employeeIds) {
  const seatStatus = {}
  const activeRuns = Object.values(task.activeRuns || {}).filter((run) => run && run.employeeId)
  const positions = task.positions || {}
  for (const id of employeeIds) {
    const history = Array.isArray(positions[id]) ? positions[id] : []
    const last = history[history.length - 1]
    const active = activeRuns.find((run) => run.employeeId === id)
    if (task.status === 'PAUSED' && !active) {
      seatStatus[id] = { state: 'paused', label: '已暂停', stance: last?.position || '—' }
      continue
    }
    if (active) {
      if (active.kind === 'analysis' || task.status === 'ANALYZING') {
        seatStatus[id] = { state: 'thinking', label: '独立思考中…', stance: last?.position || '正在隔离上下文中分析需求' }
      } else if (active.kind === 'vote' || active.kind === 'voting') {
        seatStatus[id] = { state: 'thinking', label: '独立评分中…', stance: last?.position || '等待提交密封选票' }
      } else if (active.kind === 'proposal') {
        seatStatus[id] = { state: 'thinking', label: '撰写方案草案中…', stance: last?.position || '基于讨论整理方案' }
      } else {
        seatStatus[id] = {
          state: 'responding',
          label: `第 ${active.round ?? task.currentRound ?? '?'} 轮发言中…`,
          stance: last?.position || '正在生成发言',
        }
      }
      continue
    }
    if (last) {
      const modified = last.change === 'modified'
      let label = '发言完成'
      if (task.status === 'VOTING') label = '已完成讨论'
      else if (task.status === 'PROPOSING' || task.status === 'PLANNING') label = '已完成讨论'
      else if (task.status === 'PENDING_APPROVAL' || task.status === 'APPROVED') label = '会议结束'
      seatStatus[id] = {
        state: modified ? 'revised' : 'done',
        label: modified ? '已修正观点' : label,
        stance: last.position || '—',
      }
      continue
    }
    if (task.status === 'ANALYZING' || task.status === 'TEAM_BUILDING' || task.status === 'CREATED') {
      seatStatus[id] = { state: 'thinking', label: '独立思考中…', stance: '正在隔离上下文中分析需求' }
    } else if (task.status === 'FAILED') {
      seatStatus[id] = { state: 'failed', label: '运行失败', stance: '—' }
    } else {
      seatStatus[id] = { state: 'done', label: '等待发言', stance: '—' }
    }
  }
  return seatStatus
}

function adaptLogs(task) {
  const nameById = new Map((task.team || []).map((employee) => [employee.id, employee.name]))
  const logs = []
  for (const event of Array.isArray(task.events) ? task.events : []) {
    const type = event.type || 'event'
    const text = `${type}${event.text ? ` ${event.text}` : ''}`.trim()
    logs.push({
      time: formatTime(event.at, true),
      source: /boss/.test(type) ? 'boss' : /discussion|analysis|proposal|vote|plan|run|agent/.test(type) ? 'relay' : 'orchestrator',
      tone: /fail|error|cancel/.test(type) ? 'warn' : /approve|complete|done|reveal/.test(type) ? 'ok' : 'info',
      text,
    })
  }
  for (const run of Array.isArray(task.agentRuns) ? task.agentRuns : []) {
    const name = run.employeeId ? nameById.get(run.employeeId) || run.employeeId : 'moderator'
    logs.push({
      time: formatTime(run.startedAt, true),
      source: run.employeeId ? `agent.${name}` : 'orchestrator',
      tone: run.error ? 'warn' : run.endedAt ? 'ok' : 'info',
      text: `${run.kind || 'run'} round=${run.round ?? 0} attempt=${run.attempt ?? 1}${run.sessionId ? ` session=${run.sessionId}` : ''}${run.error ? ` error=${run.error}` : run.endedAt ? ' ok' : ' running'}`,
    })
  }
  return logs.slice(-80)
}

function summarizeExecution(execution) {
  if (!execution || typeof execution !== 'object') return null
  const stages = Array.isArray(execution.stages) ? execution.stages : []
  const tasks = stages.flatMap((stage) => (Array.isArray(stage.tasks) ? stage.tasks : []))
  const completedTaskCount = tasks.filter((task) => task.status === 'COMPLETED').length
  const blockedTaskCount = tasks.filter((task) => task.status === 'BLOCKED').length
  const currentStage = stages.find((stage) => !['COMPLETED', 'CANCELLED'].includes(stage.status)) || stages[stages.length - 1] || null
  const owner = stages.find((stage) => stage.owner)?.owner || ''
  return {
    status: execution.status || 'NOT_STARTED',
    progress: Number(execution.progress) || 0,
    stageCount: stages.length,
    taskCount: tasks.length,
    completedTaskCount,
    blockedTaskCount,
    currentStageName: currentStage?.name || '',
    owner,
    startedAt: execution.startedAt ? formatDateTime(execution.startedAt) : '',
    completedAt: execution.completedAt ? formatDateTime(execution.completedAt) : '',
    updatedAt: execution.updatedAt ? formatDateTime(execution.updatedAt) : '',
    proposalTitle: execution.proposalTitle || '',
  }
}

export function adaptTask(hostTask) {
  if (!hostTask || typeof hostTask !== 'object') return null
  const task = hostTask
  const team = Array.isArray(task.team) ? task.team : []
  const employeeIds = Array.isArray(task.employeeIds) && task.employeeIds.length
    ? [...task.employeeIds]
    : team.map((employee) => employee.id).filter(Boolean)
  const latestCycle = Array.isArray(task.cycles) && task.cycles.length ? task.cycles[task.cycles.length - 1] : null
  const cycleNo = latestCycle?.cycle ?? 1
  const plans = latestCycle?.plans && typeof latestCycle.plans === 'object' ? latestCycle.plans : {}
  const proposals = (latestCycle?.proposals || []).map((proposal) =>
    adaptProposal(proposal, cycleNo, plans[proposal.id] || plans[proposal.proposalId] || null),
  )
  const { rawScores, ballots } = adaptBallots(latestCycle, cycleNo)
  for (const proposal of proposals) proposal.rawScores = rawScores[proposal.id] || {}
  const positionMatrix = employeeIds
    .map((id) => {
      const history = Array.isArray(task.positions?.[id]) ? task.positions[id] : []
      if (!history.length) return null
      const first = history[0]
      const last = history[history.length - 1]
      return {
        employeeId: id,
        initial: first.position || '—',
        current: last.position || '—',
        status: last.change === 'modified' ? 'revised' : 'retained',
      }
    })
    .filter(Boolean)
  const decision = task.decision && typeof task.decision === 'object' ? task.decision : null
  const decisionCycle = decision?.cycle ?? cycleNo
  const approval = decision
    ? {
        proposalId: `c${decisionCycle}-${decision.proposalId}`,
        proposalTitle: decision.proposalTitle || '',
        status: 'approved',
        note: decision.note || '',
        approvedAt: formatDateTime(decision.approvedAt),
      }
    : null
  const hostOutcome = task.decisionRecord?.finalOutcome
  const finalOutcome = hostOutcome && typeof hostOutcome === 'object'
    ? {
        status: hostOutcome.status === 'completed' ? 'completed' : 'pending',
        actualResults: hostOutcome.actualResults || '',
        lessons: hostOutcome.lessons || '',
        bossEvaluation: hostOutcome.bossEvaluation || '',
        evaluatedAt: hostOutcome.evaluatedAt || null,
      }
    : { status: 'pending', actualResults: '', lessons: '', bossEvaluation: '', evaluatedAt: null }
  const submitted = Object.keys(latestCycle?.ballots || {})
  return {
    id: task.id,
    title: task.title || '',
    parentTaskId: task.parentTaskId || null,
    requirement: task.requirement || '',
    status: task.status || 'CREATED',
    stage: 0,
    currentRound: Number(task.currentRound) || 0,
    maxRounds: Number(task.maxRounds) || 3,
    minProposals: Number(task.minProposals) || proposals.length || 2,
    enforceIndependentAnalysis: true,
    promptTemplateIds: Array.isArray(task.promptTemplateIds) ? [...task.promptTemplateIds] : [],
    employeeIds,
    createdAt: formatDateTime(task.createdAt),
    updatedAt: formatDateTime(task.updatedAt),
    seatStatus: adaptSeatStatus(task, employeeIds),
    positionMatrix,
    conflicts: [],
    messages: adaptMessages(task),
    proposals,
    ballots,
    voteStatus: {
      submitted,
      total: employeeIds.length,
      revealed: Boolean(latestCycle?.voteResult),
      revealedAt: formatDateTime(latestCycle?.revealedAt || latestCycle?.voteResult?.lockedAt),
    },
    approval,
    finalOutcome,
    execution: summarizeExecution(task.execution),
    archived: Boolean(task.archivedAt),
    archivedAt: task.archivedAt || null,
    archivedBy: task.archivedBy || null,
    logs: adaptLogs(task),
    pausedFrom: task.pausedFrom || undefined,
    failure: task.failure || null,
    autoMock: false,
  }
}
