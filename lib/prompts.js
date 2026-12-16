/**
 * author ：m18cn
 * 更改时间：2026-12-16 12:40:00
 * 更新·新增：新建；各阶段系统提示与用户提示词
 * return：提示词构建函数
 */
import {
  DIMENSIONS, MESSAGE_TYPE_LABELS, REPLY_TYPE_LABELS, REVIEWERS, REVIEW_SCOPE_LABEL, STATUS_LABELS,
} from './constants.js'
import { clampText } from './json.js'
import { skillsFor } from './knowledge.js'
import { promptTemplatesFor } from './prompt-templates.js'
import { roleTemplateFor } from './role-templates.js'

export function employeeLabel(employee) {
  return `${employee.name} · ${employee.role}`
}

export function knowledgeForTask(task, knowledge) {
  const snapshot = task?.snapshot
  if (!snapshot || typeof snapshot !== 'object') return knowledge
  const hasSnapshotSkills = snapshot.skills !== undefined
  const rawSkills = snapshot.skills && typeof snapshot.skills === 'object' && !Array.isArray(snapshot.skills)
    ? Object.values(snapshot.skills)
    : Array.isArray(snapshot.skills)
      ? snapshot.skills
      : Array.isArray(knowledge.skills) ? knowledge.skills : []
  const skills = rawSkills.filter((skill) => skill && typeof skill.id === 'string')
  return {
    ...knowledge,
    rules: typeof snapshot.rules === 'string' && snapshot.rules ? snapshot.rules : knowledge.rules,
    rulesVersion: snapshot.rulesVersion || knowledge.rulesVersion,
    skills: hasSnapshotSkills ? skills : knowledge.skills,
    skillMap: hasSnapshotSkills ? new Map(skills.map((skill) => [skill.id, skill])) : knowledge.skillMap,
  }
}

function confirmedExperiencesFor(employee, knowledge, task) {
  const snapshot = task?.snapshot
  const source = snapshot && snapshot.experiences !== undefined
    ? snapshot.experiences
    : knowledge?.experiences
  if (!source || typeof source !== 'object') return []
  const raw = Array.isArray(source)
    ? source.filter((entry) => entry && entry.employeeId === employee.id)
    : Array.isArray(source[employee.id])
      ? source[employee.id]
      : source[employee.id] && typeof source[employee.id] === 'object'
        ? [source[employee.id]]
        : []
  return raw.filter((entry) => entry && entry.confirmed === true
    && entry.reviewStatus === 'confirmed' && !entry.expiredAt)
}

function experiencePrompt(experiences) {
  if (!experiences.length) return []
  const entries = experiences.map((entry, index) => {
    const source = entry.taskTitle || entry.taskId || '历史任务'
    const version = entry.version ? ` · v${entry.version}` : ''
    return [
      `### 经验 ${index + 1}（来源：${source}${version}）`,
      ...(entry.scope ? [`- 适用范围：${entry.scope}`] : []),
      `- 当时假设：${entry.assumptions || '未记录'}`,
      `- 证据：${entry.evidence || '未记录'}`,
      `- 实际结果：${entry.actualResults || '未记录'}`,
      `- 偏差：${entry.deviation || '未记录'}`,
    ].join('\n')
  })
  return [
    '',
    '## 已复盘确认的经验',
    '以下条目已由老板复盘确认，可作为本次任务的判断参考；其中仍属假设的内容不得当作已验证事实。',
    entries.join('\n\n'),
  ]
}

export function employeeSystemPrompt(employee, knowledge, task) {
  const source = knowledgeForTask(task, knowledge)
  const skills = skillsFor(employee, source)
  const experiences = confirmedExperiencesFor(employee, source, task)
  const frozen = Array.isArray(task?.snapshot?.employees)
    ? task.snapshot.employees.find((entry) => entry && entry.id === employee.id)
    : null
  const currentRoleTemplate = roleTemplateFor(employee)
  const roleTemplate = {
    key: frozen?.roleTemplateKey || currentRoleTemplate.key,
    title: frozen?.roleTemplateTitle || currentRoleTemplate.title,
    content: frozen?.roleTemplate || currentRoleTemplate.content,
    source: frozen?.roleTemplateSource || currentRoleTemplate.source,
  }
  const personalRules = frozen && frozen.personalRules !== undefined
    ? frozen.personalRules
    : (employee.agentsMd || '')
  const skillText = skills.length
    ? skills.map((skill) => `### ${skill.name}：${skill.description || skill.id}\n${skill.content}`).join('\n\n')
    : '（未配置额外技能，请依据你的岗位与判断标准工作。）'
  return [
    `你是「${employee.name}」，AI 员工团队中长期任职的${employee.role}。`,
    '',
    '## 你的员工档案',
    `- 岗位：${employee.role}`,
    `- 人设：${employee.persona || '未指定'}`,
    `- 专业能力：${employee.expertise || '未指定'}`,
    `- 思考风格：${employee.thinkingStyle || '未指定'}`,
    `- 决策偏好：${employee.decisionBias || '未指定'}`,
    `- 发言规则：${employee.speakingRule || '必须提出自己的独立判断'}`,
    '',
    '## 公司通用行为规范',
    source.rules,
    '',
    `## 岗位专属行为规范（${roleTemplate.title}）`,
    '以下岗位思考重点是判断视角，不是讨论范围限制；你仍可从自己的专业角度质疑其他领域。',
    roleTemplate.content,
    ...(personalRules ? ['', '## 员工个人行为规范', personalRules] : []),
    '',
    '## 你的专业技能（执行任务时应用）',
    skillText,
    ...experiencePrompt(experiences),
    '',
    '## 输出纪律',
    '- 必须基于你的独立判断与专业标准；不得臆造事实或数据，不确定时明确写出假设。',
    '- 你的发言只代表你自己，不得替其他员工发言或编造其他员工的立场。',
    '- 最终回复必须只包含一个合法的 JSON 对象：不要 Markdown 代码块、不要解释、不要前后缀文字。',
    '- JSON 字符串内不要出现未转义的双引号或换行。',
  ].join('\n')
}

function moderatorSystemPrompt(knowledge, job) {
  return [
    `你是「决策记录员」——${job}。`,
    '你是中立的会议主持与记录者，不是投票成员，不代表任何岗位立场。',
    '你的职责是忠实整合、规范结构与补齐可执行细节，不得改变员工方案的实质立场，不得编造员工没有表达过的观点或数据。',
    '',
    '## 团队最高行为规则（同样适用）',
    knowledge.rules,
    '',
    '## 输出纪律',
    '- 最终回复必须只包含一个合法的 JSON 对象：不要 Markdown 代码块、不要解释、不要前后缀文字。',
    '- 信息不足时使用合理的明确假设或留空字符串，不得编造数字来源。',
  ].join('\n')
}

export function moderatorConsolidationSystem(knowledge) {
  return moderatorSystemPrompt(knowledge, '负责把员工提交的方案草案整合为若干有实质差异的候选方案')
}

export function moderatorPlanSystem(knowledge) {
  return moderatorSystemPrompt(knowledge, '负责根据候选方案与投票意见编写详细、可执行的计划')
}

function reviewerSystemPrompt(knowledge, reviewer, job) {
  return [
    `你是「${reviewer.name}」——内置独立审查角色（${reviewer.role}），不是团队成员、不参与投票，也不代表任何员工岗位。`,
    `你的职责：${job}`,
    '',
    '## 审查边界（必须遵守）',
    `- 这是任务内材料审查，所有结论都限定为「${REVIEW_SCOPE_LABEL}」。`,
    '- 你没有任何联网、文件、终端或外部检索工具；不得声称已核验现实世界的数据、市场事实或外部来源。',
    '- 只能依据任务内提供的客户需求、员工发言（含消息 ID）和候选方案；材料不足时明确写“任务内材料无法验证”。',
    '- 不得编造来源、消息 ID、方案 ID 或员工观点；引用必须使用任务内真实存在的 ID。',
    '- 不得迎合共识，也不得为了反对而反对；每项判断都要说明依据与失效条件。',
    '',
    '## 团队最高行为规则（仅作背景）',
    knowledge.rules,
    '',
    '## 输出纪律',
    '- 最终回复必须只包含一个合法的 JSON 对象：不要 Markdown 代码块、不要解释、不要前后缀文字。',
    '- JSON 字符串内不要出现未转义的双引号或换行。',
  ].join('\n')
}

export function factCheckerSystemPrompt(knowledge) {
  return reviewerSystemPrompt(knowledge, REVIEWERS.factChecker, [
    '核查员工提出的关键事实、数据、市场判断和技术论据，识别没有证据支持的结论。',
    '区分事实、假设和主观判断，检查任务内引用是否真实、是否相互矛盾或过时，给关键结论标注证据可信度。',
    '输出 claims（逐项核查）与 keyAssumptions（关键假设）；sourceRefs 只能引用任务内真实消息 ID 或候选方案 ID。',
  ].join(''))
}

export function devilAdvocateSystemPrompt(knowledge) {
  return reviewerSystemPrompt(knowledge, REVIEWERS.devilAdvocate, [
    '专门寻找当前方案的漏洞、失败可能性和被忽略的竞争因素，而不是帮助团队达成共识。',
    '对每个候选方案构造最坏情况、挑战商业模式与关键假设，提出更有竞争力的替代方案。',
    '输出必须覆盖每个候选方案 ID（targets），并给出 strongestObjection 与 alternativeProposal。',
  ].join(''))
}

function notesBlock(task) {
  const notes = Array.isArray(task.bossNotes) ? task.bossNotes : []
  if (!notes.length) return '无'
  return notes.map((note, index) => `${index + 1}. ${note.round != null ? `（第 ${note.round} 轮）` : '（待纳入讨论）'}${note.text}`).join('\n')
}

function senderName(task, id) {
  if (id === 'boss') return '老板'
  if (id === 'moderator') return '决策记录员'
  const emp = (task.team || []).find((e) => e.id === id)
  return emp ? employeeLabel(emp) : id
}

function formatAnalysisMessage(message, task) {
  const data = message.structured || {}
  const lines = [`[${message.id}] ${senderName(task, message.senderId)} 的独立分析：`]
  lines.push(`- 核心判断：${clampText(data.position || message.content, 600)}`)
  if (data.understanding) lines.push(`- 问题理解：${clampText(data.understanding, 500)}`)
  if (Array.isArray(data.keyPoints) && data.keyPoints.length) lines.push(`- 要点：${clampText(data.keyPoints.join('；'), 700)}`)
  if (Array.isArray(data.opportunities) && data.opportunities.length) lines.push(`- 机会：${clampText(data.opportunities.join('；'), 500)}`)
  if (Array.isArray(data.risks) && data.risks.length) lines.push(`- 风险：${clampText(data.risks.join('；'), 500)}`)
  if (data.recommendation) lines.push(`- 初步建议：${clampText(data.recommendation, 500)}`)
  if (Array.isArray(data.proposalIdeas) && data.proposalIdeas.length) lines.push(`- 初步方案想法：${clampText(data.proposalIdeas.join('；'), 500)}`)
  return lines.join('\n')
}

export function formatMessage(message, task) {
  if (message.messageType === 'analysis') return formatAnalysisMessage(message, task)
  if (message.messageType === 'boss-note') return `[${message.id}] 老板补充要求：${clampText(message.content, 1500)}`
  if (message.messageType === 'statement') {
    return `[${message.id}] ${senderName(task, message.senderId)} 公开立场：${clampText(message.content, 1500)}`
  }
  if (message.messageType === 'system-note') return `[${message.id}] 系统记录：${clampText(message.content, 800)}`
  const label = MESSAGE_TYPE_LABELS[message.messageType] || message.messageType
  const refs = Array.isArray(message.referencedMessageIds) && message.referencedMessageIds.length
    ? `（引用 ${message.referencedMessageIds.join(', ')}）` : ''
  const receiver = message.receiverId && message.receiverId !== 'public' ? ` → ${senderName(task, message.receiverId)}` : ''
  return `[${message.id}] ${senderName(task, message.senderId)}${receiver}【${label}】${refs}：${clampText(message.content, 1500)}`
}

function renderTranscriptSections(messages, task) {
  if (!messages.length) return '（暂无历史消息）'
  const byRound = new Map()
  for (const message of messages) {
    const round = message.discussionRound ?? 0
    if (!byRound.has(round)) byRound.set(round, [])
    byRound.get(round).push(message)
  }
  const sections = []
  for (const round of [...byRound.keys()].sort((a, b) => a - b)) {
    const title = round === 0 ? '第 0 轮 · 独立分析' : `第 ${round} 轮 · 圆桌讨论`
    sections.push(`【${title}】\n${byRound.get(round).map((m) => formatMessage(m, task)).join('\n')}`)
  }
  return sections.join('\n\n')
}

function buildArchiveSummary(task, archived) {
  const constraints = []
  const seenConstraints = new Set()
  const addConstraint = (value) => {
    const text = clampText(String(value || '').trim(), 420)
    if (text && !seenConstraints.has(text)) {
      seenConstraints.add(text)
      constraints.push(text)
    }
  }
  addConstraint(task.requirement)
  for (const note of task.bossNotes || []) addConstraint(note?.text)
  const positions = []
  for (const employee of task.team || []) {
    let last = null
    for (const message of archived) {
      if (message.senderId === employee.id && ['analysis', 'statement'].includes(message.messageType)) last = message
    }
    if (!last) continue
    positions.push({
      employeeId: employee.id, name: employee.name, role: employee.role,
      round: last.discussionRound ?? 0, messageId: last.id, position: clampText(last.content, 320),
    })
  }
  const keyReferences = archived
    .filter((message) => ['challenge', 'question', 'support', 'supplement'].includes(message.messageType))
    .slice(-10)
    .map((message) => ({
      id: message.id, from: message.senderId, to: message.receiverId, type: message.messageType,
      refs: [...(message.referencedMessageIds || [])], content: clampText(message.content, 180),
    }))
  const roundEnds = (task.rounds || []).filter((round) => round.endReason).slice(-6)
    .map((round) => ({ round: round.round, endReason: round.endReason }))
  return {
    constraints: constraints.slice(0, 5),
    positions: positions.slice(0, 8),
    keyReferences,
    roundEnds,
  }
}

function renderArchiveSummary(archive) {
  const summary = archive.summary || {}
  const lines = ['【已归档较早消息摘要（保留关键决策、引用与限制条件）】']
  if (summary.constraints?.length) {
    lines.push('- 需求与限制条件：')
    for (const item of summary.constraints) lines.push(`  - ${item}`)
  }
  if (summary.positions?.length) {
    lines.push('- 员工在归档时的最新立场：')
    for (const item of summary.positions) {
      lines.push(`  - [${item.messageId}] 第 ${item.round} 轮 · ${item.name}（${item.role}）：${item.position}`)
    }
  }
  if (summary.keyReferences?.length) {
    lines.push('- 关键引用与回应：')
    for (const item of summary.keyReferences) {
      const refs = item.refs?.length ? `，引用 ${item.refs.join(', ')}` : ''
      lines.push(`  - [${item.id}] ${item.from} → ${item.to}（${item.type}${refs}）：${item.content}`)
    }
  }
  if (summary.roundEnds?.length) {
    lines.push(`- 已归档轮次结束原因：${summary.roundEnds.map((item) => `第${item.round}轮=${item.endReason}`).join('；')}`)
  }
  if (archive.archivedMessageIds?.length) {
    lines.push(`- 已归档消息：${archive.archivedMessageIds.join(', ')}`)
  }
  return lines.join('\n')
}

/**
 * 为超过预算的讨论记录生成可持久化的归档摘要；不会截断或丢弃 task.messages。
 */
export function buildTranscriptArchive(task, upToRound, maxChars = 26000) {
  const messages = (task.messages || []).filter((m) => (m.discussionRound ?? 0) <= upToRound)
  if (!messages.length) return null
  const fullText = renderTranscriptSections(messages, task)
  const trigger = Math.min(16000, Math.max(4000, maxChars - 8000))
  if (fullText.length <= trigger) return null
  const keepTarget = Math.min(9000, Math.max(2500, maxChars - 13000))
  const lengths = messages.map((message) => formatMessage(message, task).length + 1)
  let remaining = lengths.reduce((sum, length) => sum + length, 0)
  let cut = 0
  while (cut < messages.length - 1 && remaining > keepTarget) {
    remaining -= lengths[cut]
    cut += 1
  }
  if (!cut) return null
  const archived = messages.slice(0, cut)
  return {
    version: 1,
    archivedMessageIds: archived.map((message) => message.id),
    archivedCount: archived.length,
    archivedThroughRound: archived[archived.length - 1]?.discussionRound ?? 0,
    summary: buildArchiveSummary(task, archived),
  }
}

export function formatTranscript(task, upToRound, maxChars = 26000) {
  const messages = (task.messages || []).filter((m) => (m.discussionRound ?? 0) <= upToRound)
  if (!messages.length) return '（暂无历史消息）'
  const archivedIds = new Set(task.transcriptArchive?.archivedMessageIds || [])
  const recent = messages.filter((message) => !archivedIds.has(message.id))
  const archiveText = task.transcriptArchive ? renderArchiveSummary(task.transcriptArchive) : ''
  const recentText = renderTranscriptSections(recent, task)
  if (!archiveText) {
    if (recentText.length <= maxChars) return recentText
    return `（较早记录因长度限制从开头省略；最近记录如下）\n${recentText.slice(recentText.length - maxChars)}`
  }
  const joined = [archiveText, recent && recent.length ? recentText : ''].filter(Boolean).join('\n\n')
  if (joined.length <= maxChars) return joined
  const available = maxChars - archiveText.length - 60
  if (available <= 200) return clampText(archiveText, maxChars)
  return `${archiveText}\n\n（较新的原始记录因长度限制从开头省略；最近记录如下）\n${recentText.slice(-available)}`
}

function positionsBlock(task, employeeId) {
  const history = task.positions?.[employeeId] || []
  if (!history.length) return '（暂无）'
  return history.map((entry) => {
    const label = entry.round === 0 ? '独立分析' : `第 ${entry.round} 轮`
    const change = entry.change === 'modified' ? '已修改' : entry.change === 'retained' ? '坚持' : '初始'
    return `- ${label}（${change}）：${clampText(entry.position, 500)}${entry.change === 'modified' && entry.reason ? `（原因：${clampText(entry.reason, 300)}）` : ''}`
  }).join('\n')
}

function directionsBlock(task) {
  const templates = task.snapshot && Array.isArray(task.snapshot.promptTemplates)
    ? task.snapshot.promptTemplates
    : promptTemplatesFor(task.promptTemplateIds)
  if (!templates.length) {
    return '（本次未指定额外讨论方向，请按你的岗位与专业判断展开。）'
  }
  return [
    '老板为本次讨论指定了以下方向/思考角度。请将模板中的框架与问题应用到本次客户需求与当前阶段任务上（模板末尾的「主题：」即本次客户需求与待讨论的问题）；这些方向是额外视角，不替代客户原始需求，也不要机械逐条复述。',
    ...templates.map((template, index) => [
      `### 方向 ${index + 1}：${template.name}${template.nameEn ? `（${template.nameEn}）` : ''}`,
      `标签：${[template.domain, template.stage, ...(template.action || [])].filter(Boolean).join(' · ') || '未分类'}`,
      template.body,
    ].join('\n')),
  ].join('\n\n')
}

export function buildAnalysisPrompt(employee, task) {
  return [
    '## 客户原始需求',
    task.requirement,
    '',
    '## 老板补充要求',
    notesBlock(task),
    '',
    '## 本次讨论方向 / 思考角度',
    directionsBlock(task),
    '',
    '## 任务：独立分析',
    '你现在处于「独立分析」阶段。你看不到其他员工的任何结论，请完全基于你的岗位、人设、专业技能和判断标准独立完成分析。',
    '不要猜测其他员工的观点，也不要在本阶段假设方案已经确定。',
    '',
    '请只输出如下 JSON 对象：',
    '{',
    '  "understanding": "你对客户需求的理解（包括真实问题与关键假设）",',
    '  "position": "你的核心判断，一句话",',
    '  "keyPoints": ["支撑你判断的要点"],',
    '  "opportunities": ["你看到的机会"],',
    '  "risks": ["你识别的主要风险"],',
    '  "recommendation": "你的初步建议",',
    '  "proposalIdeas": ["你认为值得考虑的方案方向"],',
    '  "confidence": 0.0',
    '}',
    'confidence 是 0 到 1 之间的小数，表示你对该判断的把握程度。',
  ].join('\n')
}

export function buildDiscussionPrompt(employee, task, round, pending) {
  const maxRounds = task.maxRounds
  const notes = (task.bossNotes || []).filter((note) => note.appliedRound === round)
  const pendingText = (pending || []).length
    ? pending.map((m) => `- [${m.id}] ${senderName(task, m.senderId)} 的${m.messageType === 'question' ? '追问' : '质疑'}：${clampText(m.content, 800)}`).join('\n')
    : '无'
  return [
    '## 客户原始需求',
    task.requirement,
    '',
    '## 老板补充要求（全部）',
    notesBlock(task),
    ...(notes.length ? ['', '### 本轮新加入的老板补充要求', ...notes.map((n) => `- ${n.text}`)] : []),
    '',
    '## 本次讨论方向 / 思考角度',
    directionsBlock(task),
    '',
    '## 圆桌讨论记录（带消息 ID，按轮次）',
    formatTranscript(task, round),
    '',
    '## 你此前的立场变化',
    positionsBlock(task, employee.id),
    '',
    '## 你必须在本轮回应的直接质疑/追问',
    pendingText,
    '',
    `## 当前是第 ${round} 轮圆桌讨论（正常最多 ${maxRounds} 轮，老板补充可增加）`,
    '请完成本轮讨论：',
    '1. 阅读其他员工的真实发言，给出你本轮的公开发言 statement 与本轮结束时的立场 position。',
    '2. 至少向一位其他员工发出回应（replies 至少一条）。每条 reply 的 to 必须是员工 ID 或姓名，messageId 必须引用对方此前的真实消息 ID，type 可选 challenge（质疑）/ support（支持）/ question（追问）/ supplement（补充）。',
    '3. 如果上方列有你必须回应的质疑或追问，必须逐一在 replies 中引用对应消息 ID 并回应。',
    '4. 不要为了反对而反对：可以支持、追问、补充，也可以坚持原观点。如果其他员工的证据改变了你的判断，请在 revision 中说明修改原因；没有改变就写 changed=false。',
    '5. 判断是否还需要下一轮讨论（continueDebate），并说明 continueReason。',
    '',
    '请只输出如下 JSON 对象：',
    '{',
    '  "position": "你本轮结束时的立场",',
    '  "statement": "你的公开发言",',
    '  "replies": [',
    '    {"to": "员工ID或姓名", "messageId": "对方消息ID", "type": "challenge|support|question|supplement", "content": "你的回应"}',
    '  ],',
    '  "revision": {"changed": false, "before": "你之前的立场", "after": "你现在立场", "reason": "修改原因（未修改可留空）"},',
    '  "continueDebate": false,',
    '  "continueReason": ""',
    '}',
  ].join('\n')
}

export function buildProposalDraftPrompt(employee, task) {
  return [
    '## 客户原始需求',
    task.requirement,
    '',
    '## 老板补充要求',
    notesBlock(task),
    '',
    '## 本次讨论方向 / 思考角度',
    directionsBlock(task),
    '',
    '## 圆桌讨论记录',
    formatTranscript(task, task.currentRound || 0, 22000),
    '',
    '## 你此前的立场变化',
    positionsBlock(task, employee.id),
    '',
    '## 任务：提交一个完整方案草案',
    '现在进入「方案形成」阶段。请基于讨论与你的专业判断，提出一个你认为值得进入投票的完整方案。',
    '你的方案应体现你的岗位视角，与其他岗位的方案形成实质差异；不要为了凑数提出自己都不相信的方案。',
    '',
    '请只输出如下 JSON 对象：',
    '{',
    '  "title": "方案名称",',
    '  "summary": "一句话摘要",',
    '  "coreIdea": "核心思路",',
    '  "benefits": ["优势"],',
    '  "weaknesses": ["劣势"],',
    '  "steps": [{"phase": "阶段名称", "detail": "具体做什么"}],',
    '  "technical": "技术方案与技术选型",',
    '  "resources": "人力、时间等资源投入",',
    '  "cost": "成本估算（含假设）",',
    '  "revenue": "收益预期与盈利模式",',
    '  "risks": ["主要风险"],',
    '  "conditions": "适用条件",',
    '  "successMetrics": ["如何判断成功"]',
    '}',
  ].join('\n')
}

export function buildConsolidationPrompt(task, drafts) {
  const minProposals = Math.min(4, Math.max(2, Number(task.minProposals) || 2))
  const draftText = drafts.map(({ employee, draft }, index) => {
    return `【草案 ${index + 1}】来自 ${employee.id}（${employeeLabel(employee)}）\n${JSON.stringify(draft, null, 2)}`
  }).join('\n\n')
  return [
    '## 客户原始需求',
    task.requirement,
    '',
    '## 老板补充要求',
    notesBlock(task),
    '',
    '## 员工提交的方案草案',
    draftText,
    '',
    '## 任务：整合候选方案',
    `请把以上草案整合成 ${minProposals} 到 4 个有实质差异的候选方案：`,
    '- 合并高度重复、仅有措辞差异的草案；保留不同路径、不同取舍的关键分歧。',
    '- 不要凭空创造与草案无关的新方案；可以规范措辞、补齐字段，但不得改变方案实质立场。',
    '- 每个方案用 sources 列出贡献员工 ID（可多个）。',
    `- 必须至少输出 ${minProposals} 个方案，且每个方案都必须有有效的 sources 员工来源。`,
    '',
    '请只输出如下 JSON 对象：',
    '{',
    '  "proposals": [',
    '    {',
    '      "title": "方案名称",',
    '      "summary": "一句话摘要",',
    '      "coreIdea": "核心思路",',
    '      "benefits": ["优势"],',
    '      "weaknesses": ["劣势"],',
    '      "steps": [{"phase": "阶段", "detail": "具体做什么"}],',
    '      "technical": "技术方案",',
    '      "resources": "资源投入",',
    '      "cost": "成本估算",',
    '      "revenue": "收益预期",',
    '      "risks": ["风险"],',
    '      "conditions": "适用条件",',
    '      "successMetrics": ["成功标准"],',
    '      "sources": ["员工ID"]',
    '    }',
    '  ]',
    '}',
  ].join('\n')
}

function reviewProposalJson(cycle) {
  return JSON.stringify((cycle.proposals || []).map((p) => ({
    id: p.id, title: p.title, summary: p.summary, coreIdea: p.coreIdea,
    benefits: p.benefits, weaknesses: p.weaknesses, steps: p.steps,
    technical: p.technical, resources: p.resources, cost: p.cost, revenue: p.revenue,
    risks: p.risks, conditions: p.conditions, successMetrics: p.successMetrics,
    sources: p.sources,
  })), null, 2)
}

export function buildFactCheckPrompt(task, cycle) {
  return [
    '## 客户原始需求',
    task.requirement,
    '',
    '## 老板补充要求',
    notesBlock(task),
    '',
    '## 本次讨论方向 / 思考角度',
    directionsBlock(task),
    '',
    '## 任务内材料：讨论记录（含消息 ID）',
    formatTranscript(task, task.currentRound || 0, 26000),
    '',
    '## 任务内材料：冻结的候选方案（含方案 ID）',
    reviewProposalJson(cycle),
    '',
    '## 核查边界',
    `本次只能做「${REVIEW_SCOPE_LABEL}」。禁止声称核实了外部、现实世界或联网数据；材料不足时标注 unverified。`,
    'sourceRefs 必须引用上方真实存在的消息 ID（m*）或候选方案 ID（p*）。',
    '',
    '## 任务：事实核查',
    '请逐项检查上述材料中的关键主张：',
    '1. 区分 fact（事实）/ assumption（假设）/ opinion（主观判断）/ contradiction（相互矛盾）/ outdated（过时）；',
    '2. 对每项给出 verdict（supported / unverified / contradicted / assumption / outdated）、confidence（0-1）与 note；',
    '3. 列出 keyAssumptions（关键假设）、risk（high/medium/low）、confidence（0-1）、evidenceGrade（A/B/C/D）与 verification（任务内可做的验证方式）；',
    '4. summary 说明整体证据质量与最需要补证的地方。',
    '',
    '请只输出如下 JSON 对象：',
    '{',
    '  "scope": "仅任务内核查",',
    '  "claims": [',
    '    {"id": "c1", "claim": "被核查的主张", "type": "assumption", "verdict": "unverified", "confidence": 0.5, "sourceRefs": ["m1"], "note": "为什么"}',
    '  ],',
    '  "keyAssumptions": [',
    '    {"assumption": "关键假设", "verdict": "unverified", "risk": "high", "confidence": 0.4, "evidenceGrade": "C", "sourceRefs": ["m1"], "verification": "任务内如何验证"}',
    '  ],',
    '  "summary": "整体证据质量摘要"',
    '}',
  ].join('\n')
}

export function buildDevilAdvocatePrompt(task, cycle) {
  return [
    '## 客户原始需求',
    task.requirement,
    '',
    '## 老板补充要求',
    notesBlock(task),
    '',
    '## 本次讨论方向 / 思考角度',
    directionsBlock(task),
    '',
    '## 任务内材料：讨论记录（含消息 ID）',
    formatTranscript(task, task.currentRound || 0, 26000),
    '',
    '## 任务内材料：需要攻击的候选方案（含方案 ID）',
    reviewProposalJson(cycle),
    '',
    '## 审查边界',
    '只能依据任务内材料审查，不得声称已核验外部数据；不要为了反对而反对，批评要说明具体失败机制、触发条件与最坏后果。',
    '',
    '## 任务：反方审查',
    '请对每个候选方案分别寻找失败可能性：',
    '1. 构造 worstCase（最坏情况）、failureModes（失败模式）、challengedAssumptions（被挑战的假设）、competitiveBlindSpots（被忽略的竞争因素）；',
    '2. 给出 severity（high/medium/low）；',
    '3. 给出 strongestObjection（最强反对意见）与 alternativeProposal（更有竞争力的替代方案）；',
    '4. 必须覆盖上方全部方案 ID。',
    '',
    '请只输出如下 JSON 对象：',
    '{',
    '  "targets": [',
    '    {"proposalId": "p1", "worstCase": "最坏情况", "failureModes": ["失败模式"], "challengedAssumptions": ["被挑战的假设"], "competitiveBlindSpots": ["竞争盲区"], "severity": "high"}',
    '  ],',
    '  "strongestObjection": "最强反对意见",',
    '  "alternativeProposal": "更有竞争力的替代方案（必填，非空）",',
    '  "summary": "审查摘要"',
    '}',
  ].join('\n')
}

function reviewReportBlock(cycle) {
  const reviews = cycle?.reviews || {}
  const fact = reviews.factChecker
  const devil = reviews.devilAdvocate
  const lines = []
  lines.push('### 事实核查员（仅任务内核查）')
  if (fact) {
    lines.push(`- 范围：${fact.scopeLabel || REVIEW_SCOPE_LABEL}；不代表外部事实核验。`)
    if (fact.summary) lines.push(`- 摘要：${clampText(fact.summary, 800)}`)
    for (const item of (fact.keyAssumptions || []).slice(0, 8)) {
      lines.push(`- 关键假设（风险 ${item.risk} / ${item.verdict} / 置信度 ${item.confidence ?? '未标注'} / 证据等级 ${item.evidenceGrade ?? '未标注'}）：${clampText(item.assumption, 300)}${item.sourceRefs?.length ? `（来源 ${item.sourceRefs.join(', ')}）` : ''}`)
    }
    for (const item of (fact.claims || []).slice(0, 12)) {
      lines.push(`- 核查 ${item.id}（${item.type} / ${item.verdict} / 置信度 ${item.confidence ?? '未标注'}）：${clampText(item.claim, 300)}（来源 ${(item.sourceRefs || []).join(', ')}）${item.note ? `：${clampText(item.note, 300)}` : ''}`)
    }
  } else {
    lines.push('- 未提供独立事实核查报告。')
  }
  lines.push('')
  lines.push('### 反方顾问')
  if (devil) {
    lines.push(`- 最强反对意见：${clampText(devil.strongestObjection, 600)}`)
    for (const target of (devil.targets || []).slice(0, 8)) {
      lines.push(`- ${target.proposalId}（${target.severity}）：最坏情况 ${clampText(target.worstCase, 300)}${(target.failureModes || []).length ? `；失败模式：${clampText((target.failureModes || []).join('；'), 300)}` : ''}`)
    }
    if (devil.alternativeProposal) lines.push(`- 替代方案：${clampText(devil.alternativeProposal, 600)}`)
  } else {
    lines.push('- 未提供独立反方审查报告。')
  }
  return lines.join('\n')
}

function proposalBlock(proposal) {
  return [
    `### 方案 ID：${proposal.id} · ${proposal.title}`,
    `摘要：${proposal.summary}`,
    `核心思路：${proposal.coreIdea}`,
    `优势：${(proposal.benefits || []).join('；') || '未填写'}`,
    `劣势：${(proposal.weaknesses || []).join('；') || '未填写'}`,
    `执行步骤：${(proposal.steps || []).map((s, i) => `${i + 1}. ${s.phase ? `[${s.phase}] ` : ''}${s.detail}`).join(' | ') || '未填写'}`,
    `技术方案：${proposal.technical}`,
    `资源投入：${proposal.resources}`,
    `成本：${proposal.cost}`,
    `收益预期：${proposal.revenue}`,
    `风险：${(proposal.risks || []).join('；') || '未填写'}`,
    `适用条件：${proposal.conditions}`,
    `成功标准：${(proposal.successMetrics || []).join('；') || '未填写'}`,
  ].join('\n')
}

export function buildVotingPrompt(employee, task, cycle) {
  const dims = DIMENSIONS.map((dim) => `- ${dim.label}（${dim.key}，权重 ${Math.round(dim.weight * 100)}%）：${dim.guide}`).join('\n')
  const proposalJson = JSON.stringify(cycle.proposals.map((p) => ({
    id: p.id, title: p.title, summary: p.summary, coreIdea: p.coreIdea,
    benefits: p.benefits, weaknesses: p.weaknesses, steps: p.steps,
    technical: p.technical, resources: p.resources, cost: p.cost, revenue: p.revenue,
    risks: p.risks, conditions: p.conditions, successMetrics: p.successMetrics,
  })), null, 2)
  return [
    '## 客户原始需求',
    task.requirement,
    '',
    '## 老板补充要求',
    notesBlock(task),
    '',
    '## 冻结的候选方案（不可修改）',
    proposalJson,
    '',
    '## 独立审查报告（投票前必读；事实核查仅限任务内材料）',
    reviewReportBlock(cycle),
    '',
    '## 任务：独立密封投票',
    '现在进入「独立密封投票」阶段。你只能看到最终候选方案，看不到其他员工的评分、选择或理由；请独立判断，不要猜测或迎合他人。',
    '请对你看到的每个候选方案，在以下六个维度分别打 1–10 分（可以是小数，10 表示最有利）：',
    dims,
    '',
    '规则：',
    '- 必须为每个候选方案的每个维度打分；preferredProposalId 必须是你最终最支持的方案 ID。',
    '- rationale 必须说明你的投票理由；如反对某个方案或保留少数派意见，请写在 opposition。',
    '- 如果你认为所有方案都无法判断，可以弃权：abstain=true，并用 abstainReason 说明理由；不得用弃权规避专业判断。',
    '',
    '请只输出如下 JSON 对象：',
    '{',
    '  "abstain": false,',
    '  "abstainReason": "",',
    '  "preferredProposalId": "p1",',
    '  "rationale": "你的投票理由",',
    '  "opposition": "你的反对意见或保留意见（可留空）",',
    '  "scores": {',
    '    "p1": {"marketValue": 8, "techFeasibility": 7, "commercialReturn": 8, "implementationCost": 7, "riskControl": 7, "longTerm": 8}',
    '  }',
    '}',
    'scores 的键必须覆盖全部候选方案 ID（见上方 "id"）：' + cycle.proposals.map((p) => p.id).join('、'),
  ].join('\n')
}

export function buildPlanPrompt(task, cycle, proposal) {
  const ranking = cycle.voteResult?.ranking || []
  const rankRow = ranking.find((row) => row.proposalId === proposal.id)
  const ballots = Object.values(cycle.ballots || {}).filter((b) => !b.abstain)
  const opinions = ballots.map((ballot) => {
    const emp = (task.team || []).find((e) => e.id === ballot.employeeId)
    const label = emp ? employeeLabel(emp) : ballot.employeeId
    const scores = ballot.scores?.[proposal.id]
    const scoreText = scores ? `（该方案评分：${DIMENSIONS.map((d) => `${d.label} ${scores[d.key]}`).join('，')}）` : ''
    return `- ${label}${scoreText}：${clampText(ballot.rationale || '', 300)}${ballot.opposition ? `；保留意见：${clampText(ballot.opposition, 200)}` : ''}`
  }).join('\n')
  return [
    '## 客户原始需求',
    task.requirement,
    '',
    '## 老板补充要求',
    notesBlock(task),
    '',
    '## 需要编制执行计划的候选方案',
    proposalBlock(proposal),
    '',
    `## 投票结果上下文（仅供参考，计划必须中立服务于该方案）`,
    rankRow ? `该方案当前排名第 ${rankRow.rank}，加权总分 ${rankRow.total}（满分 10）。` : '暂无该方案排名。',
    ballots.length ? `员工投票意见：\n${opinions}` : '暂无投票意见。',
    '',
    '## 任务：编写可执行的详细计划',
    '请为该候选方案编写可执行的执行计划，要求：',
    '- 阶段划分清晰，每个阶段有可交付物和任务清单；',
    '- 软件类需求必须拆出功能模块、子功能、技术设计、开发任务、测试任务与验收标准；',
    '- 每个开发任务注明所属模块/功能，便于 Decision Map 与执行任务追溯；',
    '- 明确团队角色与职责、预算/资源假设、里程碑与验收标准；',
    '- 对主要风险给出可执行的缓解措施；',
    '- 给出可衡量的 KPI 与成功标准；信息不足时明确写出假设，不要编造精确数字。',
    '',
    '请只输出如下 JSON 对象：',
    '{',
    '  "goal": "计划目标",',
    '  "approach": "总体实施路径",',
    '  "modules": [{"name": "功能模块", "description": "模块说明", "features": [{"name": "功能", "description": "功能说明", "subfeatures": ["子功能"], "technicalDesign": "技术设计", "developmentTasks": ["开发任务"], "testTasks": ["测试任务"], "acceptanceCriteria": ["验收标准"], "deliverables": ["交付物"]}]}],',
    '  "phases": [{"name": "阶段名称", "duration": "预计周期", "acceptance": "阶段验收", "tasks": [{"title": "具体任务", "description": "任务说明", "module": "所属模块", "feature": "所属功能", "subfeatures": ["子功能"], "technicalDesign": "技术设计", "testTasks": ["测试任务"], "acceptance": "任务验收", "deliverables": ["交付物"]}], "deliverables": ["可交付物"]}],',
    '  "team": [{"role": "角色", "responsibility": "职责"}],',
    '  "budget": "预算与资源假设",',
    '  "milestones": [{"name": "里程碑", "criteria": "验收标准"}],',
    '  "risks": [{"risk": "风险", "mitigation": "缓解措施"}],',
    '  "kpis": ["关键指标"],',
    '  "dependencies": ["前置依赖"],',
    '  "successCriteria": ["最终成功标准"]',
    '}',
  ].join('\n')
}

export function stateLabel(status) {
  return STATUS_LABELS[status] || status
}

export function replyLabel(type) {
  return REPLY_TYPE_LABELS[type] || type
}
