const ROLE_TEMPLATES = {
  产品: {
    stance: '先聚焦核心场景，用最小 MVP 验证需求',
    analysis:
      '需求背后要先确认真实用户问题与核心假设。建议先定义最小可验证范围：明确目标用户、首版必须解决的问题，以及 4–6 周内可验证的关键指标，避免一次性堆叠功能。',
    points: ['明确目标用户与使用场景', '区分客户说的方案与真实需求', '首版只保留可验证的核心闭环'],
    opening: '我的初步立场是先做最小 MVP 验证核心假设，再根据真实反馈决定扩展方向。',
  },
  技术: {
    stance: '技术可行，但必须优先控制成本与交付风险',
    analysis:
      '从技术实现看方案整体可行，但需要提前识别关键不确定性：第三方接口稳定性、调用成本、交付周期与技术债。建议采用成熟技术栈并分阶段交付，对高风险能力先做小型验证。',
    points: ['明确关键依赖与失败降级路径', '对 AI / 第三方调用成本设置预算与封顶', '首版采用成熟技术栈并保留可回退方案'],
    opening: '我同意先做小范围验证，但技术方案需要写明成本边界与分阶段交付计划。',
  },
  财务: {
    stance: '免费与付费边界需要从第一天设计清楚',
    analysis:
      '任何增长路径都需要先算清楚一次性投入、持续成本与收入假设。建议明确免费额度、付费触发点与单位经济模型，并对关键假设做保守 / 基准 / 乐观三种情景测算。',
    points: ['测算一次性投入与月度变动成本', '明确免费额度与付费权益边界', '标注假设并预留成本上限'],
    opening: '方向可以讨论，但商业模型必须先回答：谁付费、付多少、成本如何随规模变化。',
  },
  市场: {
    stance: '先验证用户付费意愿与获客路径',
    analysis:
      '市场机会需要落到可执行的目标客群与获客路径上。建议先明确核心人群、差异化价值与首个低成本获客渠道，并设计可验证的增长指标（转化率、分享率、获客成本）。',
    points: ['界定目标客群与核心竞争差异', '选择一个可验证的获客渠道', '设定转化率 / 留存等关键增长指标'],
    opening: '我关注的是用户为什么会选择并使用它，建议首版就设计可验证的增长与传播机制。',
  },
  风控: {
    stance: '先识别合规与数据安全红线，再扩大范围',
    analysis:
      '需要先识别不可逆风险与合规红线：用户数据最小化、权限隔离、第三方依赖与失败预案。建议对高风险项设置监测指标与止损条件，避免上线后补合规造成返工。',
    points: ['列出数据、权限与合规底线', '为关键风险设计监测与止损条件', '偏好可回退、可审计的方案'],
    opening: '我建议在首版就明确风险底线与审计要求，不能把关键合规问题留到上线后。',
  },
  运营: {
    stance: '流程可落地性优先，避免一次性铺开',
    analysis:
      '方案能否落地取决于冷启动流程与执行节奏。建议先把首批用户获取、服务流程与反馈闭环设计清楚，并以周为单位设置可检查的运营指标。',
    points: ['明确冷启动首批用户来源', '设计可复用的运营流程', '每周验证一个关键运营假设'],
    opening: '我关注执行节奏与冷启动路径，建议先在一个小范围跑通完整流程再放大。',
  },
}

export function nowTime() {
  const now = new Date()
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

export function clip(text, max = 48) {
  const value = String(text || '').replace(/\s+/g, ' ').trim()
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

export function buildAnalysisFlow(employees, requirement, time = nowTime(), startSeq = 1) {
  const messages = []
  const seatStatus = {}
  const positionMatrix = []
  let seq = startSeq
  const nextId = () => `msg-${String(seq++).padStart(2, '0')}`
  for (const employee of employees) {
    const tpl = ROLE_TEMPLATES[employee.roleCategory] || ROLE_TEMPLATES['产品']
    messages.push({
      id: nextId(),
      employeeId: employee.id,
      stage: 'analysis',
      round: 0,
      type: 'analysis',
      time,
      content: `针对需求「${clip(requirement, 42)}」，${tpl.analysis}`,
      points: tpl.points,
      confidence: 0.78,
    })
    seatStatus[employee.id] = { state: 'done', label: '发言完成', stance: tpl.stance }
    positionMatrix.push({ employeeId: employee.id, initial: tpl.stance, current: tpl.stance, status: 'retained' })
  }
  for (const employee of employees) {
    const tpl = ROLE_TEMPLATES[employee.roleCategory] || ROLE_TEMPLATES['产品']
    messages.push({
      id: nextId(),
      employeeId: employee.id,
      stage: 'opening',
      round: 0,
      type: 'statement',
      time,
      content: `${tpl.opening} 接下来我会与其他员工就关键假设展开交叉讨论。`,
    })
  }
  const conflicts = [
    {
      id: 'conflict-new-scope',
      left: '快速验证需求',
      right: '一次性做完整方案',
      status: 'open',
      statusLabel: '待辩论',
      note: '团队将在第 1 轮交叉讨论中收敛范围',
    },
    {
      id: 'conflict-new-cost',
      left: '成本可控',
      right: '功能完整',
      status: 'open',
      statusLabel: '待辩论',
      note: '待技术与财务进一步量化评估',
    },
  ]
  const logs = [
    { time: `${time}:02`, source: 'orchestrator', tone: 'info', text: `stage=ANALYZING isolated_agents=${employees.length}` },
    ...employees.map((employee, index) => ({
      time: `${time}:0${Math.min(9, index + 3)}`,
      source: `agent.${employee.name.toLowerCase()}`,
      tone: 'ok',
      text: `session=ctx-${employee.id.slice(-4)} independent_analysis -> msg-${String(startSeq + index).padStart(2, '0')} confidence=0.78`,
    })),
    { time, source: 'orchestrator', tone: 'info', text: `stage=DISCUSSING round=1/${3} end_reason=awaiting_debate` },
  ]
  return { messages, seatStatus, positionMatrix, conflicts, logs, time }
}
