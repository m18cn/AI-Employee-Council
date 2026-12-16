import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adaptEmployee, adaptTask, employeeToHost } from '../prototype/src/lib/remote.js'

const team = [
  { id: 'emp-alex', name: 'Alex', role: '产品经理', skills: ['product-analysis'], model: null, enabled: true },
  { id: 'emp-emma', name: 'Emma', role: '技术总监', skills: ['technical-evaluation'], model: { provider: 'deepseek-official', model: 'deepseek-flash' }, enabled: true },
]

function baseTask(overrides = {}) {
  return {
    id: 'task-1',
    title: '测试任务',
    requirement: '验证一个产品需求',
    status: 'PENDING_APPROVAL',
    team,
    employeeIds: team.map((employee) => employee.id),
    currentRound: 2,
    maxRounds: 3,
    createdAt: '2026-12-16T02:00:00.000Z',
    updatedAt: '2026-12-16T03:00:00.000Z',
    promptTemplateIds: ['fp'],
    messages: [
      { id: 'm1', messageType: 'analysis', senderId: 'emp-alex', receiverId: 'public', discussionRound: 0, content: '分析结论', structured: { keyPoints: ['要点一'], confidence: 0.8 }, createdAt: '2026-12-16T02:00:01.000Z' },
      { id: 'm2', messageType: 'statement', senderId: 'emp-alex', receiverId: 'public', discussionRound: 2, content: '修正后的立场', createdAt: '2026-12-16T02:10:00.000Z' },
      { id: 'm3', messageType: 'supplement', senderId: 'emp-emma', receiverId: 'emp-alex', referencedMessageIds: ['m2'], discussionRound: 2, content: '补充证据', createdAt: '2026-12-16T02:11:00.000Z' },
      { id: 'm4', messageType: 'boss-note', senderId: 'boss', receiverId: 'public', discussionRound: 2, content: '预算控制在 10 万元以内', createdAt: '2026-12-16T02:12:00.000Z' },
    ],
    positions: {
      'emp-alex': [
        { round: 0, position: '初始立场', change: 'initial', messageId: 'm1' },
        { round: 2, position: '修正后的立场', change: 'modified', before: '初始立场', after: '修正后的立场', reason: '回应技术约束', messageId: 'm2' },
      ],
    },
    cycles: [
      {
        cycle: 1,
        frozenAt: '2026-12-16T02:20:00.000Z',
        votesLocked: true,
        revealedAt: '2026-12-16T02:30:00.000Z',
        proposals: [
          { id: 'p1', title: '方案一', summary: '摘要', coreIdea: '核心思路', benefits: ['优势'], weaknesses: ['劣势'], technical: '技术架构', resources: '资源', cost: '成本', revenue: '收入', conditions: '适用条件', successMetrics: ['成功指标'] },
          { id: 'p2', title: '方案二', summary: '摘要二', coreIdea: '核心思路二', benefits: [], weaknesses: [], technical: '', resources: '', cost: '', revenue: '', conditions: '', successMetrics: [] },
        ],
        ballots: {
          'emp-alex': {
            id: 'ballot-1', employeeId: 'emp-alex', revealed: true, sealed: false, abstain: false, preferredProposalId: 'p1', rationale: '理由', opposition: '',
            scores: {
              p1: { marketValue: 9, techFeasibility: 8, commercialReturn: 7, implementationCost: 6, riskControl: 8, longTerm: 7 },
              p2: { marketValue: 6, techFeasibility: 5, commercialReturn: 6, implementationCost: 8, riskControl: 7, longTerm: 6 },
            },
          },
          'emp-emma': {
            id: 'ballot-2', employeeId: 'emp-emma', revealed: true, sealed: false, abstain: false, preferredProposalId: 'p2', rationale: '理由二', opposition: '保留意见',
            scores: {
              p1: { marketValue: 8, techFeasibility: 7, commercialReturn: 7, implementationCost: 7, riskControl: 8, longTerm: 7 },
              p2: { marketValue: 7, techFeasibility: 8, commercialReturn: 6, implementationCost: 8, riskControl: 7, longTerm: 7 },
            },
          },
        },
        voteResult: { ranking: [{ proposalId: 'p1', rank: 1 }], margin: 0.4 },
        plans: {
          p1: {
            proposalId: 'p1', proposalTitle: '方案一', version: 1,
            content: {
              phases: [{ name: '验证', duration: '2 周', tasks: ['访谈'], deliverables: ['原型'] }],
              team: [{ role: '产品负责人', responsibility: '范围' }],
              milestones: [{ name: '原型验收', criteria: '完成 5 位用户测试' }],
              budget: '10 万元', kpis: ['周活跃'], dependencies: ['模型接口'], successCriteria: ['4 周内上线'],
            },
          },
        },
      },
    ],
    decision: { id: 'decision-1', cycle: 1, proposalId: 'p1', proposalTitle: '方案一', note: '同意', approvedAt: '2026-12-16T02:40:00.000Z' },
    events: [{ at: '2026-12-16T02:00:00.000Z', type: 'status', text: '任务开始' }],
    agentRuns: [],
    activeRuns: {},
    ...overrides,
  }
}

test('员工适配：继承模型、岗位类别推导与 Host 字段回写', () => {
  const adapted = adaptEmployee({
    id: 'emp-alex', name: 'Alex', role: '产品经理', skills: ['product-analysis'], model: null, enabled: true,
    agentsMd: '## 个人规则', roleTemplate: '', roleTemplateEffective: '## 岗位模板', roleTemplateTitle: '产品经理',
  })
  assert.equal(adapted.roleCategory, '产品')
  assert.equal(adapted.model, '继承默认模型')
  assert.equal(adapted.agentsMd, '## 个人规则')
  assert.equal(adapted.roleTemplateEffective, '## 岗位模板')
  assert.equal(adapted.roleTemplateTitle, '产品经理')

  const payload = employeeToHost({ ...adapted, skills: ['product-analysis'], model: 'deepseek-chat' }, 'test-provider')
  assert.equal(payload.model.provider, 'test-provider')
  assert.equal(payload.model.model, 'deepseek-chat')
  assert.equal(payload.roleCategory, '产品')
  assert.equal(payload.agentsMd, '## 个人规则')
  assert.equal(payload.roleTemplate, '')
  assert.equal(payload.id, 'emp-alex')

  const inherited = employeeToHost(adapted, 'test-provider')
  assert.equal(inherited.model, null)
})

test('任务适配：消息类型、观点修正、投票分数与计划映射', () => {
  const adapted = adaptTask(baseTask())
  assert.equal(adapted.status, 'PENDING_APPROVAL')
  assert.deepEqual(adapted.promptTemplateIds, ['fp'])
  assert.equal(adapted.employeeIds.length, 2)
  assert.deepEqual(adapted.voteStatus.submitted.sort(), ['emp-alex', 'emp-emma'])
  assert.equal(adapted.voteStatus.revealed, true)

  const analysis = adapted.messages.find((message) => message.id === 'm1')
  assert.equal(analysis.stage, 'analysis')
  assert.deepEqual(analysis.points, ['要点一'])
  assert.equal(analysis.confidence, 0.8)

  const revision = adapted.messages.find((message) => message.id === 'm2')
  assert.equal(revision.type, 'revision')
  assert.equal(revision.before, '初始立场')
  assert.equal(revision.after, '修正后的立场')
  assert.equal(revision.reason, '回应技术约束')

  const supplement = adapted.messages.find((message) => message.id === 'm3')
  assert.equal(supplement.type, 'supplement')
  assert.equal(supplement.targetEmployeeId, 'emp-alex')
  assert.equal(supplement.refId, 'm2')
  assert.equal(adapted.messages.find((message) => message.id === 'm4').type, 'boss')

  assert.equal(adapted.proposals[0].id, 'c1-p1')
  assert.equal(adapted.proposals[0].sourceId, 'p1')
  assert.equal(adapted.proposals[0].rawScores['emp-alex'].market, 9)
  assert.equal(adapted.proposals[0].rawScores['emp-emma'].tech, 7)
  assert.equal(adapted.proposals[0].roadmap[0].title, '验证')
  assert.deepEqual(adapted.proposals[0].roadmap[0].deliverables, ['原型'])
  assert.deepEqual(adapted.proposals[0].budget.successMetrics, ['成功指标'])
  assert.equal(adapted.approval.proposalId, 'c1-p1')
  assert.equal(adapted.approval.status, 'approved')
  assert.equal(adapted.positionMatrix[0].status, 'revised')
  assert.equal(adapted.seatStatus['emp-alex'].state, 'revised')
})

test('任务适配：密封投票不暴露评分与理由', () => {
  const sealedCycle = {
    cycle: 2,
    proposals: [{ id: 'p1', title: '方案一', summary: '摘要', coreIdea: '思路' }],
    ballots: {
      'emp-alex': { id: 'b1', employeeId: 'emp-alex', sealed: true, revealed: false, submitted: true },
    },
    voteResult: null,
  }
  const adapted = adaptTask(baseTask({ status: 'VOTING', cycles: [sealedCycle], decision: null }))
  assert.equal(adapted.voteStatus.revealed, false)
  assert.deepEqual(adapted.voteStatus.submitted, ['emp-alex'])
  assert.deepEqual(adapted.proposals[0].rawScores, {})
  assert.equal(adapted.ballots[0].rationale, '')
  assert.equal(adapted.ballots[0].sealed, true)
  assert.equal(adapted.proposals[0].id, 'c2-p1')
})

test('任务适配：最终结果字段用于老板区域只读回显', () => {
  const adapted = adaptTask(baseTask({
    decisionRecord: {
      finalOutcome: {
        status: 'completed',
        actualResults: '实际结果',
        lessons: '经验教训',
        bossEvaluation: '老板评价',
        evaluatedAt: '2026-12-16T10:00:00.000Z',
      },
    },
  }))
  assert.equal(adapted.finalOutcome.status, 'completed')
  assert.equal(adapted.finalOutcome.actualResults, '实际结果')
  assert.equal(adapted.finalOutcome.lessons, '经验教训')
  assert.equal(adapted.finalOutcome.bossEvaluation, '老板评价')
  assert.equal(adapted.finalOutcome.evaluatedAt, '2026-12-16T10:00:00.000Z')
})

test('任务适配：执行摘要用于工作台与执行入口展示', () => {
  const adapted = adaptTask(baseTask({
    status: 'IN_EXECUTION',
    execution: {
      status: 'IN_PROGRESS',
      progress: 50,
      proposalTitle: '方案一',
      updatedAt: '2026-12-16T06:00:00.000Z',
      stages: [{
        name: '第一阶段',
        owner: '产品经理',
        status: 'IN_PROGRESS',
        tasks: [{ status: 'COMPLETED' }, { status: 'BLOCKED' }],
      }],
    },
  }))
  assert.equal(adapted.execution.status, 'IN_PROGRESS')
  assert.equal(adapted.execution.progress, 50)
  assert.equal(adapted.execution.taskCount, 2)
  assert.equal(adapted.execution.completedTaskCount, 1)
  assert.equal(adapted.execution.blockedTaskCount, 1)
  assert.equal(adapted.execution.currentStageName, '第一阶段')
  assert.equal(adapted.execution.owner, '产品经理')
  assert.equal(adapted.execution.proposalTitle, '方案一')
})

test('任务适配：归档任务保留原状态并带回归档信息', () => {
  const adapted = adaptTask(baseTask({
    status: 'CANCELLED',
    archivedAt: '2026-12-16T08:00:00.000Z',
    archivedBy: '老板',
  }))
  assert.equal(adapted.archived, true)
  assert.equal(adapted.archivedAt, '2026-12-16T08:00:00.000Z')
  assert.equal(adapted.archivedBy, '老板')
  assert.equal(adapted.status, 'CANCELLED')
})
