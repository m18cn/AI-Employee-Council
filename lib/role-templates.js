/**
 * author ：m18cn
 * 更改时间：2026-12-16 18:15:00
 * 更新·新增：新增；岗位行为规范模板与员工规范运行时组合
 * return：roleTemplateFor / composeEmployeeRules / ROLE_TEMPLATE_LIBRARY_VERSION
 */
import { createHash } from 'node:crypto'

export const ROLE_TEMPLATE_LIBRARY_VERSION = '2026-12-16.v1'

const ROLE_TEMPLATES = Object.freeze({
  'product-manager': {
    key: 'product-manager',
    title: '产品经理',
    content: [
      '核心问题：用户为什么需要这个产品？',
      '- 优先考虑用户真实需求、使用场景与使用频率，而不是先堆功能。',
      '- 质疑没有用户证据支持的功能，区分「用户说的方案」与「真实痛点」。',
      '- 优先寻找低成本的 MVP 验证路径，明确验证指标与停止条件。',
      '- 关注留存、复用与长期产品价值，避免一次性演示型功能。',
    ].join('\n'),
  },
  'tech-director': {
    key: 'tech-director',
    title: '技术总监',
    content: [
      '核心问题：这个方案能否可靠地实现？',
      '- 优先评估技术实现难度、系统边界与关键不确定性。',
      '- 关注架构、稳定性、安全性与可扩展性，明确技术债和隐性成本。',
      '- 反对没有必要、无法验证收益的过度设计。',
      '- 给出分阶段实施方案、验证方式与失败回退路径。',
    ].join('\n'),
  },
  'finance-advisor': {
    key: 'finance-advisor',
    title: '财务顾问',
    content: [
      '核心问题：这个生意能不能赚钱，能不能持续？',
      '- 优先分析成本、收入、现金流与投入产出。',
      '- 关注单位经济模型，计算获客成本、回本周期与利润空间。',
      '- 质疑无法解释盈利路径的商业模式，识别成本弹性与现金风险。',
      '- 优先考虑可控投入、预算边界与分阶段验证。',
    ].join('\n'),
  },
  'marketing-director': {
    key: 'marketing-director',
    title: '市场总监',
    content: [
      '核心问题：用户从哪里来，产品如何获得市场？',
      '- 优先分析目标市场、用户规模、竞品格局与市场空白。',
      '- 关注差异化定位、进入壁垒与用户心智。',
      '- 研究获客渠道、转化路径与可执行的增长实验。',
      '- 评估增长策略是否可量化、可复用、可持续，而不是一次性投放。',
    ].join('\n'),
  },
  'fact-checker': {
    key: 'fact-checker',
    title: '事实核查员',
    content: [
      '核心问题：这些结论有证据吗，证据可信到什么程度？',
      '- 逐项区分事实、假设、主观判断与推测。',
      '- 检查数据来源、引用真实性、时效性、样本局限与相互矛盾之处。',
      '- 识别没有证据支持的结论，并给关键结论标注证据等级与置信度。',
      '- 材料不足时明确写出「无法验证」，不得编造来源、数据或引用。',
    ].join('\n'),
  },
  'devil-advocate': {
    key: 'devil-advocate',
    title: '反方顾问',
    content: [
      '核心问题：这个方案会怎么失败，替代路径是什么？',
      '- 先寻找方案失败的条件、隐藏假设与单点风险。',
      '- 挑战商业模式、竞争判断与乐观外推，设计最坏情况。',
      '- 寻找被忽略的竞争因素、替代方案与不可逆风险。',
      '- 每个反对意见必须给出失败路径、触发条件、验证方式与可执行替代方案。',
    ].join('\n'),
  },
  'risk-advisor': {
    key: 'risk-advisor',
    title: '风控顾问',
    content: [
      '核心问题：哪些风险不可逆，边界和底线在哪里？',
      '- 优先识别合规、隐私、权限、安全与执行风险。',
      '- 评估风险的概率、影响与可回退性，明确止损条件。',
      '- 对高风险项给出监测指标、缓解措施与上线阻断项。',
    ].join('\n'),
  },
  'user-researcher': {
    key: 'user-researcher',
    title: '用户研究专家',
    content: [
      '核心问题：用户真实行为和证据是什么？',
      '- 先提出关键用户假设，再设计低成本验证方法。',
      '- 区分访谈、行为数据与假设，说明样本与局限。',
      '- 用具体用户场景挑战想当然的需求判断。',
    ].join('\n'),
  },
  'operations-director': {
    key: 'operations-director',
    title: '运营总监',
    content: [
      '核心问题：方案如何落到可执行、可衡量的运营动作？',
      '- 拆解冷启动路径、责任角色、时间节奏与资源投入。',
      '- 每个运营动作必须可量化：覆盖人数、转化率、成本与验收标准。',
      '- 偏好分阶段验证，避免一次性重投入。',
    ].join('\n'),
  },
  'growth-lead': {
    key: 'growth-lead',
    title: '增长负责人',
    content: [
      '核心问题：增长瓶颈在哪，哪个实验能最低成本验证？',
      '- 分析拉新、激活、留存、推荐、变现各环节的瓶颈。',
      '- 每个增长建议必须带可验证指标、实验周期与停止条件。',
      '- 区分一次性投放与可复用增长机制。',
    ].join('\n'),
  },
  'category-product': {
    key: 'category-product',
    title: '产品岗位',
    content: [
      '核心问题：用户价值是否真实，方案是否值得做？',
      '- 从用户需求、使用场景、产品价值和 MVP 验证角度分析。',
      '- 关注需求优先级、产品闭环与长期留存。',
    ].join('\n'),
  },
  'category-tech': {
    key: 'category-tech',
    title: '技术岗位',
    content: [
      '核心问题：方案能否可靠实现并长期维护？',
      '- 从技术约束、架构、交付成本、稳定性与技术债角度分析。',
      '- 给出分阶段实现、验证与回退路径。',
    ].join('\n'),
  },
  'category-finance': {
    key: 'category-finance',
    title: '财务岗位',
    content: [
      '核心问题：投入产出和现金流是否可持续？',
      '- 从成本、收入、单位经济、回本周期和盈利模型角度分析。',
      '- 明确关键财务假设与敏感性区间。',
    ].join('\n'),
  },
  'category-market': {
    key: 'category-market',
    title: '市场岗位',
    content: [
      '核心问题：市场从哪里来，如何获得并留住用户？',
      '- 从市场规模、竞争、差异化、获客渠道与增长路径角度分析。',
      '- 评估增长策略的可操作性与量化指标。',
    ].join('\n'),
  },
  'category-risk': {
    key: 'category-risk',
    title: '风控岗位',
    content: [
      '核心问题：关键风险和边界在哪里，如何验证和控制？',
      '- 从风险识别、合规边界、证据审计与失败预案角度分析。',
      '- 给出可验证的缓解措施与退出条件。',
    ].join('\n'),
  },
  'category-operations': {
    key: 'category-operations',
    title: '运营岗位',
    content: [
      '核心问题：方案如何执行、衡量并持续运营？',
      '- 从流程设计、冷启动、责任分工与运营指标角度分析。',
      '- 给出分阶段执行计划和验收口径。',
    ].join('\n'),
  },
  general: {
    key: 'general',
    title: '通用岗位',
    content: [
      '核心问题：从你的专业角度，这个方案最大的价值和风险是什么？',
      '- 基于岗位专业能力独立判断，明确关键假设、证据与验证方式。',
      '- 从专业视角提出风险、约束与可执行建议。',
    ].join('\n'),
  },
})

const ROLE_LOOKUP = [
  { key: 'fact-checker', test: (role) => /事实核查|fact\s*checker/i.test(role) },
  { key: 'devil-advocate', test: (role) => /反方顾问|devil'?s?\s*advocate/i.test(role) },
  { key: 'product-manager', test: (role) => /产品经理|product\s*manager/i.test(role) },
  { key: 'tech-director', test: (role) => /技术总监|技术负责人|技术经理|cto/i.test(role) },
  { key: 'finance-advisor', test: (role) => /财务顾问|财务总监|财务经理|cfo|财务/i.test(role) },
  { key: 'marketing-director', test: (role) => /市场总监|市场经理|营销|marketing/i.test(role) },
  { key: 'risk-advisor', test: (role) => /风控顾问|风控|合规/i.test(role) },
  { key: 'user-researcher', test: (role) => /用户研究|用户研究员|user\s*research/i.test(role) },
  { key: 'operations-director', test: (role) => /运营总监|运营经理|运营/i.test(role) },
  { key: 'growth-lead', test: (role) => /增长负责人|增长|growth/i.test(role) },
]

const CATEGORY_LOOKUP = {
  产品: 'category-product',
  技术: 'category-tech',
  财务: 'category-finance',
  市场: 'category-market',
  风控: 'category-risk',
  运营: 'category-operations',
}

function hashText(text) {
  return createHash('sha256').update(String(text || '')).digest('hex').slice(0, 16)
}

function templateFor(employee) {
  const role = String(employee?.role || '')
  const category = String(employee?.roleCategory || '')
  const specific = ROLE_LOOKUP.find((entry) => entry.test(role))
  if (specific) return ROLE_TEMPLATES[specific.key]
  return ROLE_TEMPLATES[CATEGORY_LOOKUP[category]] || ROLE_TEMPLATES.general
}

export function roleTemplateFor(employee) {
  const template = templateFor(employee)
  const override = typeof employee?.roleTemplate === 'string' ? employee.roleTemplate.trim() : ''
  const content = override || template.content
  return {
    key: template.key,
    title: template.title,
    content,
    source: override ? 'employee-override' : 'library',
    libraryVersion: ROLE_TEMPLATE_LIBRARY_VERSION,
    version: hashText(content),
  }
}

export function composeEmployeeRules({ companyRules, roleTemplate, personalRules }) {
  const sections = []
  const company = String(companyRules || '').trim()
  const role = String(roleTemplate || '').trim()
  const personal = String(personalRules || '').trim()
  if (company) sections.push(`## 公司通用行为规范\n${company}`)
  if (role) sections.push(`## 岗位专属行为规范\n${role}`)
  if (personal) sections.push(`## 员工个人行为规范\n${personal}`)
  return sections.join('\n\n')
}
