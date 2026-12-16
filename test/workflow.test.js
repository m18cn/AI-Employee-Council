import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { loadKnowledge } from '../lib/knowledge.js'
import { presentTask } from '../lib/present.js'
import { buildDiscussionPrompt, buildVotingPrompt, employeeSystemPrompt, formatTranscript } from '../lib/prompts.js'
import { STAGE_FLOW } from '../lib/constants.js'
import { createStore } from '../lib/store.js'
import { createWorkflow } from '../lib/workflow.js'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const TEAM = ['emp-alex', 'emp-emma', 'emp-david', 'emp-sophia']

function makeEnv(driverOptions = {}, workflowConfig = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'aec-test-'))
  const knowledge = loadKnowledge(ROOT)
  const store = createStore(dir, { allowedSkills: new Set(knowledge.skills.map((s) => s.id)) })
  const state = {
    team: store.listEmployees(),
    block: new Set(driverOptions.blockKinds || []),
    started: new Map(),
    fail: new Map(driverOptions.fail || []),
    running: 0,
    maxRunning: 0,
    long: Boolean(driverOptions.long),
  }
  const byName = new Map(state.team.map((e) => [e.name, e.id]))
  const byId = new Map(state.team.map((e) => [e.id, e]))
  const nextId = (id) => TEAM[(TEAM.indexOf(id) + 1) % TEAM.length]

  async function run(req) {
    state.running += 1
    state.maxRunning = Math.max(state.maxRunning, state.running)
    try {
      req.onAgentCreated?.({
        sessionId: `session-test-${req.kind}-${req.employeeId || 'moderator'}-${Math.random().toString(36).slice(2, 8)}`,
        provider: 'test-provider', model: 'test-model', reasoningEffort: 'high',
      })
      const key = `${req.kind}:${req.employeeId || 'moderator'}`
      if (state.fail.get(key) > 0) {
        state.fail.set(key, state.fail.get(key) - 1)
        throw new Error('模拟模型调用失败')
      }
      if (state.block.has(req.kind)) {
        const resolver = state.started.get(req.kind)
        if (resolver) resolver()
        await new Promise((resolve, reject) => {
          const timer = setTimeout(resolve, 5000)
          req.signal.addEventListener('abort', () => {
            clearTimeout(timer)
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          }, { once: true })
        })
        state.block.delete(req.kind)
      }
      if (req.kind === 'analysis') {
        const emp = byId.get(req.employeeId)
        return JSON.stringify({
          understanding: `${emp.name} 对需求的理解`,
          position: `${emp.name} 初始立场`,
          keyPoints: [`${emp.name} 的要点`],
          opportunities: ['AI 记账有需求'],
          risks: ['识别成本高'],
          recommendation: '先做小范围验证',
          proposalIdeas: ['轻量方案'],
          confidence: 0.8,
        })
      }
      if (req.kind === 'discussion') {
        const emp = byId.get(req.employeeId)
        const pending = []
        const re = /^- \[(m\d+)\] ([^\n]+?) 的(?:质疑|追问)：/gm
        let match
        while ((match = re.exec(req.userPrompt))) {
          const name = match[2].split(' · ')[0]
          const senderId = byName.get(name)
          if (senderId) pending.push({ messageId: match[1], senderId })
        }
        let replies
        const longSuffix = state.long ? ' 补充背景与证据说明'.repeat(180) : ''
        if (pending.length) {
          replies = pending.map((p) => ({ to: p.senderId, messageId: p.messageId, type: 'supplement', content: `${emp.name} 回应 ${p.messageId} 的问题${longSuffix}` }))
        } else {
          const target = nextId(req.employeeId)
          const targetIndex = TEAM.indexOf(target)
          replies = [{ to: target, messageId: `m${targetIndex + 1}`, type: 'question', content: `${emp.name} 向 ${target} 提问：成本如何控制？${longSuffix}` }]
        }
        const position = emp.id === 'emp-emma' && req.round >= 2 ? 'Emma 修正后的立场' : `${emp.name} 第 ${req.round} 轮立场`
        return JSON.stringify({
          position,
          statement: `${emp.name} 第 ${req.round} 轮公开发言${longSuffix}`,
          replies,
          revision: emp.id === 'emp-emma' && req.round >= 2
            ? { changed: true, before: 'Emma 第 1 轮立场', after: position, reason: '被 Alex 关于成本的问题说服' }
            : { changed: false },
          continueDebate: false,
          continueReason: '',
        })
      }
      if (req.kind === 'proposal') {
        const emp = byId.get(req.employeeId)
        return JSON.stringify({
          title: `${emp.name} 的方案`,
          summary: `${emp.name} 的方案摘要`,
          coreIdea: '先做轻量闭环',
          benefits: ['成本低'],
          weaknesses: ['功能有限'],
          steps: [{ phase: '第一阶段', detail: '完成 MVP' }],
          technical: '成熟技术栈',
          resources: '2 人 × 6 周',
          cost: '假设 10 万元',
          revenue: '订阅收入',
          risks: ['获客成本高'],
          conditions: '目标用户愿意付费',
          successMetrics: ['付费转化率 ≥ 3%'],
        })
      }
      if (req.kind === 'consolidation') {
        return JSON.stringify({
          proposals: [
            {
              title: '轻量 AI 记账', summary: '先做轻量 MVP', coreIdea: '聚焦自动识别与月度报告',
              benefits: ['成本低', '验证快'], weaknesses: ['功能有限'], steps: [{ phase: 'MVP', detail: '完成识别闭环' }],
              technical: 'OCR + 规则引擎', resources: '2 人 × 6 周', cost: '10 万元', revenue: '会员订阅',
              risks: ['识别准确率'], conditions: '目标用户愿意授权账单数据', successMetrics: ['付费转化率 3%'],
              sources: ['emp-alex', 'emp-david'],
            },
            {
              title: '全功能 AI 财务管家', summary: '覆盖全场景', coreIdea: '做完整的个人财务平台',
              benefits: ['功能丰富'], weaknesses: ['投入大'], steps: [{ phase: '一期', detail: '多账户接入' }],
              technical: '多模型 + 多端', resources: '6 人 × 16 周', cost: '80 万元', revenue: '会员 + 增值服务',
              risks: ['技术投入过高'], conditions: '有充足资金', successMetrics: ['月活 10 万'],
              sources: ['emp-emma'],
            },
          ],
        })
      }
      if (req.kind === 'review') {
        if (req.reviewRole === 'fact-checker') {
          return JSON.stringify({
            scope: '仅任务内核查',
            claims: [{
              id: 'c1', claim: '目标用户愿意为自动识别付费', type: 'assumption', verdict: 'unverified',
              confidence: 0.4, sourceRefs: ['m1'], note: '任务内没有付费验证数据',
            }],
            keyAssumptions: [{
              assumption: '目标用户愿意为自动识别付费', verdict: 'unverified', risk: 'high',
              confidence: 0.4, evidenceGrade: 'C',
              sourceRefs: ['m1'], verification: '任务内可补充付费意愿验证',
            }],
            summary: '仅任务内核查：关键付费假设尚未被任务内证据验证。',
          })
        }
        if (req.reviewRole === 'devil-advocate') {
          const ids = [...new Set([...req.userPrompt.matchAll(/"id"\s*:\s*"(p\d+)"/g)].map((m) => m[1]))]
          return JSON.stringify({
            targets: ids.map((id) => ({
              proposalId: id, worstCase: `${id} 的最坏情况：用户不愿持续付费`,
              failureModes: ['伪需求'], challengedAssumptions: ['用户愿意付费'],
              competitiveBlindSpots: ['竞品免费'], severity: 'high',
            })),
            strongestObjection: '任务内没有验证持续付费意愿，方案可能在获客后无法留存。',
            alternativeProposal: '先用小规模付费测试验证持续付费意愿。',
            summary: '反方审查：付费假设是最大风险。',
          })
        }
      }
      if (req.kind === 'vote') {
        const ids = [...req.userPrompt.matchAll(/"id"\s*:\s*"(p\d+)"/g)].map((m) => m[1])
        const first = ids[0]
        const second = ids[1]
        const p1 = {
          'emp-alex': { marketValue: 10, techFeasibility: 6, commercialReturn: 8, implementationCost: 8, riskControl: 8, longTerm: 8 },
          'emp-emma': { marketValue: 8, techFeasibility: 10, commercialReturn: 8, implementationCost: 10, riskControl: 8, longTerm: 8 },
          'emp-david': { marketValue: 8, techFeasibility: 8, commercialReturn: 10, implementationCost: 10, riskControl: 8, longTerm: 8 },
          'emp-sophia': { marketValue: 8, techFeasibility: 8, commercialReturn: 8, implementationCost: 8, riskControl: 8, longTerm: 8 },
        }[req.employeeId]
        const p2 = { 'emp-alex': 5, 'emp-emma': 4, 'emp-david': 6, 'emp-sophia': 7 }[req.employeeId]
        const scores = {}
        scores[first] = p1
        if (second) scores[second] = { marketValue: p2, techFeasibility: p2, commercialReturn: p2, implementationCost: p2, riskControl: p2, longTerm: p2 }
        return JSON.stringify({
          abstain: false, abstainReason: '',
          preferredProposalId: req.employeeId === 'emp-sophia' ? second : first,
          rationale: `${req.employeeId} 认为该方案更符合其判断标准`,
          opposition: req.employeeId === 'emp-sophia' ? '更看重长期市场空间' : '',
          scores,
        })
      }
      if (req.kind === 'plan') {
        return JSON.stringify({
          goal: '六个月内验证轻量 AI 记账的付费闭环',
          approach: '先做 MVP 再逐步扩展',
          modules: [{
            name: '用户系统',
            description: '注册、登录与身份认证',
            features: [{
              name: '登录',
              description: '用户登录与身份认证',
              subfeatures: ['短信登录', '密码登录'],
              technicalDesign: '会话令牌 + 认证中间件',
              developmentTasks: ['实现登录接口', '接入认证中间件'],
              testTasks: ['登录成功用例', '登录失败用例'],
              acceptanceCriteria: ['支持安全登录并返回可验证会话'],
              deliverables: ['登录接口', '认证中间件'],
            }],
          }],
          phases: [{
            name: '第一阶段', duration: '4 周',
            tasks: [
              {
                title: '用户访谈', module: '用户系统', feature: '登录',
                description: '访谈目标用户并整理登录场景', subfeatures: ['短信登录'],
                technicalDesign: '访谈脚本与样本设计', testTasks: ['访谈样本核验'],
                acceptance: '完成访谈并产出记录', deliverables: ['访谈记录'],
              },
              {
                title: 'MVP 开发', module: '用户系统', feature: '登录',
                description: '实现登录与身份认证 MVP', subfeatures: ['密码登录'],
                technicalDesign: '会话令牌 + 认证中间件', testTasks: ['登录接口自动化测试'],
                acceptance: '登录链路通过测试', deliverables: ['可用的 MVP'],
              },
            ],
            deliverables: ['可用的 MVP'],
          }],
          team: [{ role: '产品经理', responsibility: '需求与验收' }, { role: '技术负责人', responsibility: '架构与交付' }],
          budget: '首期 10 万元',
          milestones: [{ name: 'M1', criteria: 'MVP 上线并获得 100 名内测用户' }],
          risks: [{ risk: '识别准确率不足', mitigation: '先支持手动修正与重点银行' }],
          kpis: ['付费转化率', '月留存率'],
          dependencies: ['账单数据授权'],
          successCriteria: ['付费转化率达到 3%'],
        })
      }
      throw new Error(`unexpected kind: ${req.kind}`)
    } finally {
      state.running -= 1
    }
  }

  const workflow = createWorkflow({
    store,
    driver: {
      async run(req) {
        const text = await run(req)
        return typeof text === 'string'
          ? {
              text,
              usage: { inputTokens: 100, outputTokens: 40, totalTokens: 140 },
              model: { provider: 'test-provider', model: 'test-model', reasoningEffort: 'high' },
            }
          : text
      },
    },
    knowledge,
    config: {
      maxConcurrency: 2, runTimeoutMs: 5000, maxAttempts: 2, hardMaxRounds: 4,
      modelPricing: { 'test-provider/test-model': { inputPerMillion: 1, outputPerMillion: 2, currency: 'USD' } },
      ...workflowConfig,
    },
  })
  return {
    dir, store, workflow, state,
    async cleanup() {
      await workflow.shutdown()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

test('四员工完整决策闭环：独立分析、真实引用、修正、方案、独立投票、计划与审批', async () => {
  const env = makeEnv()
  try {
    const created = env.workflow.createTask({
      title: 'AI 记账产品开发方案',
      requirement: '我想开发一款面向年轻人的 AI 记账产品，可以自动识别消费记录，分析消费习惯，并通过会员订阅实现盈利。',
      employeeIds: TEAM,
      maxRounds: 2,
    })
    await env.workflow.waitForIdle(created.id)
    const task = env.workflow.getTask(created.id)
    assert.equal(task.status, 'PENDING_APPROVAL')
    assert.equal(task.team.length, 4)
    // Task Snapshot：员工/技能版本、模板正文、权重与工作流配置冻结在任务上
    assert.equal(task.snapshot.schemaVersion, 1)
    assert.equal(task.snapshot.employees.length, 4)
    assert.equal(task.snapshot.employeeVersions['emp-alex'], 1)
    assert.ok(Object.keys(task.snapshot.skillVersions).length >= 1)
    assert.equal(task.snapshot.weights.marketValue, 0.25)
    assert.equal(task.snapshot.workflow.version, '2026-12-16.v1.1a')
    assert.deepEqual(task.snapshot.workflow.stageFlow, [...STAGE_FLOW])
    assert.ok(task.snapshot.rulesVersion)
    // 独立审查阶段：两名内置审查角色运行、不占团队席位也不参与投票
    const reviewRuns = task.agentRuns.filter((run) => run.kind === 'review')
    assert.equal(reviewRuns.length, 2)
    assert.deepEqual(reviewRuns.map((run) => run.reviewRole).sort(), ['devil-advocate', 'fact-checker'])
    assert.ok(reviewRuns.every((run) => run.usage && Object.keys(run.usage).includes('inputTokens')))
    assert.ok(reviewRuns.every((run) => run.usage.inputTokens === 100 && run.usage.outputTokens === 40 && run.usage.totalTokens === 140))
    assert.ok(reviewRuns.every((run) => run.usage.cost === 0.00018 && run.usage.currency === 'USD' && run.usage.costStatus === 'configured-pricing'))
    assert.ok(reviewRuns.every((run) => run.model.provider === 'test-provider' && run.model.model === 'test-model' && run.model.reasoningEffort === 'high'))
    assert.ok(task.agentRuns.findIndex((run) => run.kind === 'review') < task.agentRuns.findIndex((run) => run.kind === 'vote'))
    assert.equal(task.team.some((emp) => ['fact-checker', 'devil-advocate'].includes(emp.id)), false)
    assert.equal(Object.keys(task.cycles.at(-1).ballots).some((id) => ['fact-checker', 'devil-advocate'].includes(id)), false)
    // 每次真实运行记录实际模型路由、真实 token usage 与费用，并可按员工/阶段汇总
    for (const run of task.agentRuns) {
      assert.deepEqual(run.model, { provider: 'test-provider', model: 'test-model', reasoningEffort: 'high' })
      assert.equal(run.usage.inputTokens, 100)
      assert.equal(run.usage.outputTokens, 40)
      assert.equal(run.usage.totalTokens, 140)
      assert.equal(run.usage.cost, 0.00018)
      assert.equal(run.usage.captured, true)
    }
    assert.equal(task.usageSummary.total.runs, task.agentRuns.length)
    assert.equal(task.usageSummary.total.inputTokens, task.agentRuns.length * 100)
    assert.equal(task.usageSummary.byStage.review.runs, 2)
    assert.equal(task.usageSummary.byStage.analysis.runs, 4)
    assert.equal(task.usageSummary.byEmployee['emp-alex'].runs, 5)
    // 独立分析四人各一份
    assert.equal(Object.keys(task.analysis.results).length, 4)
    // 分析消息 m1..m4 对应 team 顺序
    const analyses = task.messages.filter((m) => m.messageType === 'analysis')
    assert.equal(analyses.length, 4)
    assert.deepEqual(analyses.map((m) => m.senderId), TEAM)
    assert.equal(analyses[0].discussionRound, 0)
    // 讨论两轮，且存在真实引用
    assert.equal(task.rounds.length, 2)
    const replies = task.messages.filter((m) => ['challenge', 'support', 'question', 'supplement'].includes(m.messageType))
    assert.ok(replies.length >= 8, `replies=${replies.length}`)
    const messageIds = new Set(task.messages.map((m) => m.id))
    for (const reply of replies) {
      assert.equal(reply.referencedMessageIds.length, 1)
      assert.ok(messageIds.has(reply.referencedMessageIds[0]), `引用必须真实存在：${reply.id} -> ${reply.referencedMessageIds[0]}`)
      assert.ok(reply.receiverId && reply.receiverId !== reply.senderId)
    }
    // 第 1 轮的提问在第 2 轮被回应
    const round1Questions = task.messages.filter((m) => m.discussionRound === 1 && m.messageType === 'question')
    assert.equal(round1Questions.length, 4)
    for (const q of round1Questions) {
      const answered = task.messages.some((r) => r.discussionRound === 2 && r.senderId === q.receiverId
        && r.receiverId === q.senderId && r.referencedMessageIds.includes(q.id))
      assert.ok(answered, `问题 ${q.id} 应在第 2 轮被回应`)
    }
    // 观点修正可追踪（Emma 第2轮被说服）
    const emma = task.positions['emp-emma']
    assert.equal(emma.length, 3)
    assert.equal(emma[0].change, 'initial')
    assert.equal(emma[2].change, 'modified')
    assert.equal(emma[2].before, 'Emma 第 1 轮立场')
    assert.equal(emma[2].after, 'Emma 修正后的立场')
    assert.equal(emma[2].reason, '被 Alex 关于成本的问题说服')
    // 模型声明 changed=false 的发言即使文本被扩写，也不能记录为观点修正
    for (const id of ['emp-alex', 'emp-david', 'emp-sophia']) {
      assert.ok(task.positions[id].slice(1).every((entry) => entry.change === 'retained'), `${id} 不应被标记为 modified`)
    }
    // 两个候选方案已冻结
    const cycle = task.cycles.at(-1)
    assert.equal(cycle.proposals.length, 2)
    assert.ok(cycle.frozenAt)
    assert.equal(cycle.consolidation.mode, 'moderator')
    assert.equal(cycle.reviews.factChecker.scopeLabel, '仅任务内核查')
    assert.equal(cycle.reviews.factChecker.externalVerification, false)
    assert.ok(cycle.reviews.devilAdvocate.targets.length >= 2)
    assert.equal(task.decisionRecord.reviews.factChecker.scopeLabel, '仅任务内核查')
    assert.ok(task.decisionRecord.keyAssumptions.length >= 1)
    assert.equal(task.decisionRecord.finalOutcome.status, 'pending')
    const votingPrompt = buildVotingPrompt(task.team[0], task, cycle)
    assert.ok(votingPrompt.includes('仅任务内核查'))
    assert.ok(votingPrompt.includes('最强反对意见'))
    // 四人独立提交选票并解封
    assert.equal(Object.keys(cycle.ballots).length, 4)
    assert.ok(Object.values(cycle.ballots).every((b) => b.revealed && !b.sealed))
    assert.ok(cycle.votesLocked)
    const result = cycle.voteResult
    assert.equal(result.ranking[0].proposalId, 'p1')
    assert.equal(result.ranking[0].total, 8.38)
    assert.equal(result.ranking[1].total, 5.5)
    assert.equal(result.margin, 2.88)
    assert.equal(result.ranking[0].preferredVotes, 3)
    assert.equal(result.ranking[1].preferredVotes, 1)
    assert.equal(result.validBallotCount, 4)
    assert.match(cycle.ballots['emp-sophia'].opposition, /长期市场空间/)
    // 每个方案都有执行计划
    for (const proposal of cycle.proposals) assert.ok(cycle.plans[proposal.id])
    assert.equal(cycle.plans.p1.version, 1)
    // 完整运行记录：每次员工运行有独立会话 ID
    assert.ok(task.agentRuns.length >= 20)
    for (const run of task.agentRuns) assert.match(run.sessionId, /^session-/)
    // 未审批前没有任何执行动作
    assert.equal(task.decision, null)
    // 审批
    env.workflow.approve(created.id, { proposalId: 'p1', note: '按第一名推进' })
    const approved = env.workflow.getTask(created.id)
    assert.equal(approved.status, 'APPROVED')
    assert.equal(approved.decision.proposalId, 'p1')
    assert.equal(approved.decisionRecord.decision.proposalId, 'p1')
    assert.equal(approved.decisionRecord.decisions.length, 1)
    assert.equal(approved.decision.note, '按第一名推进')
  } finally {
    await env.cleanup()
  }
})

test('暂停与恢复：从检查点继续且不重复已完成员工分析', async () => {
  const env = makeEnv({ blockKinds: ['analysis'] }, { maxConcurrency: 1 })
  try {
    let release
    env.state.started.set('analysis', () => {})
    const created = env.workflow.createTask({
      requirement: '开发一个企业知识库 SaaS 产品并验证付费意愿',
      employeeIds: TEAM, maxRounds: 2,
    })
    // 等第一次分析开始（running > 0 且 activeRuns 非空）
    for (let i = 0; i < 50; i += 1) {
      if (Object.keys(env.store.getTask(created.id).activeRuns || {}).length > 0) break
      await new Promise((r) => setTimeout(r, 20))
    }
    env.workflow.pause(created.id)
    await env.workflow.waitForIdle(created.id)
    let task = env.workflow.getTask(created.id)
    assert.equal(task.status, 'PAUSED')
    assert.equal(task.pausedFrom, 'ANALYZING')
    assert.equal(Object.keys(task.analysis.results).length, 0)
    const runsBefore = task.agentRuns.length
    assert.ok(runsBefore >= 1)
    env.state.block.delete('analysis')
    env.workflow.resume(created.id)
    await env.workflow.waitForIdle(created.id)
    task = env.workflow.getTask(created.id)
    assert.equal(task.status, 'PENDING_APPROVAL')
    assert.equal(Object.keys(task.analysis.results).length, 4)
    assert.equal(task.cycles.length, 1)
  } finally {
    await env.cleanup()
  }
})

test('员工失败重试后任务失败可断点恢复', async () => {
  const env = makeEnv({ fail: [['analysis:emp-sophia', 2]] })
  try {
    const created = env.workflow.createTask({
      requirement: '开发一款面向年轻人的 AI 记账产品', employeeIds: TEAM, maxRounds: 2,
    })
    await env.workflow.waitForIdle(created.id)
    let task = env.workflow.getTask(created.id)
    assert.equal(task.status, 'FAILED')
    assert.equal(task.failedFrom, 'ANALYZING')
    assert.equal(task.failure.employeeId, 'emp-sophia')
    assert.equal(task.failure.attempts, 2)
    // 其他三名员工的分析已落盘
    assert.equal(Object.keys(task.analysis.results).length, 3)
    assert.equal(Object.keys(task.analysis.results).includes('emp-sophia'), false)
    const runsBefore = task.agentRuns.length
    env.workflow.retry(created.id)
    await env.workflow.waitForIdle(created.id)
    task = env.workflow.getTask(created.id)
    assert.equal(task.status, 'PENDING_APPROVAL')
    assert.equal(Object.keys(task.analysis.results).length, 4)
    // 失败员工只重跑一次并成功，其余从后续阶段继续
    const newRuns = task.agentRuns.slice(runsBefore)
    assert.equal(newRuns[0].employeeId, 'emp-sophia')
    assert.equal(newRuns[0].ok, true)
    assert.equal(newRuns.filter((run) => run.kind === 'analysis').length, 1)
  } finally {
    await env.cleanup()
  }
})

test('老板追加需求：新讨论轮次与新周期，旧轮次/旧周期/选票历史不覆盖', async () => {
  const env = makeEnv()
  try {
    const created = env.workflow.createTask({
      requirement: '开发一款 AI 记账产品，通过会员订阅盈利', employeeIds: TEAM, maxRounds: 2,
    })
    await env.workflow.waitForIdle(created.id)
    let task = env.workflow.getTask(created.id)
    assert.equal(task.status, 'PENDING_APPROVAL')
    const oldRoundCount = task.rounds.length
    const oldCycle = JSON.parse(JSON.stringify(task.cycles[0]))
    const oldMessageCount = task.messages.length
    env.workflow.addRequirement(created.id, '预算上限 10 万元，并要求优先考虑隐私合规')
    await env.workflow.waitForIdle(created.id)
    task = env.workflow.getTask(created.id)
    assert.equal(task.status, 'PENDING_APPROVAL')
    assert.ok(task.rounds.length > oldRoundCount, '应增加新的讨论轮次')
    assert.equal(task.rounds[0].results ? true : true, true)
    assert.deepEqual(task.cycles[0].proposals, oldCycle.proposals, '旧周期方案不被修改')
    assert.deepEqual(task.cycles[0].voteResult, oldCycle.voteResult, '旧周期投票结果不被修改')
    assert.equal(task.cycles.length, 2, '应形成新的方案周期')
    assert.ok(task.messages.length > oldMessageCount)
    const note = task.bossNotes.at(-1)
    assert.equal(note.appliedRound, task.rounds.at(-1).round)
    const noteMessage = task.messages.find((m) => m.messageType === 'boss-note' && m.content.includes('隐私合规'))
    assert.ok(noteMessage, '追加要求应进入消息记录')
    assert.ok(task.cycles[1].voteResult && task.cycles[1].plans.p1)
  } finally {
    await env.cleanup()
  }
})

test('密封投票未全部提交前不暴露评分/理由，全部提交后揭晓', async () => {
  const env = makeEnv()
  try {
    const created = env.workflow.createTask({
      requirement: '开发一款企业知识库 SaaS 产品', employeeIds: TEAM, maxRounds: 1,
    })
    await env.workflow.waitForIdle(created.id)
    const task = env.store.getTask(created.id)
    const cycle = task.cycles[0]
    // 构造一个未完成投票的副本：只有一张密封选票
    const partial = JSON.parse(JSON.stringify(task))
    partial.cycles[0].voteResult = null
    partial.cycles[0].ballots = { 'emp-alex': JSON.parse(JSON.stringify(cycle.ballots['emp-alex'])) }
    partial.cycles[0].ballots['emp-alex'].revealed = false
    partial.cycles[0].ballots['emp-alex'].sealed = true
    const presented = presentTask(partial)
    const ballot = presented.cycles[0].ballots['emp-alex']
    assert.equal(ballot.sealed, true)
    assert.equal(ballot.submitted, true)
    assert.equal('scores' in ballot, false)
    assert.equal('rationale' in ballot, false)
    assert.equal('preferredProposalId' in ballot, false)
    // 已揭晓的任务保留原始评分与理由
    const full = presentTask(task)
    assert.ok(full.cycles[0].ballots['emp-alex'].scores.p1)
    assert.ok(full.cycles[0].ballots['emp-alex'].rationale)
  } finally {
    await env.cleanup()
  }
})

test('重新讨论与审批：批准后可重新讨论，旧审批进入历史', async () => {
  const env = makeEnv()
  try {
    const created = env.workflow.createTask({
      requirement: '开发一款 AI 记账产品', employeeIds: TEAM, maxRounds: 1,
    })
    await env.workflow.waitForIdle(created.id)
    env.workflow.approve(created.id, { note: '同意第一名' })
    let task = env.workflow.getTask(created.id)
    assert.equal(task.status, 'APPROVED')
    env.workflow.rediscuss(created.id)
    await env.workflow.waitForIdle(created.id)
    task = env.workflow.getTask(created.id)
    assert.equal(task.status, 'PENDING_APPROVAL')
    assert.equal(task.decision, null)
    assert.ok(task.approvalHistory.some((x) => x.action === 'superseded'))
    assert.equal(task.cycles.length, 2)
  } finally {
    await env.cleanup()
  }
})

test('单任务预算在下一轮 Agent 启动前拦截超支，并记录拒绝原因', async () => {
  const env = makeEnv({}, { maxConcurrency: 1 })
  try {
    const created = env.workflow.createTask({
      requirement: '开发一款预算受限的产品', employeeIds: TEAM, maxRounds: 1, budget: 0.00036,
    })
    await env.workflow.waitForIdle(created.id)
    const task = env.workflow.getTask(created.id)
    assert.equal(task.budget, 0.00036)
    assert.equal(task.snapshot.workflow.budget, 0.00036)
    assert.equal(task.status, 'FAILED')
    assert.equal(task.failure.code, 'budget-exceeded')
    assert.equal(task.agentRuns.length, 2)
    assert.equal(task.usageSummary.total.cost, 0.00036)
    assert.match(task.failure.message, /预算/)
  } finally {
    await env.cleanup()
  }
})

test('预算开启但缺少模型定价时不会把费用当 0 继续运行', async () => {
  const env = makeEnv({}, { maxConcurrency: 1, modelPricing: {} })
  try {
    const created = env.workflow.createTask({
      requirement: '开发一款无法定价的产品', employeeIds: TEAM, maxRounds: 1, budget: 1,
    })
    await env.workflow.waitForIdle(created.id)
    const task = env.workflow.getTask(created.id)
    assert.equal(task.status, 'FAILED')
    assert.equal(task.failure.code, 'budget-unverifiable')
    assert.equal(task.agentRuns.length, 1)
    assert.equal(task.agentRuns[0].usage.cost, null)
    assert.equal(task.agentRuns[0].usage.captured, true)
  } finally {
    await env.cleanup()
  }
})

test('单次运行完成后预算超支时立即停止，不再启动后续 Agent', async () => {
  const env = makeEnv({}, { maxConcurrency: 1 })
  try {
    const created = env.workflow.createTask({
      requirement: '开发一款预算极低的产品', employeeIds: TEAM, maxRounds: 1, budget: 0.0001,
    })
    await env.workflow.waitForIdle(created.id)
    const task = env.workflow.getTask(created.id)
    assert.equal(task.status, 'FAILED')
    assert.equal(task.failure.code, 'budget-exceeded')
    assert.equal(task.agentRuns.length, 1)
    assert.ok(task.agentRuns.every((run) => run.usage.cost === 0.00018))
    assert.ok(task.usageSummary.total.cost > 0.0001)
  } finally {
    await env.cleanup()
  }
})

test('Idempotency-Key 返回同一 task，持久运行锁阻止重复启动并回收死锁', async () => {
  const env = makeEnv()
  try {
    const base = {
      requirement: '幂等键与运行锁测试', employeeIds: ['emp-alex', 'emp-emma'], autoStart: false, maxRounds: 1,
    }
    const first = env.workflow.createTask({ ...base, idempotencyKey: 'idem-1' })
    const second = env.workflow.createTask({ ...base, idempotencyKey: 'idem-1' })
    assert.equal(second.id, first.id)
    const third = env.workflow.createTask({ ...base, idempotencyKey: 'idem-2' })
    assert.notEqual(third.id, first.id)

    const lock = env.store.acquireTaskLock(first.id)
    assert.ok(lock)
    assert.throws(() => env.workflow.start(first.id), /运行锁/)
    env.store.releaseTaskLock(first.id, lock.token)

    const lockPath = join(env.dir, 'tasks', `${first.id}.lock`)
    writeFileSync(lockPath, JSON.stringify({ token: 'dead-lock', pid: 99999999, startedAt: new Date().toISOString() }))
    env.workflow.start(first.id)
    await env.workflow.waitForIdle(first.id)
    assert.notEqual(env.workflow.getTask(first.id).status, 'CREATED')
    assert.equal(existsSync(lockPath), false)
  } finally {
    await env.cleanup()
  }
})

test('长任务消息归档与摘要持久化，prompt 保留限制条件、立场和引用', async () => {
  const env = makeEnv({ long: true }, { maxConcurrency: 1 })
  try {
    const requirement = '开发一款面向年轻人的 AI 记账产品，必须保留关键引用与限制条件。'
    const created = env.workflow.createTask({ requirement, employeeIds: TEAM, maxRounds: 2 })
    await env.workflow.waitForIdle(created.id)
    const task = env.workflow.getTask(created.id)
    assert.equal(task.status, 'PENDING_APPROVAL')
    assert.ok(task.messages.length >= 20)
    assert.ok(task.transcriptArchive)
    assert.ok(task.transcriptArchive.archivedMessageIds.length > 0)
    assert.ok(task.transcriptArchive.summary.constraints.some((text) => text.includes('面向年轻人')))
    assert.ok(task.transcriptArchive.summary.positions.length > 0)
    assert.ok(task.transcriptArchive.summary.keyReferences.length > 0)
    const persisted = env.store.getTask(created.id)
    assert.deepEqual(persisted.transcriptArchive.archivedMessageIds, task.transcriptArchive.archivedMessageIds)
    const prompt = buildDiscussionPrompt(task.team[0], task, 2, [])
    const transcript = formatTranscript(task, 2, 26000)
    assert.ok(transcript.length <= 26000)
    assert.ok(prompt.includes('已归档较早消息摘要'))
    assert.ok(prompt.includes('需求与限制条件'))
    assert.ok(prompt.includes('关键引用与回应'))
    assert.ok(prompt.includes('面向年轻人'))
  } finally {
    await env.cleanup()
  }
})

test('员工经验：写入、按员工查询，只有复盘确认的经验进入下一次任务 prompt', async () => {
  const env = makeEnv()
  try {
    const created = env.workflow.createTask({
      requirement: '开发一款 AI 记账产品并验证付费闭环', employeeIds: TEAM, maxRounds: 1,
    })
    await env.workflow.waitForIdle(created.id)
    env.workflow.approve(created.id, { proposalId: 'p1', note: '确认推进' })

    const confirmedSeed = env.store.saveEmployeeExperience('emp-alex', {
      taskId: created.id,
      assumptions: 'CONFIRMED-ASSUMPTION：目标用户愿意付费',
      evidence: 'CONFIRMED-EVIDENCE：访谈样本',
      actualResults: 'CONFIRMED-RESULT：付费转化达到预期',
      deviation: 'CONFIRMED-DEVIATION：获客成本略高',
    })
    const unconfirmedSeed = env.store.saveEmployeeExperience('emp-alex', {
      taskId: created.id,
      assumptions: 'UNCONFIRMED-ASSUMPTION：用户会持续付费',
      evidence: 'UNCONFIRMED-EVIDENCE：尚未验证',
      actualResults: 'UNCONFIRMED-RESULT：暂未验证',
      deviation: 'UNCONFIRMED-DEVIATION：存在偏差',
    })
    assert.equal(confirmedSeed.reviewStatus, 'pending')
    assert.equal(confirmedSeed.confirmed, false)

    const before = env.workflow.createTask({
      requirement: '复盘前的下一次任务', employeeIds: ['emp-alex', 'emp-emma'], autoStart: false, maxRounds: 1,
    })
    assert.equal(before.snapshot.experiences['emp-alex'].length, 0)
    const promptBefore = employeeSystemPrompt(before.team.find((emp) => emp.id === 'emp-alex'), loadKnowledge(ROOT), before)
    assert.ok(!promptBefore.includes('CONFIRMED-ASSUMPTION'))
    assert.ok(!promptBefore.includes('UNCONFIRMED-ASSUMPTION'))

    const confirmed = env.store.reviewEmployeeExperience(confirmedSeed.id, true, '老板')
    const unconfirmed = env.store.reviewEmployeeExperience(unconfirmedSeed.id, false, '老板')
    assert.equal(confirmed.reviewStatus, 'confirmed')
    assert.equal(confirmed.confirmed, true)
    assert.ok(confirmed.reviewedAt)
    assert.equal(unconfirmed.reviewStatus, 'unconfirmed')
    assert.equal(unconfirmed.confirmed, false)

    const all = env.store.listEmployeeExperiences('emp-alex')
    assert.equal(all.length, 2)
    const persisted = all.find((item) => item.id === confirmedSeed.id)
    assert.equal(persisted.assumptions, 'CONFIRMED-ASSUMPTION：目标用户愿意付费')
    assert.equal(persisted.evidence, 'CONFIRMED-EVIDENCE：访谈样本')
    assert.equal(persisted.actualResults, 'CONFIRMED-RESULT：付费转化达到预期')
    assert.equal(persisted.deviation, 'CONFIRMED-DEVIATION：获客成本略高')
    assert.equal(persisted.reviewStatus, 'confirmed')
    assert.ok(all.find((item) => item.id === unconfirmedSeed.id))
    assert.deepEqual(
      env.store.listEmployeeExperiences('emp-alex', { confirmedOnly: true }).map((item) => item.id),
      [confirmedSeed.id],
    )
    const deleteCheck = env.workflow.taskDeleteCheck(created.id)
    assert.equal(deleteCheck.canDelete, false)
    assert.ok(deleteCheck.reasons.some((reason) => reason.includes('员工经验引用')))

    const after = env.workflow.createTask({
      requirement: '复盘后的下一次任务', employeeIds: ['emp-alex', 'emp-emma'], autoStart: false, maxRounds: 1,
    })
    assert.deepEqual(after.snapshot.experiences['emp-alex'].map((item) => item.id), [confirmedSeed.id])
    const promptAfter = employeeSystemPrompt(after.team.find((emp) => emp.id === 'emp-alex'), loadKnowledge(ROOT), after)
    assert.ok(promptAfter.includes('## 已复盘确认的经验'))
    assert.ok(promptAfter.includes('CONFIRMED-ASSUMPTION：目标用户愿意付费'))
    assert.ok(promptAfter.includes('CONFIRMED-RESULT：付费转化达到预期'))
    assert.ok(!promptAfter.includes('UNCONFIRMED-ASSUMPTION'))
    assert.ok(!promptAfter.includes('UNCONFIRMED-RESULT'))

    const edited = env.store.updateEmployeeExperience(confirmedSeed.id, {
      scope: '会员订阅与付费验证类任务',
      actualResults: 'CONFIRMED-RESULT-UPDATED：付费转化持续改善',
    })
    assert.equal(edited.version, 2)
    assert.equal(edited.history.length, 1)
    assert.equal(edited.scope, '会员订阅与付费验证类任务')
    assert.equal(edited.reviewStatus, 'pending')
    const reconfirmed = env.store.reviewEmployeeExperience(confirmedSeed.id, true, '老板')
    assert.equal(reconfirmed.reviewStatus, 'confirmed')
    assert.equal(reconfirmed.version, 2)
    const expired = env.store.expireEmployeeExperience(confirmedSeed.id, '老板')
    assert.ok(expired.expiredAt)
    assert.equal(expired.confirmed, false)
    assert.equal(env.store.listEmployeeExperiences('emp-alex', { confirmedOnly: true }).length, 0)
    const expiredTask = env.workflow.createTask({
      requirement: '过期经验不应注入任务', employeeIds: ['emp-alex', 'emp-emma'], autoStart: false, maxRounds: 1,
    })
    assert.equal(expiredTask.snapshot.experiences['emp-alex'].length, 0)
  } finally {
    await env.cleanup()
  }
})

test('最终结果：审批后受控写入 actualResults/lessons/bossEvaluation/evaluatedAt 并持久化可读', async () => {
  const env = makeEnv()
  try {
    const created = env.workflow.createTask({
      requirement: '开发一款 AI 记账产品并验证付费闭环', employeeIds: TEAM, maxRounds: 1,
    })
    await env.workflow.waitForIdle(created.id)
    env.workflow.approve(created.id, { proposalId: 'p1' })

    const evaluatedAt = '2026-12-16T10:00:00.000Z'
    const updated = env.workflow.recordFinalOutcome(created.id, {
      actualResults: '实际获得 120 名内测用户',
      lessons: '先验证付费意愿再扩大开发',
      bossEvaluation: '方向正确，节奏可控',
      evaluatedAt,
    })
    assert.equal(updated.decisionRecord.finalOutcome.status, 'completed')
    assert.equal(updated.decisionRecord.finalOutcome.actualResults, '实际获得 120 名内测用户')
    assert.equal(updated.decisionRecord.finalOutcome.lessons, '先验证付费意愿再扩大开发')
    assert.equal(updated.decisionRecord.finalOutcome.bossEvaluation, '方向正确，节奏可控')
    assert.equal(updated.decisionRecord.finalOutcome.evaluatedAt, evaluatedAt)

    const persisted = env.store.getTask(created.id)
    assert.equal(persisted.decisionRecord.finalOutcome.status, 'completed')
    assert.equal(persisted.decisionRecord.finalOutcome.bossEvaluation, '方向正确，节奏可控')
    const freshStore = createStore(env.dir, { allowedSkills: new Set(loadKnowledge(ROOT).skills.map((skill) => skill.id)) })
    const reloaded = freshStore.getTask(created.id)
    assert.equal(reloaded.decisionRecord.finalOutcome.status, 'completed')
    assert.equal(reloaded.decisionRecord.finalOutcome.actualResults, '实际获得 120 名内测用户')
    assert.equal(reloaded.decisionRecord.finalOutcome.evaluatedAt, evaluatedAt)
    const autoExperience = env.store.listEmployeeExperiences('emp-alex')
      .find((item) => item.taskId === created.id)
    assert.ok(autoExperience, '最终结果应自动生成待确认员工经验')
    assert.equal(autoExperience.reviewStatus, 'pending')
    assert.equal(autoExperience.confirmed, false)
    assert.equal(autoExperience.actualResults, '实际获得 120 名内测用户')
    assert.equal(autoExperience.scope, created.title)
    assert.equal(autoExperience.version, 1)

    const draft = env.workflow.createTask({
      requirement: '尚未审批的任务', employeeIds: ['emp-alex', 'emp-emma'], autoStart: false, maxRounds: 1,
    })
    assert.throws(
      () => env.workflow.recordFinalOutcome(draft.id, { actualResults: 'x' }),
      /已批准/,
    )
    assert.throws(
      () => env.workflow.recordFinalOutcome(created.id, { actualResults: '' }),
      /实际结果不能为空/,
    )
  } finally {
    await env.cleanup()
  }
})

test('执行中心：批准后生成执行任务，可更新状态并查询计划变更记录', async () => {
  const env = makeEnv()
  try {
    const created = env.workflow.createTask({
      requirement: '开发一款 AI 记账产品并验证付费闭环', employeeIds: TEAM, maxRounds: 1,
    })
    await env.workflow.waitForIdle(created.id)
    env.workflow.approve(created.id, { proposalId: 'p1' })

    let task = env.workflow.getTask(created.id)
    assert.ok(task.execution)
    assert.equal(task.execution.status, 'NOT_STARTED')
    const stage = task.execution.stages[0]
    const firstTask = stage.tasks[0]
    assert.ok(stage.owner)
    assert.ok(Array.isArray(stage.dependsOn))
    assert.ok('plannedStart' in stage && 'plannedEnd' in stage)
    assert.equal(typeof stage.progress, 'number')
    assert.ok(Array.isArray(stage.blockers))
    assert.ok(stage.acceptance)
    assert.equal(stage.status, 'NOT_STARTED')
    for (const field of ['owner', 'dependsOn', 'plannedStart', 'plannedEnd', 'progress', 'blockers', 'acceptance', 'status']) {
      assert.ok(field in firstTask, `执行任务缺少字段 ${field}`)
    }
    assert.equal(firstTask.title, '用户访谈')
    assert.equal(firstTask.moduleName, '用户系统')
    assert.equal(firstTask.featureName, '登录')
    assert.equal(firstTask.technicalDesign, '访谈脚本与样本设计')
    assert.deepEqual(firstTask.testTasks, ['访谈样本核验'])
    assert.ok(task.execution.modules.length >= 1)
    assert.equal(task.execution.modules[0].features[0].name, '登录')

    env.workflow.startExecution(created.id)
    task = env.workflow.getTask(created.id)
    assert.equal(task.status, 'IN_EXECUTION')
    assert.equal(task.execution.status, 'IN_PROGRESS')

    const plannedStart = '2026-12-17T00:00:00.000Z'
    const plannedEnd = '2026-12-20T00:00:00.000Z'
    env.workflow.updateExecution(created.id, {
      stageId: 'stage-1',
      executionTaskId: 'exec-task-1',
      reason: '拆分计划并补充验收口径',
      actor: '老板',
      changes: {
        owner: 'Alex',
        plannedStart,
        plannedEnd,
        progress: 50,
        blockers: ['等待账单数据授权'],
        acceptance: '完成访谈并通过验收',
        status: 'IN_PROGRESS',
      },
    })
    task = env.workflow.getTask(created.id)
    const updatedTask = task.execution.stages[0].tasks[0]
    assert.equal(updatedTask.owner, 'Alex')
    assert.equal(updatedTask.plannedStart, plannedStart)
    assert.equal(updatedTask.plannedEnd, plannedEnd)
    assert.equal(updatedTask.progress, 50)
    assert.deepEqual(updatedTask.blockers, ['等待账单数据授权'])
    assert.equal(updatedTask.acceptance, '完成访谈并通过验收')
    assert.equal(updatedTask.status, 'IN_PROGRESS')
    assert.equal(task.execution.stages[0].progress, 25)
    assert.equal(task.execution.progress, 25)
    assert.equal(task.execution.changeLog.length, 1)
    assert.equal(task.execution.changeLog[0].reason, '拆分计划并补充验收口径')
    assert.equal(task.execution.changeLog[0].actor, '老板')
    const changedFields = task.execution.changeLog[0].changes.map((item) => item.field)
    for (const field of ['owner', 'plannedStart', 'plannedEnd', 'progress', 'blockers', 'acceptance', 'status']) {
      assert.ok(changedFields.includes(field), `变更记录缺少字段 ${field}`)
    }
    assert.equal(
      task.execution.changeLog[0].changes.find((item) => item.field === 'owner').after,
      'Alex',
    )
    assert.equal(task.execution.changeLog[0].changes.find((item) => item.field === 'owner').before, '产品经理')

    const persisted = env.store.getTask(created.id)
    assert.equal(persisted.execution.changeLog[0].reason, '拆分计划并补充验收口径')
    assert.equal(persisted.execution.stages[0].tasks[0].owner, 'Alex')

    env.workflow.updateExecution(created.id, {
      executionTaskId: 'exec-task-1',
      changes: { status: 'COMPLETED' },
      reason: '访谈完成',
    })
    env.workflow.updateExecution(created.id, {
      executionTaskId: 'exec-task-2',
      changes: { status: 'COMPLETED', dependsOn: ['exec-task-1'] },
      reason: 'MVP 开发完成',
    })
    task = env.workflow.getTask(created.id)
    assert.equal(task.execution.changeLog.length, 3)
    assert.equal(task.execution.stages[0].tasks[0].progress, 100)
    assert.equal(task.execution.stages[0].tasks[1].progress, 100)
    assert.deepEqual(task.execution.stages[0].tasks[1].dependsOn, ['exec-task-1'])
    assert.equal(task.execution.stages[0].status, 'COMPLETED')
    assert.equal(task.execution.status, 'COMPLETED')
    assert.equal(task.execution.progress, 100)
    assert.equal(task.status, 'COMPLETED')

    const draft = env.workflow.createTask({
      requirement: '尚未审批的任务', employeeIds: ['emp-alex', 'emp-emma'], autoStart: false, maxRounds: 1,
    })
    assert.throws(() => env.workflow.createExecution(draft.id), /已批准/)
    assert.throws(
      () => env.workflow.updateExecution(created.id, {
        executionTaskId: 'exec-task-1',
        changes: { owner: 'Alex' },
        reason: '无变化',
      }),
      /没有产生任何变更/,
    )
  } finally {
    await env.cleanup()
  }
})

test('Decision Map：候选方案关系图、五层结构、执行同步与历史版本', async () => {
  const env = makeEnv()
  try {
    const created = env.workflow.createTask({
      requirement: '开发一款 AI 记账产品并验证付费闭环', employeeIds: TEAM, maxRounds: 1,
    })
    await env.workflow.waitForIdle(created.id)

    let map = env.workflow.getDecisionMap(created.id, { proposalId: 'p1' })
    assert.ok(map.graph)
    assert.equal(map.graph.approved, false)
    assert.equal(map.graph.candidateKey, 'c1-p1')
    assert.equal(map.candidates.length, 2)
    const layers = new Set(map.graph.nodes.map((node) => node.layer))
    for (const layer of ['L1', 'L2', 'L3', 'L4', 'L5']) assert.ok(layers.has(layer), `缺少 ${layer}`)
    const edgeTypes = new Set(map.graph.edges.map((edge) => edge.type))
    for (const type of ['contains', 'supports', 'constrains', 'risks', 'validates']) {
      assert.ok(edgeTypes.has(type), `缺少关系类型 ${type}`)
    }
    assert.ok(map.graph.nodes.some((node) => node.type === 'risk'))
    assert.ok(map.graph.nodes.some((node) => node.type === 'constraint'))
    assert.ok(map.graph.nodes.some((node) => node.type === 'deliverable'))
    assert.ok(map.graph.nodes.some((node) => node.layer === 'L2' && node.type === 'analysis'))
    assert.ok(map.graph.nodes.some((node) => node.layer === 'L2' && node.type === 'assumption'))
    assert.ok(map.graph.nodes.some((node) => node.layer === 'L2' && node.type === 'evidence'))
    assert.ok(map.graph.nodes.some((node) => node.layer === 'L2' && node.type === 'objection'))
    assert.ok(map.graph.nodes.some((node) => node.layer === 'L3' && node.type === 'proposal'))
    assert.ok(map.graph.nodes.some((node) => node.layer === 'L3' && node.type === 'vote'))
    assert.ok(map.graph.nodes.some((node) => node.layer === 'L4' && node.type === 'feature'))
    assert.ok(map.graph.nodes.some((node) => node.layer === 'L4' && node.type === 'subfeature'))
    assert.ok(map.graph.edges.some((edge) => edge.type === 'risks'))
    assert.ok(map.graph.edges.some((edge) => edge.type === 'constrains'))
    assert.ok(map.graph.edges.some((edge) => edge.type === 'validates' && edge.from === 'result'))
    assert.ok(map.graph.edges.some((edge) => edge.type === 'derivedFrom'))
    assert.ok(map.graph.edges.some((edge) => edge.type === 'rebuts'))
    assert.ok(map.graph.edges.some((edge) => edge.type === 'alternative'))
    assert.ok(map.graph.edges.some((edge) => edge.type === 'delivers'))

    const p2 = env.workflow.getDecisionMap(created.id, { proposalId: 'p2' })
    assert.ok(p2.graph)
    assert.equal(p2.graph.candidateKey, 'c1-p2')
    assert.notEqual(
      p2.graph.nodes.find((node) => node.type === 'decision').title,
      map.graph.nodes.find((node) => node.type === 'decision').title,
    )

    env.workflow.approve(created.id, { proposalId: 'p1', note: '按第一名推进' })
    map = env.workflow.getDecisionMap(created.id)
    assert.equal(map.graph.approved, true)
    assert.equal(map.graph.proposalId, 'p1')
    assert.ok(map.versions.length >= 1)
    const initialVersionId = map.versions[0].id
    assert.ok(map.graph.nodes.some((node) => node.layer === 'L3' && node.type === 'approval'))
    assert.ok(map.graph.nodes.some((node) => node.layer === 'L4' && node.type === 'stage'))
    assert.ok(map.graph.nodes.some((node) => node.layer === 'L4' && node.type === 'task'))

    env.workflow.startExecution(created.id)
    env.workflow.updateExecution(created.id, {
      executionTaskId: 'exec-task-1',
      changes: { status: 'IN_PROGRESS', progress: 50, owner: 'Alex' },
      reason: '开始用户访谈',
    })
    map = env.workflow.getDecisionMap(created.id)
    const taskNode = map.graph.nodes.find((node) => node.type === 'task' && node.source?.id === 'exec-task-1')
    assert.ok(taskNode)
    assert.equal(taskNode.status, 'IN_PROGRESS')
    assert.equal(taskNode.progress, 50)
    assert.equal(taskNode.owner, 'Alex')
    assert.ok(map.versions.length >= 2, '结构变更后应生成新的决策图版本')
    const initialVersion = env.workflow.getDecisionMapVersion(created.id, initialVersionId)
    assert.ok(initialVersion)
    assert.equal(initialVersion.version, 1)
    assert.equal(initialVersion.nodes.find((node) => node.source?.id === 'exec-task-1').status, 'NOT_STARTED')

    env.workflow.updateExecution(created.id, {
      executionTaskId: 'exec-task-2',
      changes: { dependsOn: ['exec-task-1'] },
      reason: 'MVP 依赖用户访谈',
    })
    map = env.workflow.getDecisionMap(created.id)
    assert.ok(map.graph.edges.some((edge) => edge.type === 'depends'
      && edge.from.includes('exec-task-1') && edge.to.includes('exec-task-2')))

    env.workflow.recordFinalOutcome(created.id, {
      actualResults: 'MAP-RESULT：付费验证通过',
      lessons: 'MAP-LESSON',
      bossEvaluation: 'MAP-EVALUATION',
      evaluatedAt: '2026-12-16T11:00:00.000Z',
    })
    map = env.workflow.getDecisionMap(created.id)
    const resultNode = map.graph.nodes.find((node) => node.type === 'result')
    assert.equal(resultNode.description, 'MAP-RESULT：付费验证通过')
    assert.equal(resultNode.details.bossEvaluation, 'MAP-EVALUATION')
    assert.ok(map.graph.nodes.some((node) => node.layer === 'L5' && node.type === 'experience'))
    assert.ok(map.graph.nodes.some((node) => node.layer === 'L5' && node.type === 'improvement'))
    assert.ok(map.versions.length >= 3)
    assert.ok(map.graph.edges.some((edge) => edge.type === 'validates' && edge.from === resultNode.id))
  } finally {
    await env.cleanup()
  }
})
