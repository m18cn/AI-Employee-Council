/**
 * author ：m18cn
 * 更改时间：2026-12-16 12:40:00
 * 更新·新增：新建；状态机、评价维度与运行约束常量
 * return：常量导出
 */

export const STATUS = Object.freeze({
  CREATED: 'CREATED',
  TEAM_BUILDING: 'TEAM_BUILDING',
  ANALYZING: 'ANALYZING',
  DISCUSSING: 'DISCUSSING',
  PROPOSING: 'PROPOSING',
  VOTING: 'VOTING',
  PLANNING: 'PLANNING',
  PENDING_APPROVAL: 'PENDING_APPROVAL',
  APPROVED: 'APPROVED',
  IN_EXECUTION: 'IN_EXECUTION',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  PAUSED: 'PAUSED',
  CANCELLED: 'CANCELLED',
})

export const ACTIVE_STATUSES = Object.freeze([
  STATUS.CREATED,
  STATUS.TEAM_BUILDING,
  STATUS.ANALYZING,
  STATUS.DISCUSSING,
  STATUS.PROPOSING,
  STATUS.VOTING,
  STATUS.PLANNING,
])

/** 进入这些阶段后再追加老板要求，需要中止当前阶段并从新讨论轮次重来。 */
export const POST_DISCUSSION_STATUSES = Object.freeze([
  STATUS.PROPOSING,
  STATUS.VOTING,
  STATUS.PLANNING,
])

export const STAGE_FLOW = Object.freeze([
  STATUS.CREATED,
  STATUS.TEAM_BUILDING,
  STATUS.ANALYZING,
  STATUS.DISCUSSING,
  STATUS.PROPOSING,
  STATUS.VOTING,
  STATUS.PLANNING,
  STATUS.PENDING_APPROVAL,
  STATUS.APPROVED,
  STATUS.IN_EXECUTION,
  STATUS.COMPLETED,
])

export const STATUS_LABELS = Object.freeze({
  CREATED: '已创建',
  TEAM_BUILDING: '组建团队',
  ANALYZING: '独立分析中',
  DISCUSSING: '圆桌讨论中',
  PROPOSING: '形成方案中',
  VOTING: '独立投票中',
  PLANNING: '生成执行计划中',
  PENDING_APPROVAL: '等待老板审批',
  APPROVED: '老板已批准',
  IN_EXECUTION: '执行中',
  COMPLETED: '已完成',
  FAILED: '失败',
  PAUSED: '已暂停',
  CANCELLED: '已取消',
})

export const EXECUTION_STATUS = Object.freeze({
  NOT_STARTED: 'NOT_STARTED',
  IN_PROGRESS: 'IN_PROGRESS',
  BLOCKED: 'BLOCKED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
})

export const EXECUTION_STATUS_LABELS = Object.freeze({
  NOT_STARTED: '待开始',
  IN_PROGRESS: '进行中',
  BLOCKED: '阻塞',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
})

export const DIMENSIONS = Object.freeze([
  { key: 'marketValue', label: '市场价值', weight: 0.25, guide: '需求真实性与市场吸引力；10 = 需求强、市场空间大' },
  { key: 'techFeasibility', label: '技术可行性', weight: 0.20, guide: '技术成熟度与交付确定性；10 = 技术路径成熟、可稳定交付' },
  { key: 'commercialReturn', label: '商业收益', weight: 0.20, guide: '收入潜力与盈利逻辑；10 = 收益清晰、可持续' },
  { key: 'implementationCost', label: '实施成本', weight: 0.15, guide: '成本越低、越可控得分越高；10 = 投入很低且可控' },
  { key: 'riskControl', label: '风险可控性', weight: 0.10, guide: '风险可识别、可缓解；10 = 风险低且有预案' },
  { key: 'longTerm', label: '长期发展空间', weight: 0.10, guide: '可扩展性与长期壁垒；10 = 空间大、壁垒清晰' },
])

export const WEIGHTS = Object.freeze(Object.fromEntries(DIMENSIONS.map((d) => [d.key, d.weight])))

export const REPLY_TYPES = Object.freeze(['challenge', 'support', 'question', 'supplement'])

export const REPLY_TYPE_LABELS = Object.freeze({
  challenge: '质疑',
  support: '支持',
  question: '追问',
  supplement: '补充',
})

export const MESSAGE_TYPE_LABELS = Object.freeze({
  analysis: '独立分析',
  statement: '公开观点',
  challenge: '质疑',
  support: '支持',
  question: '追问',
  supplement: '补充',
  revision: '观点修正',
  'boss-note': '老板补充',
  'system-note': '系统记录',
})

export const MIN_TEAM = 2
export const MAX_TEAM = 6
export const MAX_ROUNDS_OPTION = 5
export const DEFAULT_MAX_ROUNDS = 2
export const HARD_MAX_ROUNDS = 8

export const DEFAULT_CONFIG = Object.freeze({
  maxConcurrency: 2,
  runTimeoutMs: 180000,
  maxAttempts: 2,
  hardMaxRounds: HARD_MAX_ROUNDS,
  maxTokens: undefined,
  commandTimeoutMs: 30000,
  modelPricing: {},
  costCurrency: 'USD',
})

// 任务快照/决策记录 schema 版本；结构变更时递增，旧任务原样保留。
export const SNAPSHOT_SCHEMA_VERSION = 1
export const WORKFLOW_VERSION = '2026-12-16.v1.1a'

// 内置独立审查角色：只审查、不占团队席位、不参与投票。
export const REVIEWERS = Object.freeze({
  factChecker: Object.freeze({
    key: 'factChecker', id: 'fact-checker', name: '事实核查员', role: 'Fact Checker',
  }),
  devilAdvocate: Object.freeze({
    key: 'devilAdvocate', id: 'devil-advocate', name: '反方顾问', role: "Devil's Advocate",
  }),
})

export const REVIEW_SCOPE_LABEL = '仅任务内核查'
