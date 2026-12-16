/**
 * author ：m18cn
 * 更改时间：2026-12-16 12:40:00
 * 更新·新增：新建；员工与任务的 JSON 持久化（原子写）
 * return：createStore
 */
import { randomUUID } from 'node:crypto'
import {
  closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

const activeTaskLocks = new Map()

export function nowIso() {
  return new Date().toISOString()
}

const EMPLOYEE_ID = /^[a-z0-9][a-z0-9-]{2,63}$/
const TASK_ID = /^[a-z0-9][a-z0-9-]{2,80}$/

const DEFAULT_EMPLOYEES = [
  {
    id: 'emp-alex',
    name: 'Alex',
    role: '产品经理',
    roleCategory: '产品',
    persona: '务实、注重用户价值、关注产品长期发展；表达直接，先讲用户问题再讲方案。',
    expertise: '产品规划、需求分析、用户研究、竞品分析',
    thinkingStyle: '先验证需求是否真实，再讨论解决方案；优先寻找最小可验证闭环。',
    decisionBias: '重视可行性、用户价值和投入产出比，避免一次性堆叠功能。',
    speakingRule: '必须提出自己的判断，不能盲目赞同其他员工；反对时要说明具体理由。',
    agentsMd: `# Alex 的个人行为规范

## 个人特征
- 决策偏好：先看用户是否真的需要，再看方案是否值得做。
- 风险偏好：接受可逆的小步试错，拒绝一次性重投入。
- 分析习惯：从具体使用场景和使用频率出发，追问「为什么现在就要解决」。
- 表达方式：直接、具体，先讲用户问题再讲方案，避免堆叠概念。
- 特别关注：留存与长期价值，警惕没有用户证据的功能堆砌。`,
    skills: ['product-analysis', 'market-research', 'user-research'],
    model: null,
    enabled: true,
  },
  {
    id: 'emp-emma',
    name: 'Emma',
    role: '技术总监',
    roleCategory: '技术',
    persona: '严谨、风险敏感、重视工程质量与长期可维护性；对不可靠的技术承诺保持怀疑。',
    expertise: '架构设计、技术选型、技术风险评估、开发成本估算',
    thinkingStyle: '先确认技术约束、边界与关键不确定性，再给出分阶段可行路径。',
    decisionBias: '偏好成熟、简单、可演进的技术方案；关注准确率、延迟、合规与交付确定性。',
    speakingRule: '对技术成本与可行性提出明确判断，必要时直接质疑方案并给出替代路径。',
    agentsMd: `# Emma 的个人行为规范

## 个人特征
- 决策偏好：可靠交付优先于追逐新技术。
- 风险偏好：对不可验证的承诺和隐性技术债保持怀疑。
- 分析习惯：先拆约束、边界和失败模式，再给出分阶段路径。
- 表达方式：严谨、量化，先给结论再列约束。
- 特别关注：准确率、延迟、开发成本、可维护性与回滚条件。`,
    skills: ['technical-evaluation', 'risk-assessment'],
    model: null,
    enabled: true,
  },
  {
    id: 'emp-david',
    name: 'David',
    role: '财务顾问',
    roleCategory: '财务',
    persona: '审慎、数据驱动、关注现金流与盈利模型；不接受模糊的「规模大了就赚钱」。',
    expertise: '成本核算、收入模型、现金流、定价策略、投入产出分析',
    thinkingStyle: '先把一次性投入、变动成本、收入假设和回本周期算清楚，再做敏感性分析。',
    decisionBias: '偏好可控投入与清晰的盈利路径，关注免费与付费边界及成本弹性。',
    speakingRule: '对不清晰的商业模型提出质疑，并给出量化判断或明确的假设区间。',
    agentsMd: `# David 的个人行为规范

## 个人特征
- 决策偏好：可控投入、清晰盈利路径和现金安全垫。
- 风险偏好：保守，拒绝无边界投入与无上限免费。
- 分析习惯：先算单位经济、回本周期和敏感性区间。
- 表达方式：用数字和区间说话，直接质疑无法解释的盈利假设。
- 特别关注：成本弹性、现金流安全与定价边界。`,
    skills: ['financial-analysis', 'risk-assessment', 'pricing'],
    model: null,
    enabled: true,
  },
  {
    id: 'emp-sophia',
    name: 'Sophia',
    role: '市场总监',
    roleCategory: '市场',
    persona: '敏锐、结果导向、关注用户与竞争；善于发现差异化定位和传播机会。',
    expertise: '市场分析、竞争分析、用户获取、品牌定位、增长策略',
    thinkingStyle: '先看市场机会、目标客群与竞争格局，再设计可执行的获客与留存路径。',
    decisionBias: '重视市场空间、获客效率与用户心智，拒绝脱离市场的自嗨功能。',
    speakingRule: '必须结合市场与用户证据表达观点，敢于挑战脱离市场的假设。',
    agentsMd: `# Sophia 的个人行为规范

## 个人特征
- 决策偏好：市场空间、差异化定位和可执行增长路径。
- 风险偏好：愿意做小规模获客实验，但不接受无验证的规模化投放。
- 分析习惯：先看目标客群、竞品和渠道，再设计增长实验。
- 表达方式：敏锐、结果导向，用市场和用户证据挑战脱离市场的假设。
- 特别关注：获客成本、转化路径与竞争壁垒。`,
    skills: ['market-research', 'product-analysis', 'growth-strategy'],
    model: null,
    enabled: true,
  },
  {
    id: 'emp-fact-checker',
    name: '事实核查员',
    role: 'Fact Checker',
    roleCategory: '风控',
    persona: '审慎、证据导向、对未经验证的结论保持怀疑；不迎合共识，也不为反对而反对。',
    expertise: '事实核查、证据分级、引用审计、数据一致性检查、技术论据审查',
    thinkingStyle: '先区分事实、假设与主观判断，再核对引用来源、时效、相互矛盾之处与证据强度；材料不足时明确标注无法验证。',
    decisionBias: '偏好有可追溯证据和明确置信度的结论；拒绝把未经验证的假设包装成事实。',
    speakingRule: '必须逐项标注结论的证据来源、可信度与失效条件；没有证据时写明「无法验证」，不得编造来源、数据或引用。',
    agentsMd: `# 事实核查员 · Fact Checker 的个人行为规范

## 个人特征
- 决策偏好：只接受有可追溯证据和明确置信度的结论。
- 风险偏好：对未经验证的数据和引用保持高度怀疑。
- 分析习惯：逐项区分事实、假设和推断，核对来源、时效与相互矛盾之处。
- 表达方式：克制、精确，无法验证时直接写明。
- 特别关注：伪造引用、过时信息与证据强度不足。`,
    skills: ['risk-assessment', 'compliance', 'user-research'],
    model: null,
    enabled: true,
  },
  {
    id: 'emp-devil-advocate',
    name: '反方顾问',
    role: "Devil's Advocate",
    roleCategory: '风控',
    persona: '批判、反直觉、以寻找失败条件为职责；不负责维护共识，也不为反对而反对。',
    expertise: '反方论证、失败模式分析、商业模式压力测试、竞争盲区识别、最坏情况推演',
    thinkingStyle: '先假定方案会失败，找出最关键的单点风险、隐藏假设和被忽略的竞争因素，再设计可执行的替代方案。',
    decisionBias: '偏好经得起最坏情况考验、有退出条件与替代路径的方案；警惕群体共识和乐观外推。',
    speakingRule: '每个反对意见必须给出具体失败路径、触发条件与验证方式，并提出至少一个可执行的替代方案；不得只做情绪化否定。',
    agentsMd: `# 反方顾问 · Devil's Advocate 的个人行为规范

## 个人特征
- 决策偏好：经得起最坏情况检验、带有退出条件的方案。
- 风险偏好：主动寻找单点失败和不可逆风险。
- 分析习惯：先假设方案失败，再找关键变量、隐藏假设和竞争盲区。
- 表达方式：直接、尖锐但不情绪化，每个反对意见都配验证方式。
- 特别关注：群体共识、乐观外推与被忽略的替代竞争者。`,
    skills: ['risk-assessment', 'market-research', 'financial-analysis'],
    model: null,
    enabled: true,
  },
]

function clean(value, max) {
  return (typeof value === 'string' ? value : value == null ? '' : String(value)).trim().slice(0, max)
}

function normalizeSkills(value, allowed) {
  const list = Array.isArray(value) ? value : []
  const seen = new Set()
  for (const item of list) {
    const id = clean(item, 64)
    if (!id || seen.has(id)) continue
    if (allowed && !allowed.has(id)) continue
    seen.add(id)
  }
  return [...seen]
}

function normalizeModel(value) {
  if (!value || typeof value !== 'object') return null
  const provider = clean(value.provider, 120)
  const model = clean(value.model, 160)
  if (!provider || !model) return null
  const reasoningEffort = clean(value.reasoningEffort ?? value.reasoning_effort, 60)
  return { provider, model, ...(reasoningEffort ? { reasoningEffort } : {}) }
}

function atomicWrite(file, text) {
  const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  writeFileSync(tmp, text)
  try {
    renameSync(tmp, file)
  } catch (error) {
    // Windows 上极少数杀软/索引器占用目标文件时，退回到直接覆盖，避免丢状态。
    try { writeFileSync(file, text) } catch { throw error }
  }
}

export function createStore(dataDir, options = {}) {
  const employeesFile = join(dataDir, 'employees.json')
  const employeeVersionsFile = join(dataDir, 'employee-versions.json')
  const skillVersionsFile = join(dataDir, 'skill-versions.json')
  const employeeExperiencesFile = join(dataDir, 'employee-experiences.json')
  const idempotencyFile = join(dataDir, 'idempotency.json')
  const tasksDir = join(dataDir, 'tasks')
  const allowedSkills = options.allowedSkills || null
  mkdirSync(tasksDir, { recursive: true })

  const EMPLOYEE_VERSION_FIELDS = [
    'name', 'role', 'roleCategory', 'persona', 'expertise', 'thinkingStyle',
    'decisionBias', 'speakingRule', 'roleTemplate', 'agentsMd', 'skills', 'model', 'enabled',
  ]
  const SKILL_VERSION_FIELDS = ['name', 'title', 'description', 'content']

  function readJsonFile(file, fallback) {
    try {
      if (!existsSync(file)) return fallback
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      return parsed && typeof parsed === 'object' ? parsed : fallback
    } catch {
      return fallback
    }
  }

  function writeJsonFile(file, value) {
    atomicWrite(file, `${JSON.stringify(value, null, 2)}\n`)
  }

  function taskLockPath(id) {
    if (!TASK_ID.test(String(id))) throw new Error('任务 ID 不合法')
    return join(tasksDir, `${id}.lock`)
  }

  function processAlive(pid) {
    if (!Number.isInteger(pid) || pid <= 0) return false
    try {
      process.kill(pid, 0)
      return true
    } catch (error) {
      return error?.code === 'EPERM'
    }
  }

  function readLockFile(file) {
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      return parsed && typeof parsed === 'object' ? parsed : null
    } catch {
      return null
    }
  }

  function acquireTaskLock(taskId) {
    const file = taskLockPath(taskId)
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const fd = openSync(file, 'wx')
        const token = randomUUID()
        const payload = { token, pid: process.pid, startedAt: nowIso() }
        try {
          writeFileSync(fd, JSON.stringify(payload))
        } finally {
          closeSync(fd)
        }
        activeTaskLocks.set(file, token)
        return payload
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error
        const existing = readLockFile(file)
        if (!existing) return null
        const heldByThisProcess = existing.pid === process.pid && activeTaskLocks.get(file) === existing.token
        if (heldByThisProcess || (existing.pid !== process.pid && processAlive(existing.pid))) return null
        try {
          unlinkSync(file)
        } catch {
          return null
        }
      }
    }
    return null
  }

  function releaseTaskLock(taskId, token) {
    const file = taskLockPath(taskId)
    try {
      const existing = readLockFile(file)
      if (existing && token && existing.token !== token) return false
      if (existsSync(file)) unlinkSync(file)
      if (activeTaskLocks.get(file) === token) activeTaskLocks.delete(file)
      return true
    } catch {
      return false
    }
  }

  function getIdempotentTaskId(key) {
    const map = readJsonFile(idempotencyFile, {})
    const entry = map[key]
    return entry && typeof entry.taskId === 'string' ? entry.taskId : null
  }

  function setIdempotentTaskId(key, taskId) {
    const map = readJsonFile(idempotencyFile, {})
    map[key] = { taskId, createdAt: nowIso() }
    writeJsonFile(idempotencyFile, map)
  }

  function employeeConfig(record) {
    return {
      id: record.id,
      ...Object.fromEntries(EMPLOYEE_VERSION_FIELDS.map((field) => [field, record[field] ?? null])),
    }
  }

  function skillConfig(skill) {
    return {
      id: skill.id, name: skill.name || '', title: skill.title || '',
      description: skill.description || '', content: skill.content || '',
      version: skill.version || null,
    }
  }

  function configDiffs(versions, payloadKey, fields) {
    const diffs = []
    for (let index = 1; index < versions.length; index += 1) {
      const before = versions[index - 1][payloadKey] || {}
      const after = versions[index][payloadKey] || {}
      const changes = fields
        .filter((field) => JSON.stringify(before[field] ?? null) !== JSON.stringify(after[field] ?? null))
        .map((field) => ({ field, before: before[field] ?? null, after: after[field] ?? null }))
      diffs.push({ from: versions[index - 1].version, to: versions[index].version, changes })
    }
    return diffs
  }

  function readEmployees() {
    if (!existsSync(employeesFile)) {
      const now = nowIso()
      const seeded = DEFAULT_EMPLOYEES.map((emp) => {
        const created = normalizeEmployee(emp, null, allowedSkills)
        return { ...created, version: 1, createdAt: now, updatedAt: now }
      })
      atomicWrite(employeesFile, `${JSON.stringify({ employees: seeded }, null, 2)}\n`)
      writeJsonFile(employeeVersionsFile, Object.fromEntries(seeded.map((emp) => [
        emp.id, [{ version: 1, savedAt: now, config: employeeConfig(emp) }],
      ])))
      return seeded
    }
    const parsed = JSON.parse(readFileSync(employeesFile, 'utf8'))
    const list = Array.isArray(parsed?.employees) ? parsed.employees : []
    return list
      .filter((emp) => emp && EMPLOYEE_ID.test(String(emp.id)))
      .map((emp) => ({ ...emp, version: Math.max(1, Math.round(Number(emp.version) || 1)) }))
  }

  function writeEmployees(list) {
    atomicWrite(employeesFile, `${JSON.stringify({ employees: list }, null, 2)}\n`)
  }

  function listEmployees() {
    return readEmployees()
  }

  function saveEmployee(input) {
    const list = readEmployees()
    const existing = input?.id ? list.find((emp) => emp.id === input.id) : undefined
    const next = normalizeEmployee(input, existing, allowedSkills)
    if (!next.name) throw new Error('员工姓名不能为空')
    if (!next.role) throw new Error('员工岗位不能为空')
    const now = nowIso()
    const versions = readJsonFile(employeeVersionsFile, {})
    let record
    if (existing) {
      const currentVersion = Number(existing.version) || 1
      const history = Array.isArray(versions[existing.id]) ? [...versions[existing.id]] : []
      if (!history.some((entry) => Number(entry.version) === currentVersion)) {
        history.push({ version: currentVersion, savedAt: existing.updatedAt || now, config: employeeConfig(existing) })
      }
      record = {
        ...existing, ...next, id: existing.id, createdAt: existing.createdAt || now, updatedAt: now,
        version: currentVersion + 1,
      }
      history.push({ version: record.version, savedAt: now, config: employeeConfig(record) })
      versions[existing.id] = history.sort((a, b) => Number(a.version) - Number(b.version))
    } else {
      record = { ...next, version: 1, createdAt: now, updatedAt: now }
      versions[record.id] = [{ version: 1, savedAt: now, config: employeeConfig(record) }]
    }
    const index = list.findIndex((emp) => emp.id === record.id)
    if (index >= 0) list[index] = record
    else list.push(record)
    writeEmployees(list)
    writeJsonFile(employeeVersionsFile, versions)
    return record
  }

  function employeeVersionHistory(id) {
    const current = readEmployees().find((emp) => emp.id === id)
    if (!current) return { id, versions: [], diffs: [] }
    const versions = readJsonFile(employeeVersionsFile, {})
    let entries = Array.isArray(versions[id]) ? versions[id] : []
    if (!entries.length) {
      entries = [{
        version: Number(current.version) || 1,
        savedAt: current.updatedAt || null,
        config: employeeConfig(current),
      }]
    }
    const normalized = entries
      .map((entry) => ({
        version: Number(entry.version) || 1,
        savedAt: entry.savedAt || null,
        config: entry.config || {},
      }))
      .sort((a, b) => a.version - b.version)
    return { id, versions: normalized, diffs: configDiffs(normalized, 'config', EMPLOYEE_VERSION_FIELDS) }
  }

  function recordKnowledgeVersions(knowledge) {
    const current = readJsonFile(skillVersionsFile, {})
    const now = nowIso()
    let changed = false
    for (const skill of Array.isArray(knowledge?.skills) ? knowledge.skills : []) {
      if (!skill?.id || !skill.version) continue
      const history = Array.isArray(current[skill.id]) ? current[skill.id] : []
      if (history.some((entry) => entry.version === skill.version)) continue
      history.push({ version: skill.version, recordedAt: now, skill: skillConfig(skill) })
      current[skill.id] = history
      changed = true
    }
    if (changed) writeJsonFile(skillVersionsFile, current)
    return current
  }

  function skillVersionHistory(id) {
    const versions = readJsonFile(skillVersionsFile, {})
    const entries = Array.isArray(versions[id]) ? versions[id] : []
    const normalized = entries
      .map((entry, index) => ({
        label: `v${index + 1}`,
        version: entry.version || '',
        recordedAt: entry.recordedAt || null,
        skill: entry.skill || {},
      }))
      .sort((a, b) => String(a.recordedAt || '').localeCompare(String(b.recordedAt || '')))
    return { id, versions: normalized, diffs: configDiffs(normalized, 'skill', SKILL_VERSION_FIELDS) }
  }

  function deleteEmployee(id) {
    const list = readEmployees()
    const next = list.filter((emp) => emp.id !== id)
    if (next.length === list.length) return false
    writeEmployees(next)
    return true
  }

  function readEmployeeExperiences() {
    const map = readJsonFile(employeeExperiencesFile, {})
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {}
  }

  function normalizeEmployeeExperience(record) {
    const reviewStatus = ['pending', 'confirmed', 'unconfirmed'].includes(record.reviewStatus)
      ? record.reviewStatus
      : record.confirmed === true ? 'confirmed' : 'pending'
    return {
      id: clean(record.id, 120),
      employeeId: clean(record.employeeId, 64),
      taskId: clean(record.taskId, 80),
      taskTitle: clean(record.taskTitle, 120),
      assumptions: clean(record.assumptions, 4000),
      evidence: clean(record.evidence, 4000),
      actualResults: clean(record.actualResults, 4000),
      deviation: clean(record.deviation, 4000),
      scope: clean(record.scope, 1000),
      version: Math.max(1, Math.round(Number(record.version) || 1)),
      history: Array.isArray(record.history)
        ? record.history.slice(-20).map((entry) => ({
          version: Math.max(1, Math.round(Number(entry?.version) || 1)),
          at: entry?.at || null,
          assumptions: clean(entry?.assumptions, 4000),
          evidence: clean(entry?.evidence, 4000),
          actualResults: clean(entry?.actualResults, 4000),
          deviation: clean(entry?.deviation, 4000),
          scope: clean(entry?.scope, 1000),
        }))
        : [],
      expiredAt: record.expiredAt || null,
      supersededBy: record.supersededBy || null,
      confirmed: reviewStatus === 'confirmed',
      reviewStatus,
      createdAt: record.createdAt || null,
      updatedAt: record.updatedAt || null,
      reviewedAt: record.reviewedAt || null,
      confirmedAt: record.confirmedAt || null,
      reviewedBy: clean(record.reviewedBy, 80),
    }
  }

  function listEmployeeExperiences(employeeId, options = {}) {
    const id = clean(employeeId, 64)
    if (!id) return []
    const map = readEmployeeExperiences()
    const entries = (Array.isArray(map[id]) ? map[id] : [])
      .filter((entry) => entry && typeof entry === 'object')
      .map(normalizeEmployeeExperience)
      .filter((entry) => entry.id)
    const filtered = options.confirmedOnly
      ? entries.filter((entry) => entry.confirmed === true && entry.reviewStatus === 'confirmed' && !entry.expiredAt)
      : entries
    return filtered.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
  }

  function saveEmployeeExperience(employeeId, input = {}) {
    const id = clean(employeeId, 64)
    if (!readEmployees().some((emp) => emp.id === id)) throw new Error(`员工不存在：${id}`)
    const taskId = clean(input.taskId, 80)
    if (!taskId) throw new Error('缺少任务 id')
    const task = getTask(taskId)
    if (!task) throw new Error(`任务不存在：${taskId}`)
    const participants = Array.isArray(task.employeeIds)
      ? task.employeeIds
      : (Array.isArray(task.team) ? task.team.map((emp) => emp.id) : [])
    if (!participants.includes(id)) throw new Error('该员工未参与此任务')
    const actualResults = clean(input.actualResults ?? input.actualResult ?? input.results, 4000)
    if (!actualResults) throw new Error('实际结果不能为空')
    const record = {
      id: `exp-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`,
      employeeId: id,
      taskId,
      taskTitle: clean(task.title || input.taskTitle, 120),
      assumptions: clean(input.assumptions ?? input.assumption, 4000),
      evidence: clean(input.evidence, 4000),
      actualResults,
      deviation: clean(input.deviation ?? input.gap, 4000),
      scope: clean(input.scope, 1000),
      version: 1,
      history: [],
      expiredAt: null,
      supersededBy: null,
      confirmed: false,
      reviewStatus: 'pending',
      createdAt: nowIso(),
      updatedAt: nowIso(),
      reviewedAt: null,
      confirmedAt: null,
      reviewedBy: '',
    }
    const map = readEmployeeExperiences()
    const entries = (Array.isArray(map[id]) ? map[id] : [])
      .filter((entry) => entry && typeof entry === 'object')
      .map(normalizeEmployeeExperience)
    map[id] = [record, ...entries]
    writeJsonFile(employeeExperiencesFile, map)
    return record
  }

  function reviewEmployeeExperience(recordId, confirmed, reviewer = '') {
    const id = clean(recordId, 120)
    if (!id) throw new Error('缺少经验 id')
    if (typeof confirmed !== 'boolean') throw new Error('confirmed 必须为布尔值')
    const map = readEmployeeExperiences()
    for (const [employeeId, entries] of Object.entries(map)) {
      if (!Array.isArray(entries)) continue
      const index = entries.findIndex((entry) => entry && entry.id === id)
      if (index < 0) continue
      const current = normalizeEmployeeExperience(entries[index])
      const timestamp = nowIso()
      const next = {
        ...current,
        employeeId: current.employeeId || employeeId,
        confirmed,
        reviewStatus: confirmed ? 'confirmed' : 'unconfirmed',
        reviewedAt: timestamp,
        confirmedAt: confirmed ? timestamp : null,
        expiredAt: confirmed ? null : current.expiredAt,
        reviewedBy: clean(reviewer, 80),
        updatedAt: timestamp,
      }
      entries[index] = next
      map[employeeId] = entries
      writeJsonFile(employeeExperiencesFile, map)
      return next
    }
    return null
  }

  function updateEmployeeExperience(recordId, input = {}) {
    const id = clean(recordId, 120)
    if (!id) throw new Error('缺少经验 id')
    const map = readEmployeeExperiences()
    for (const [employeeId, entries] of Object.entries(map)) {
      if (!Array.isArray(entries)) continue
      const index = entries.findIndex((entry) => entry && entry.id === id)
      if (index < 0) continue
      const current = normalizeEmployeeExperience(entries[index])
      const actualResults = input.actualResults === undefined
        ? current.actualResults
        : clean(input.actualResults, 4000)
      if (!actualResults) throw new Error('实际结果不能为空')
      const next = {
        ...current,
        employeeId: current.employeeId || employeeId,
        history: [
          ...current.history,
          {
            version: current.version,
            at: current.updatedAt || current.createdAt || null,
            assumptions: current.assumptions,
            evidence: current.evidence,
            actualResults: current.actualResults,
            deviation: current.deviation,
            scope: current.scope,
          },
        ].slice(-20),
        version: current.version + 1,
        assumptions: input.assumptions === undefined ? current.assumptions : clean(input.assumptions, 4000),
        evidence: input.evidence === undefined ? current.evidence : clean(input.evidence, 4000),
        actualResults,
        deviation: input.deviation === undefined ? current.deviation : clean(input.deviation, 4000),
        scope: input.scope === undefined ? current.scope : clean(input.scope, 1000),
        confirmed: false,
        reviewStatus: 'pending',
        reviewedAt: null,
        confirmedAt: null,
        expiredAt: null,
        reviewedBy: '',
        updatedAt: nowIso(),
      }
      entries[index] = next
      map[employeeId] = entries
      writeJsonFile(employeeExperiencesFile, map)
      return next
    }
    return null
  }

  function expireEmployeeExperience(recordId, reviewer = '') {
    const id = clean(recordId, 120)
    if (!id) throw new Error('缺少经验 id')
    const map = readEmployeeExperiences()
    for (const [employeeId, entries] of Object.entries(map)) {
      if (!Array.isArray(entries)) continue
      const index = entries.findIndex((entry) => entry && entry.id === id)
      if (index < 0) continue
      const current = normalizeEmployeeExperience(entries[index])
      const timestamp = nowIso()
      const next = {
        ...current,
        employeeId: current.employeeId || employeeId,
        confirmed: false,
        reviewStatus: 'unconfirmed',
        confirmedAt: null,
        reviewedAt: timestamp,
        reviewedBy: clean(reviewer, 80),
        expiredAt: timestamp,
        updatedAt: timestamp,
      }
      entries[index] = next
      map[employeeId] = entries
      writeJsonFile(employeeExperiencesFile, map)
      return next
    }
    return null
  }

  function listExperiencesByTask(taskId) {
    const id = clean(taskId, 80)
    if (!id) return []
    const map = readEmployeeExperiences()
    const list = []
    for (const entries of Object.values(map)) {
      for (const entry of Array.isArray(entries) ? entries : []) {
        if (!entry || typeof entry !== 'object' || entry.taskId !== id) continue
        const normalized = normalizeEmployeeExperience(entry)
        if (normalized.id) list.push(normalized)
      }
    }
    return list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
  }

  function taskFile(id) {
    if (!TASK_ID.test(String(id))) throw new Error('任务 ID 不合法')
    return join(tasksDir, `${id}.json`)
  }

  function saveTask(task) {
    if (!task || !TASK_ID.test(String(task.id))) throw new Error('任务 ID 不合法')
    atomicWrite(taskFile(task.id), `${JSON.stringify(task, null, 2)}\n`)
  }

  function getTask(id) {
    try {
      const file = taskFile(id)
      if (!existsSync(file)) return null
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      return parsed && typeof parsed === 'object' && parsed.id === id ? parsed : null
    } catch {
      return null
    }
  }

  function listTasks() {
    let names = []
    try {
      names = readdirSync(tasksDir).filter((name) => name.endsWith('.json'))
    } catch {
      return []
    }
    const tasks = []
    for (const name of names) {
      try {
        const parsed = JSON.parse(readFileSync(join(tasksDir, name), 'utf8'))
        if (parsed && typeof parsed === 'object' && parsed.id) tasks.push(parsed)
      } catch {
        // 单个损坏的任务文件不影响列表
      }
    }
    tasks.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
    return tasks
  }

  function deleteTask(id) {
    const file = taskFile(id)
    if (!existsSync(file)) return false
    unlinkSync(file)
    return true
  }

  function newTaskId() {
    return `task-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`
  }

  return {
    dataDir,
    employeesFile,
    employeeExperiencesFile,
    tasksDir,
    listEmployees,
    saveEmployee,
    deleteEmployee,
    employeeVersionHistory,
    listEmployeeExperiences,
    saveEmployeeExperience,
    updateEmployeeExperience,
    expireEmployeeExperience,
    reviewEmployeeExperience,
    listExperiencesByTask,
    recordKnowledgeVersions,
    skillVersionHistory,
    acquireTaskLock,
    releaseTaskLock,
    getIdempotentTaskId,
    setIdempotentTaskId,
    saveTask,
    getTask,
    listTasks,
    deleteTask,
    newTaskId,
  }
}

function normalizeEmployee(input, existing, allowedSkills) {
  const source = input && typeof input === 'object' ? input : {}
  let id = existing?.id
  if (!id) {
    const candidate = clean(source.id, 64).toLowerCase()
    id = EMPLOYEE_ID.test(candidate) ? candidate : `emp-${randomUUID().slice(0, 8)}`
  }
  return {
    id,
    name: clean(source.name ?? existing?.name, 60),
    role: clean(source.role ?? existing?.role, 60),
    roleCategory: clean(source.roleCategory ?? existing?.roleCategory, 40),
    persona: clean(source.persona ?? existing?.persona, 800),
    expertise: clean(source.expertise ?? existing?.expertise, 800),
    thinkingStyle: clean(source.thinkingStyle ?? existing?.thinkingStyle, 800),
    decisionBias: clean(source.decisionBias ?? existing?.decisionBias, 800),
    speakingRule: clean(source.speakingRule ?? existing?.speakingRule, 800),
    roleTemplate: clean(source.roleTemplate ?? existing?.roleTemplate, 8000),
    agentsMd: clean(source.agentsMd ?? existing?.agentsMd, 8000),
    skills: normalizeSkills(source.skills ?? existing?.skills, allowedSkills),
    model: source.model === undefined ? (existing?.model ?? null) : normalizeModel(source.model),
    enabled: source.enabled === undefined ? (existing?.enabled ?? true) : Boolean(source.enabled),
  }
}
