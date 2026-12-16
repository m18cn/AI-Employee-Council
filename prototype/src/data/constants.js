export const APP_NAME = 'AI Employee Council'

export const DIMENSIONS = [
  { key: 'market', label: '市场价值', weight: 0.25, guide: '需求真实性与市场吸引力；10 = 需求强、空间大' },
  { key: 'tech', label: '技术可行性', weight: 0.2, guide: '技术成熟度与交付确定性；10 = 路径成熟、可稳定交付' },
  { key: 'commercial', label: '商业收益', weight: 0.2, guide: '收入潜力与盈利逻辑；10 = 收益清晰、可持续' },
  { key: 'cost', label: '实施成本', weight: 0.15, guide: '成本越低、越可控得分越高；10 = 投入低且可控' },
  { key: 'risk', label: '风险可控性', weight: 0.1, guide: '风险可识别、可缓解；10 = 风险低且有预案' },
  { key: 'longTerm', label: '长期发展空间', weight: 0.1, guide: '可扩展性与长期壁垒；10 = 空间大、壁垒清晰' },
]

export const SKILLS = [
  { id: 'product-analysis', label: '产品分析', description: '用户画像、MVP 范围与需求优先级' },
  { id: 'market-research', label: '市场调研', description: '市场规模、竞品与目标客群分析' },
  { id: 'technical-evaluation', label: '架构评估', description: '技术选型、架构与交付风险评估' },
  { id: 'financial-analysis', label: '成本核算', description: '成本结构、收入模型与单位经济测算' },
  { id: 'risk-assessment', label: '风险评估', description: '业务、技术与执行风险识别与预案' },
  { id: 'compliance', label: '合规审查', description: '数据隐私、权限审计与合规红线' },
  { id: 'user-research', label: '用户研究', description: '访谈设计、行为洞察与需求验证' },
  { id: 'growth-strategy', label: '增长策略', description: '获客渠道、留存与病毒传播机制' },
  { id: 'operations', label: '运营体系', description: '流程设计、冷启动与持续运营' },
  { id: 'pricing', label: '定价策略', description: '免费与付费边界、套餐与用量定价' },
]

export const SKILL_LABEL = Object.fromEntries(SKILLS.map((skill) => [skill.id, skill.label]))

export const ROLE_CATEGORIES = ['产品', '技术', '财务', '市场', '风控', '运营']

export const ROLE_THEME = {
  产品: { accent: '#2563EB', soft: '#EFF6FF', border: '#BFDBFE' },
  技术: { accent: '#7C3AED', soft: '#F5F3FF', border: '#DDD6FE' },
  财务: { accent: '#059669', soft: '#ECFDF5', border: '#A7F3D0' },
  市场: { accent: '#E11D48', soft: '#FFF1F2', border: '#FECDD3' },
  风控: { accent: '#D97706', soft: '#FFFBEB', border: '#FDE68A' },
  运营: { accent: '#0284C7', soft: '#F0F9FF', border: '#BAE6FD' },
}

export const MODEL_OPTIONS = ['继承默认模型', 'deepseek-reasoner', 'deepseek-v4-pro', 'deepseek-chat']

export const ACTIVE_STATUSES = ['CREATED', 'TEAM_BUILDING', 'ANALYZING', 'DISCUSSING', 'PROPOSING', 'VOTING', 'PLANNING']

export const DEFAULT_SPEAKING_RULE = '必须提出自己的独立判断，禁止盲从其他员工；反对时必须给出具体理由与证据。'

export const EXAMPLE_REQUIREMENT =
  '我想开发一款面向年轻人的 AI 记账产品，可以自动识别消费记录，分析消费习惯，并通过会员订阅实现盈利。'

export const FLOW_STEPS = [
  { key: 'intake', label: '需求接入' },
  { key: 'analysis', label: '1.独立分析' },
  { key: 'opening', label: '2.观点公开' },
  { key: 'debate', label: '3.交叉辩论' },
  { key: 'converge', label: '4.方案收敛' },
  { key: 'voting', label: '5.独立投票' },
  { key: 'approval', label: '6.老板审批' },
]
