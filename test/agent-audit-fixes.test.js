import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildVotingPrompt, buildConsolidationPrompt } from '../lib/prompts.js'
import { validateConsolidated, validateDiscussion } from '../lib/protocol.js'

const team = [
  { id: 'emp-alex', name: 'Alex', role: '产品经理' },
  { id: 'emp-emma', name: 'Emma', role: '技术总监' },
]

test('讨论校验不接受伪造或缺失的引用消息 ID', () => {
  const task = {
    team,
    messages: [{ id: 'm1', senderId: 'emp-emma', messageType: 'analysis', content: 'Emma 的真实分析' }],
  }
  const employee = team[0]
  const base = { position: '立场', statement: '发言', replies: [{ to: 'emp-emma', type: 'challenge', content: '回应', messageId: 'm1' }] }
  const valid = validateDiscussion(base, { task, employee, round: 1, pending: [] })
  assert.equal(valid.replies[0].referencedMessageIds[0], 'm1')
  assert.equal(valid.revisionChanged, null)

  assert.throws(
    () => validateDiscussion({ ...base, replies: [{ to: 'emp-emma', type: 'challenge', content: '回应', messageId: 'm99' }] }, { task, employee, round: 1, pending: [] }),
    /真实消息 ID/,
  )
  assert.throws(
    () => validateDiscussion({ ...base, replies: [{ to: 'emp-emma', type: 'challenge', content: '回应' }] }, { task, employee, round: 1, pending: [] }),
    /真实消息 ID/,
  )
})

test('讨论校验保留模型给出的 revision.changed 语义', () => {
  const task = { team, messages: [{ id: 'm1', senderId: 'emp-emma', messageType: 'analysis', content: 'Emma 的真实分析' }] }
  const employee = team[0]
  const base = {
    position: '新立场', statement: '发言', replies: [{ to: 'emp-emma', type: 'challenge', content: '回应', messageId: 'm1' }],
    revision: { changed: false, before: '旧立场', after: '新立场', reason: '仅补充细节' },
  }
  assert.equal(validateDiscussion(base, { task, employee, round: 1, pending: [] }).revisionChanged, false)
  assert.equal(
    validateDiscussion({ ...base, revision: { changed: true, before: '旧立场', after: '新立场', reason: '被证据说服' } }, { task, employee, round: 1, pending: [] }).revisionChanged,
    true,
  )
})

test('方案整合校验：必须达到最低方案数且每个方案都有真实来源', () => {
  const valid = {
    proposals: [
      { title: '方案一', summary: '摘要一', sources: ['emp-alex'] },
      { title: '方案二', summary: '摘要二', sources: ['emp-emma'] },
    ],
  }
  assert.equal(validateConsolidated(valid, team, 2).length, 2)
  assert.throws(() => validateConsolidated(valid, team, 3), /至少 3 个/)
  assert.throws(
    () => validateConsolidated({
      proposals: [
        { title: '方案一', summary: '摘要一', sources: ['emp-alex'] },
        { title: '方案二', summary: '摘要二', sources: [] },
      ],
    }, team, 2),
    /至少 2 个/,
  )
  const prompt = buildConsolidationPrompt({ minProposals: 3, requirement: '需求', bossNotes: [] }, [
    { employee: team[0], draft: { title: '草案', summary: '摘要' } },
  ])
  assert.ok(prompt.includes('3 到 4 个'))
  assert.ok(prompt.includes('至少输出 3 个方案'))
})

test('投票提示词不包含任何其他员工的选票信息', () => {
  const proposal = { id: 'p1', title: '方案一', summary: '摘要', coreIdea: '核心', benefits: [], weaknesses: [], steps: [], technical: '技术', resources: '资源', cost: '成本', revenue: '收入', risks: [], conditions: '条件', successMetrics: [] }
  const cycle = {
    proposals: [proposal],
    ballots: {
      'emp-emma': { preferredProposalId: 'p1', rationale: 'SECRET-BALLOT-REASON', scores: { p1: { marketValue: 9, techFeasibility: 9, commercialReturn: 9, implementationCost: 9, riskControl: 9, longTerm: 9 } } },
    },
  }
  const prompt = buildVotingPrompt(team[0], { requirement: '需求', bossNotes: [] }, cycle)
  assert.ok(prompt.includes('方案一'))
  assert.ok(!prompt.includes('SECRET-BALLOT-REASON'))
  assert.ok(!prompt.includes('emp-emma'))
})
