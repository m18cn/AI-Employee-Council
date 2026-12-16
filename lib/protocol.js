/**
 * author ：m18cn
 * 更改时间：2026-12-16 12:40:00
 * 更新·新增：新建；各阶段输出校验、引用解析与投票计分
 * return：校验函数与计分函数
 */
import { DIMENSIONS, REPLY_TYPES, REVIEW_SCOPE_LABEL, WEIGHTS } from './constants.js'
import { clampText } from './json.js'

const str = (value) => (typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '')
const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100

function textOf(value) {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value == null) return ''
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function stringItem(item) {
  if (typeof item === 'string') return item.trim()
  if (typeof item === 'number') return String(item)
  if (item && typeof item === 'object') {
    for (const key of ['text', 'description', 'desc', 'title', 'name', 'risk', 'point', 'item', 'content', 'detail', 'summary']) {
      if (typeof item[key] === 'string' && item[key].trim()) return item[key].trim()
    }
    return Object.values(item).filter((v) => typeof v === 'string' || typeof v === 'number').join('；').trim()
  }
  return ''
}

function listOfStrings(value, limit = 12) {
  const raw = Array.isArray(value) ? value : value == null || value === '' ? [] : [value]
  return raw.map(stringItem).filter(Boolean).slice(0, limit)
}

function listOfObjectStrings(value, keys, limit = 10) {
  const raw = Array.isArray(value) ? value : []
  const result = []
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) { result.push(item.trim()); continue }
    if (!item || typeof item !== 'object') continue
    const parts = []
    for (const key of keys) {
      const text = typeof item[key] === 'string' ? item[key].trim() : textOf(item[key])
      if (text) parts.push({ key, text })
    }
    if (!parts.length) continue
    result.push(parts.map((p) => p.text).join('：'))
  }
  return result.slice(0, limit)
}

function normalizeSteps(value) {
  const raw = Array.isArray(value) ? value : []
  const steps = []
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) { steps.push({ phase: '', detail: item.trim() }); continue }
    if (!item || typeof item !== 'object') continue
    let detail = str(item.detail ?? item.description ?? item.desc ?? item.content ?? item.task ?? '')
    if (!detail && Array.isArray(item.tasks)) detail = listOfStrings(item.tasks, 8).join('；')
    const phase = str(item.phase ?? item.name ?? item.title ?? item.stage ?? '')
    if (detail || phase) steps.push({ phase, detail: detail || phase })
  }
  return steps.slice(0, 12)
}

function clampScore(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  return Math.min(10, Math.max(1, Math.round(n * 100) / 100))
}

export function resolveEmployeeRef(team, raw, excludeId) {
  const text = typeof raw === 'string' ? raw.trim() : raw && typeof raw === 'object' ? str(raw.id ?? raw.employeeId ?? raw.name) : ''
  if (!text) return null
  const candidates = (team || []).filter((employee) => employee.id !== excludeId)
  const lower = text.toLowerCase()
  let found = candidates.find((employee) => employee.id.toLowerCase() === lower || employee.name.toLowerCase() === lower)
  if (found) return found
  // 按最长匹配，避免 "技术" 误配两个岗位
  const byName = candidates.filter((employee) => lower.includes(employee.name.toLowerCase()))
  if (byName.length) return byName.sort((a, b) => b.name.length - a.name.length)[0]
  const byRole = candidates.filter((employee) => employee.role && (lower.includes(employee.role) || employee.role.includes(text)))
  if (byRole.length) return byRole.sort((a, b) => b.role.length - a.role.length)[0]
  return null
}

export function normalizeReplyType(value) {
  const text = str(value).toLowerCase()
  if (REPLY_TYPES.includes(text)) return text
  if (/challenge|oppose|opposition|disagree|argue|质疑|反对|反驳/.test(text)) return 'challenge'
  if (/support|agree|endorse|支持|认同|赞同/.test(text)) return 'support'
  if (/question|ask|query|追问|提问|询问/.test(text)) return 'question'
  return 'supplement'
}

export function validateAnalysis(obj) {
  const position = str(obj.position ?? obj.corePosition ?? obj.judgement ?? obj.judgment ?? obj.coreJudgment ?? obj.claim)
  if (!position) throw new Error('缺少 position 字段（你的核心判断）')
  const confidence = Number(obj.confidence)
  return {
    understanding: clampText(str(obj.understanding ?? obj.problemUnderstanding ?? ''), 2000),
    position: clampText(position, 1500),
    keyPoints: listOfStrings(obj.keyPoints ?? obj.points ?? obj.key_points, 12),
    opportunities: listOfStrings(obj.opportunities ?? obj.opportunity ?? [], 10),
    risks: listOfStrings(obj.risks ?? obj.risk ?? [], 10),
    recommendation: clampText(str(obj.recommendation ?? obj.initialRecommendation ?? obj.suggestion ?? ''), 2000),
    proposalIdeas: listOfStrings(obj.proposalIdeas ?? obj.proposal_ideas ?? obj.ideas ?? [], 8),
    confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, Math.round(confidence * 100) / 100)) : null,
  }
}

function resolveMessageRef(task, rawRef, targetId) {
  const targetMessages = (task.messages || []).filter((m) => m.senderId === targetId
    && m.messageType !== 'boss-note' && m.messageType !== 'system-note')
  const ref = str(rawRef)
  if (!ref) return null
  return targetMessages.find((m) => m.id === ref) || null
}

/**
 * 校验一轮讨论中某名员工的输出。
 * @param {object} obj 模型 JSON
 * @param {{ task: object, employee: object, round: number, pending: object[] }} context
 */
export function validateDiscussion(obj, { task, employee, round, pending }) {
  const position = str(obj.position ?? obj.stance ?? obj.view ?? obj.opinion ?? obj.updatedPosition ?? '')
  const statement = str(obj.statement ?? obj.publicStatement ?? obj.summary ?? obj.content ?? '')
  if (!position && !statement) throw new Error('缺少 position / statement 字段（你的本轮立场与公开发言）')

  const rawReplies = Array.isArray(obj.replies) ? obj.replies : Array.isArray(obj.responses) ? obj.responses : []
  const replies = []
  for (const item of rawReplies) {
    if (!item || typeof item !== 'object') continue
    const target = resolveEmployeeRef(task.team, item.to ?? item.toEmployeeId ?? item.target ?? item.receiverId ?? item.receiver, employee.id)
    if (!target) continue
    const content = str(item.content ?? item.text ?? item.message ?? item.question ?? '')
    if (!content) continue
    const type = normalizeReplyType(item.type ?? item.kind)
    const rawRef = item.messageId ?? item.referencedMessageId ?? item.reference ?? item.replyTo ?? item.inReplyTo ?? null
    const ref = resolveMessageRef(task, rawRef, target.id)
    if (!ref) {
      const available = (task.messages || [])
        .filter((m) => m.senderId === target.id && m.messageType !== 'boss-note' && m.messageType !== 'system-note')
        .slice(-6).map((m) => m.id).join('、') || '暂无可引用消息'
      throw new Error(`你对 ${target.name} 的回复必须引用对方真实消息 ID；收到的 messageId=${JSON.stringify(rawRef)} 无效。可用消息：${available}`)
    }
    replies.push({
      toEmployeeId: target.id,
      type,
      content: clampText(content, 3000),
      referencedMessageIds: [ref.id],
    })
  }

  if (!replies.length) {
    throw new Error('replies 至少需要一条指向其他员工的有效回复（to 为员工 ID 或姓名，messageId 引用其真实发言，content 非空）')
  }

  for (const question of pending || []) {
    const answered = replies.some((reply) => reply.toEmployeeId === question.senderId
      && reply.referencedMessageIds.includes(question.id))
    if (!answered) {
      const sender = (task.team || []).find((e) => e.id === question.senderId)
      const typeLabel = question.messageType === 'question' ? '追问' : '质疑'
      throw new Error(`你还没有回应 ${sender?.name || question.senderId} 的${typeLabel}（消息 ${question.id}）。`
        + `请在 replies 中新增一条：to="${question.senderId}"，messageId="${question.id}"，给出你的回应内容。`)
    }
  }

  const continuation = obj.continueDebate ?? obj.wantMore ?? obj.furtherDebateNeeded ?? obj.needMoreDiscussion
  const revision = obj.revision && typeof obj.revision === 'object' ? obj.revision : {}
  const revisionRaw = revision.changed ?? obj.revisionChanged
  const revisionChanged = revisionRaw === true || revisionRaw === 'true'
    ? true
    : revisionRaw === false || revisionRaw === 'false'
      ? false
      : null
  return {
    position: clampText(position || statement, 1500),
    statement: clampText(statement || position, 3000),
    replies,
    revisionChanged,
    revisionBefore: clampText(str(revision.before ?? ''), 1500),
    revisionAfter: clampText(str(revision.after ?? ''), 1500),
    revisionReason: clampText(str(revision.reason ?? obj.revisionReason ?? obj.reason ?? ''), 1000),
    continueDebate: continuation === true || continuation === 'true',
    continueReason: clampText(str(obj.continueReason ?? obj.continue_reason ?? ''), 1000),
  }
}

export function validateProposalDraft(obj) {
  const title = str(obj.title ?? obj.name ?? '')
  const summary = str(obj.summary ?? obj.overview ?? obj.brief ?? '')
  if (!title) throw new Error('方案草案缺少 title')
  if (!summary) throw new Error('方案草案缺少 summary')
  const coreIdea = str(obj.coreIdea ?? obj.core_idea ?? obj.approach ?? obj.core ?? '')
  return {
    title: clampText(title, 120),
    summary: clampText(summary, 1200),
    coreIdea: clampText(coreIdea || summary, 2000),
    benefits: listOfStrings(obj.benefits ?? obj.advantages ?? [], 10),
    weaknesses: listOfStrings(obj.weaknesses ?? obj.disadvantages ?? [], 10),
    steps: normalizeSteps(obj.steps ?? obj.executionSteps ?? obj.plan ?? []),
    technical: clampText(textOf(obj.technical ?? obj.technicalApproach ?? ''), 3000),
    resources: clampText(textOf(obj.resources ?? obj.resourceInvestment ?? ''), 2000),
    cost: clampText(textOf(obj.cost ?? obj.costEstimate ?? ''), 2000),
    revenue: clampText(textOf(obj.revenue ?? obj.revenueExpectation ?? obj.expectedRevenue ?? ''), 2000),
    risks: listOfStrings(obj.risks ?? [], 10),
    conditions: clampText(textOf(obj.conditions ?? obj.applicableConditions ?? ''), 2000),
    successMetrics: listOfStrings(obj.successMetrics ?? obj.successCriteria ?? obj.kpis ?? [], 10),
  }
}

export function validateConsolidated(obj, team, minProposals = 2) {
  const minimum = Math.min(4, Math.max(2, Number(minProposals) || 2))
  const raw = Array.isArray(obj.proposals) ? obj.proposals : Array.isArray(obj.items) ? obj.items : null
  if (!raw) throw new Error('整合结果必须是 {"proposals": [...]} 结构')
  const proposals = []
  const errors = []
  for (const item of raw) {
    if (proposals.length >= 4) break
    try {
      const draft = validateProposalDraft(item)
      const sources = []
      const rawSources = Array.isArray(item.sources) ? item.sources : Array.isArray(item.source) ? item.source : [item.source]
      for (const source of rawSources) {
        const employee = resolveEmployeeRef(team, source, null)
        if (employee && !sources.includes(employee.id)) sources.push(employee.id)
      }
      if (!sources.length) {
        errors.push(`方案「${draft.title}」缺少有效的 sources 员工来源`)
        continue
      }
      proposals.push({ ...draft, sources })
    } catch (error) {
      errors.push(error.message)
    }
  }
  if (proposals.length < minimum) {
    throw new Error(`需要至少 ${minimum} 个有效且实质不同的候选方案，当前只有 ${proposals.length} 个`
      + (errors.length ? `（丢弃原因：${errors.slice(0, 3).join('；')}）` : ''))
  }
  return proposals
}

function referenceList(value, allowed) {
  const raw = Array.isArray(value) ? value : value == null || value === '' ? [] : [value]
  const refs = []
  for (const item of raw) {
    const id = str(item && typeof item === 'object' ? item.id ?? item.messageId ?? item.ref : item)
    if (!id) continue
    if (!allowed.has(id)) {
      throw new Error(`引用不存在：${id}（只能引用任务内真实消息 ID 或候选方案 ID）`)
    }
    if (!refs.includes(id)) refs.push(id)
  }
  return refs
}

function enumValue(value, allowed, fallback) {
  const text = str(value).toLowerCase()
  if (allowed.includes(text)) return text
  const aliases = {
    '事实': 'fact', '假设': 'assumption', '主观判断': 'opinion', '矛盾': 'contradiction', '过时': 'outdated',
    '有依据': 'supported', '支持': 'supported', '未验证': 'unverified', '待验证': 'unverified',
    '被反驳': 'contradicted', '反驳': 'contradicted',
    '高': 'high', '中': 'medium', '低': 'low',
  }
  return aliases[text] || fallback
}

function evidenceGradeValue(value) {
  const text = str(value).toUpperCase()
  if (['A', 'B', 'C', 'D'].includes(text)) return text
  const aliases = { '1': 'A', '2': 'B', '3': 'C', '4': 'D', '高': 'A', '中': 'B', '低': 'C', 'HIGH': 'A', 'MEDIUM': 'B', 'LOW': 'C' }
  return aliases[text] || ''
}

/**
 * 事实核查校验：只允许引用任务内真实消息/方案；scope 固定为「仅任务内核查」。
 */
export function validateFactCheck(obj, task, cycle) {
  const allowed = new Set([
    ...((task && Array.isArray(task.messages)) ? task.messages.map((m) => m.id) : []),
    ...((cycle && Array.isArray(cycle.proposals)) ? cycle.proposals.map((p) => p.id) : []),
  ])
  const rawClaims = Array.isArray(obj?.claims) ? obj.claims
    : Array.isArray(obj?.items) ? obj.items : []
  const claims = []
  for (const item of rawClaims.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue
    const claim = str(item.claim ?? item.statement ?? item.text ?? '')
    if (!claim) continue
    const sourceRefs = referenceList(item.sourceRefs ?? item.refs ?? item.references ?? item.evidenceRefs, allowed)
    if (!sourceRefs.length) {
      throw new Error(`核查项「${clampText(claim, 60)}」缺少 sourceRefs（必须引用提出该主张的消息或方案 ID）`)
    }
    const confidence = Number(item.confidence)
    claims.push({
      id: str(item.id ?? `c${claims.length + 1}`),
      claim: clampText(claim, 1200),
      type: enumValue(item.type ?? item.kind, ['fact', 'assumption', 'opinion', 'contradiction', 'outdated'], 'opinion'),
      verdict: enumValue(item.verdict ?? item.result, ['supported', 'unverified', 'contradicted', 'assumption', 'outdated'], 'unverified'),
      confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, Math.round(confidence * 100) / 100)) : null,
      sourceRefs,
      note: clampText(str(item.note ?? item.comment ?? item.evidence ?? ''), 1200),
    })
  }
  if (!claims.length) throw new Error('缺少 claims（至少一条有 sourceRefs 的核查项）')

  const keyAssumptions = []
  for (const item of (Array.isArray(obj?.keyAssumptions) ? obj.keyAssumptions : []).slice(0, 20)) {
    if (!item || typeof item !== 'object') continue
    const assumption = str(item.assumption ?? item.claim ?? item.text ?? '')
    if (!assumption) continue
    const sourceRefs = referenceList(item.sourceRefs ?? item.refs ?? item.references, allowed)
    if (!sourceRefs.length) {
      throw new Error(`关键假设「${clampText(assumption, 60)}」缺少 sourceRefs（必须注明该假设出自哪条消息或方案）`)
    }
    const confidence = Number(item.confidence)
    if (!Number.isFinite(confidence)) {
      throw new Error(`关键假设「${clampText(assumption, 60)}」缺少 confidence（0-1）`)
    }
    const evidenceGrade = evidenceGradeValue(item.evidenceGrade ?? item.evidence_grade ?? item.evidenceLevel)
    if (!evidenceGrade) {
      throw new Error(`关键假设「${clampText(assumption, 60)}」缺少 evidenceGrade（A/B/C/D）`)
    }
    keyAssumptions.push({
      assumption: clampText(assumption, 1200),
      verdict: enumValue(item.verdict ?? item.status, ['supported', 'unverified', 'contradicted', 'assumption', 'outdated'], 'unverified'),
      risk: enumValue(item.risk ?? item.severity, ['high', 'medium', 'low'], 'medium'),
      confidence: Math.min(1, Math.max(0, Math.round(confidence * 100) / 100)),
      evidenceGrade,
      sourceRefs,
      verification: clampText(str(item.verification ?? item.howToVerify ?? item.test ?? ''), 1000),
    })
  }

  return {
    scope: 'in-task-only',
    scopeLabel: REVIEW_SCOPE_LABEL,
    externalVerification: false,
    claims,
    keyAssumptions,
    summary: clampText(str(obj?.summary ?? obj?.overview ?? ''), 1500),
  }
}

/**
 * 反方审查校验：每个冻结方案至少被攻击一次；只基于任务内材料。
 */
export function validateDevilAdvocate(obj, cycle) {
  const proposals = Array.isArray(cycle?.proposals) ? cycle.proposals : []
  const ids = new Set(proposals.map((p) => p.id))
  const rawTargets = Array.isArray(obj?.targets) ? obj.targets
    : Array.isArray(obj?.proposals) ? obj.proposals
      : Array.isArray(obj?.critiques) ? obj.critiques : []
  const targets = []
  for (const item of rawTargets.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue
    const proposalId = str(item.proposalId ?? item.id ?? item.target ?? item.proposal ?? '')
    if (!ids.has(proposalId)) {
      throw new Error(`反方审查的 proposalId 无效：${proposalId || '（空）'}（可选：${[...ids].join('、')}）`)
    }
    const worstCase = str(item.worstCase ?? item.worst_case ?? item.failureScenario ?? item.scenario ?? '')
    if (!worstCase) throw new Error(`方案 ${proposalId} 缺少 worstCase（最坏情况）`)
    targets.push({
      proposalId,
      worstCase: clampText(worstCase, 1500),
      failureModes: listOfStrings(item.failureModes ?? item.failure_modes ?? [], 8),
      challengedAssumptions: listOfStrings(item.challengedAssumptions ?? item.challenged_assumptions ?? [], 8),
      competitiveBlindSpots: listOfStrings(item.competitiveBlindSpots ?? item.competitive_blind_spots ?? [], 8),
      severity: enumValue(item.severity, ['high', 'medium', 'low'], 'medium'),
    })
  }
  if (!targets.length) throw new Error('缺少 targets（至少审查一个候选方案）')
  for (const proposal of proposals) {
    if (!targets.some((target) => target.proposalId === proposal.id)) {
      throw new Error(`缺少对方案 ${proposal.id}「${proposal.title}」的反方审查`)
    }
  }
  const strongestObjection = str(obj?.strongestObjection ?? obj?.strongest_objection ?? obj?.strongestCritique ?? '')
  if (!strongestObjection) throw new Error('缺少 strongestObjection（最强反对意见）')
  const alternativeProposal = str(obj?.alternativeProposal ?? obj?.alternative_proposal ?? obj?.alternative ?? '')
  if (!alternativeProposal) throw new Error('缺少 alternativeProposal（更有竞争力的替代方案）')
  return {
    basis: 'task-material-only',
    basisLabel: '仅任务内材料',
    targets,
    strongestObjection: clampText(strongestObjection, 2000),
    alternativeProposal: clampText(alternativeProposal, 2500),
    summary: clampText(str(obj?.summary ?? obj?.overview ?? ''), 1500),
  }
}

export function validateBallot(obj, proposals) {
  const ids = proposals.map((p) => p.id)
  const abstainRaw = obj.abstain ?? obj.abstainVote ?? obj.isAbstain ?? false
  const abstain = abstainRaw === true || abstainRaw === 'true'
  const rationale = str(obj.rationale ?? obj.reason ?? obj.justification ?? obj.explanation ?? '')
  const opposition = str(obj.opposition ?? obj.objection ?? obj.dissent ?? '')
  if (abstain) {
    const abstainReason = str(obj.abstainReason ?? obj.abstain_reason ?? '')
    if (!abstainReason) throw new Error('弃权时必须填写 abstainReason 说明原因')
    return { abstain: true, abstainReason: clampText(abstainReason, 1000), rationale: clampText(rationale || abstainReason, 1500), scores: {}, preferredProposalId: null, opposition: '' }
  }

  let scoreMap = obj.scores ?? obj.ratings
  if (Array.isArray(scoreMap)) {
    const mapped = {}
    for (const entry of scoreMap) {
      if (!entry || typeof entry !== 'object') continue
      const pid = str(entry.proposalId ?? entry.id ?? entry.proposal)
      if (pid) mapped[pid] = entry
    }
    scoreMap = mapped
  }
  if (!scoreMap || typeof scoreMap !== 'object') throw new Error('缺少 scores 字段（每个候选方案的六维评分）')

  const scores = {}
  for (const pid of ids) {
    const raw = scoreMap[pid]
    if (!raw || typeof raw !== 'object') throw new Error(`缺少对方案 ${pid} 的评分`)
    scores[pid] = {}
    for (const dim of DIMENSIONS) {
      const value = clampScore(raw[dim.key] ?? raw[dim.key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)])
      if (value == null) throw new Error(`方案 ${pid} 的「${dim.label}」评分缺失或不是数字（需要 1-10）`)
      scores[pid][dim.key] = value
    }
  }
  const preferred = str(obj.preferredProposalId ?? obj.preferred ?? obj.choice ?? obj.voteFor)
  if (!ids.includes(preferred)) {
    throw new Error(`preferredProposalId 必须是候选方案 ID 之一：${ids.join(', ')}（收到 "${preferred}"）`)
  }
  if (!rationale) throw new Error('投票必须填写 rationale 说明投票理由')
  return { abstain: false, abstainReason: '', rationale: clampText(rationale, 2000), scores, preferredProposalId: preferred, opposition: clampText(opposition, 1500) }
}

export function computeBallotTotals(ballot, proposals) {
  if (ballot.abstain || !ballot.scores) return {}
  const totals = {}
  for (const proposal of proposals) {
    const dims = ballot.scores[proposal.id]
    if (!dims) continue
    let total = 0
    for (const dim of DIMENSIONS) total += dim.weight * Number(dims[dim.key] || 0)
    totals[proposal.id] = round2(total)
  }
  return totals
}

export function computeVoteResult(proposals, ballots) {
  const valid = ballots.filter((ballot) => !ballot.abstain && ballot.scores
    && proposals.every((p) => ballot.scores[p.id]))
  if (!valid.length) throw new Error('没有有效选票，无法计算结果')
  const rows = proposals.map((proposal) => {
    const dimensions = {}
    for (const dim of DIMENSIONS) {
      const sum = valid.reduce((acc, ballot) => acc + Number(ballot.scores[proposal.id][dim.key] || 0), 0)
      dimensions[dim.key] = round2(sum / valid.length)
    }
    let total = 0
    for (const dim of DIMENSIONS) total += dim.weight * dimensions[dim.key]
    const preferredVotes = valid.filter((ballot) => ballot.preferredProposalId === proposal.id).length
    return { proposalId: proposal.id, title: proposal.title, total: round2(total), dimensions, preferredVotes, rank: 0, tied: false }
  })
  rows.sort((a, b) => b.total - a.total || b.preferredVotes - a.preferredVotes || a.proposalId.localeCompare(b.proposalId))
  rows.forEach((row, index) => { row.rank = index + 1 })
  for (const row of rows) row.tied = rows.some((other) => other !== row && other.total === row.total)
  const margin = rows.length >= 2 ? round2(rows[0].total - rows[1].total) : null
  return {
    weights: { ...WEIGHTS },
    proposalCount: proposals.length,
    ballotCount: ballots.length,
    validBallotCount: valid.length,
    abstentionCount: ballots.length - valid.length,
    ranking: rows,
    top: rows[0].proposalId,
    margin,
  }
}

function normalizePlanTask(item) {
  if (typeof item === 'string' || typeof item === 'number') {
    const title = str(item)
    return title ? {
      title: clampText(title, 300), description: '', module: '', feature: '',
      subfeatures: [], technicalDesign: '', testTasks: [], acceptance: '', deliverables: [],
    } : null
  }
  if (!item || typeof item !== 'object') return null
  const title = str(item.title ?? item.name ?? item.task ?? item.detail ?? item.description ?? '')
  if (!title) return null
  return {
    title: clampText(title, 300),
    description: clampText(textOf(item.description ?? item.detail ?? ''), 1200),
    module: clampText(str(item.module ?? item.moduleName ?? ''), 120),
    feature: clampText(str(item.feature ?? item.featureName ?? ''), 120),
    subfeatures: listOfStrings(item.subfeatures ?? item.subFunctions ?? [], 12),
    technicalDesign: clampText(textOf(item.technicalDesign ?? item.technical_design ?? ''), 2000),
    testTasks: listOfStrings(item.testTasks ?? item.tests ?? [], 12),
    acceptance: clampText(textOf(item.acceptance ?? item.acceptanceCriteria ?? ''), 500),
    deliverables: listOfStrings(item.deliverables ?? [], 8),
  }
}

function normalizePlanModules(value) {
  const modules = []
  for (const module of Array.isArray(value) ? value : []) {
    if (!module || typeof module !== 'object') continue
    const name = str(module.name ?? module.title ?? module.module ?? '')
    const description = clampText(textOf(module.description ?? module.summary ?? ''), 1200)
    const features = []
    for (const feature of Array.isArray(module.features) ? module.features : []) {
      if (!feature || typeof feature !== 'object') continue
      const featureName = str(feature.name ?? feature.title ?? feature.feature ?? '')
      if (!featureName) continue
      features.push({
        name: clampText(featureName, 200),
        description: clampText(textOf(feature.description ?? feature.summary ?? ''), 1200),
        subfeatures: listOfStrings(feature.subfeatures ?? feature.subFunctions ?? [], 12),
        technicalDesign: clampText(textOf(feature.technicalDesign ?? feature.technical_design ?? ''), 2000),
        developmentTasks: listOfStrings(feature.developmentTasks ?? feature.tasks ?? [], 12),
        testTasks: listOfStrings(feature.testTasks ?? feature.tests ?? [], 12),
        acceptanceCriteria: listOfStrings(feature.acceptanceCriteria ?? feature.acceptance ?? [], 10),
        deliverables: listOfStrings(feature.deliverables ?? [], 8),
      })
    }
    if (!name && !features.length) continue
    modules.push({
      name: clampText(name || `功能模块 ${modules.length + 1}`, 200),
      description,
      features: features.slice(0, 8),
    })
    if (modules.length >= 12) break
  }
  return modules
}

export function validatePlan(obj) {
  const goal = str(obj.goal ?? obj.objective ?? obj.summary ?? '')
  if (!goal) throw new Error('执行计划缺少 goal（目标）')
  const rawPhases = Array.isArray(obj.phases) ? obj.phases : Array.isArray(obj.steps) ? obj.steps : []
  const phases = []
  for (const item of rawPhases) {
    if (!item || typeof item !== 'object') continue
    const name = str(item.name ?? item.phase ?? item.title ?? item.stage ?? '')
    const duration = str(item.duration ?? item.timeframe ?? item.timeline ?? '')
    const rawTasks = Array.isArray(item.tasks) ? item.tasks
      : Array.isArray(item.actions) ? item.actions
        : Array.isArray(item.work) ? item.work
          : [item.detail ?? item.description ?? '']
    const tasks = rawTasks.map(normalizePlanTask).filter(Boolean).slice(0, 12)
    const deliverables = listOfStrings(item.deliverables ?? item.outputs ?? item.results ?? [], 8)
    if (!name && !tasks.length) continue
    phases.push({
      name: clampText(name || `阶段 ${phases.length + 1}`, 120),
      duration: clampText(duration, 80),
      acceptance: clampText(textOf(item.acceptance ?? item.acceptanceCriteria ?? ''), 500),
      tasks,
      deliverables,
    })
  }
  if (!phases.length) throw new Error('执行计划缺少 phases（至少一个含任务的实施阶段）')
  const teamRaw = Array.isArray(obj.team) ? obj.team : []
  const team = []
  for (const item of teamRaw) {
    if (typeof item === 'string' && item.trim()) { team.push({ role: item.trim(), responsibility: '' }); continue }
    if (!item || typeof item !== 'object') continue
    const role = str(item.role ?? item.position ?? item.name ?? '')
    const responsibility = str(item.responsibility ?? item.responsibilities ?? item.duty ?? item.task ?? '')
    if (role || responsibility) team.push({ role: clampText(role, 100), responsibility: clampText(responsibility, 600) })
  }
  const milestones = (Array.isArray(obj.milestones) ? obj.milestones : []).map((item) => {
    if (typeof item === 'string') return { name: item.trim(), criteria: '' }
    return { name: str(item?.name ?? item?.title ?? item?.milestone ?? ''), criteria: str(item?.criteria ?? item?.description ?? item?.output ?? '') }
  }).filter((m) => m.name || m.criteria).slice(0, 12)
  const risks = (Array.isArray(obj.risks) ? obj.risks : []).map((item) => {
    if (typeof item === 'string') return { risk: item.trim(), mitigation: '' }
    return { risk: str(item?.risk ?? item?.name ?? item?.description ?? ''), mitigation: str(item?.mitigation ?? item?.response ?? item?.plan ?? item?.countermeasure ?? '') }
  }).filter((r) => r.risk || r.mitigation).slice(0, 12)
  return {
    goal: clampText(goal, 2000),
    approach: clampText(textOf(obj.approach ?? obj.strategy ?? ''), 3000),
    phases,
    modules: normalizePlanModules(obj.modules),
    team: team.slice(0, 12),
    budget: clampText(textOf(obj.budget ?? obj.resources ?? ''), 2000),
    milestones: milestones.slice(0, 12),
    risks,
    kpis: listOfStrings(obj.kpis ?? obj.metrics ?? [], 12),
    dependencies: listOfStrings(obj.dependencies ?? [], 10),
    successCriteria: listOfStrings(obj.successCriteria ?? obj.success_metrics ?? [], 10),
  }
}
