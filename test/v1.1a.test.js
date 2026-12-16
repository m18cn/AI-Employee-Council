import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { loadKnowledge } from '../lib/knowledge.js'
import {
  buildAnalysisPrompt, buildDevilAdvocatePrompt, buildFactCheckPrompt, buildVotingPrompt, employeeSystemPrompt,
} from '../lib/prompts.js'
import { PRESET_TEMPLATES } from '../lib/prompt-templates.js'
import { validateDevilAdvocate, validateFactCheck } from '../lib/protocol.js'
import { createStore } from '../lib/store.js'
import { createWorkflow } from '../lib/workflow.js'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const factCheck = {
  claims: [{
    id: 'c1', claim: '用户愿意持续付费', type: 'assumption', verdict: 'unverified',
    confidence: 0.4, sourceRefs: ['m1', 'p1'], note: '任务内没有付费验证',
  }],
  keyAssumptions: [{
    assumption: '用户愿意持续付费', verdict: 'unverified', risk: 'high',
    confidence: 0.4, evidenceGrade: 'C',
    sourceRefs: ['m1'], verification: '补充付费意愿测试',
  }],
  summary: '仅任务内核查：付费假设未被任务内证据验证。',
}
const devil = {
  targets: [
    { proposalId: 'p1', worstCase: '用户不愿付费', failureModes: ['伪需求'], challengedAssumptions: ['愿意付费'], competitiveBlindSpots: ['免费竞品'], severity: 'high' },
    { proposalId: 'p2', worstCase: '交付过重', failureModes: ['范围蔓延'], challengedAssumptions: ['团队可支撑'], competitiveBlindSpots: ['大厂'], severity: 'medium' },
  ],
  strongestObjection: '付费意愿尚未验证。',
  alternativeProposal: '先做小规模付费测试。',
  summary: '反方审查：需求与成本是主要风险。',
}
const cycle = {
  proposals: [
    { id: 'p1', title: '轻量方案', summary: '先验证', coreIdea: '小步验证' },
    { id: 'p2', title: '完整方案', summary: '全面覆盖', coreIdea: '平台化' },
  ],
}
const task = {
  requirement: '开发一款 AI 记账产品',
  promptTemplateIds: [],
  bossNotes: [],
  currentRound: 1,
  team: [{ id: 'emp-alex', name: 'Alex', role: '产品经理' }],
  messages: [
    {
      id: 'm1', discussionRound: 0, senderId: 'emp-alex', receiverId: 'public', messageType: 'analysis',
      content: '用户愿意付费是核心假设。', structured: { position: '用户愿意付费是核心假设。' },
    },
  ],
}

test('员工版本随保存递增，knowledge 为 rules 与 Skills 生成内容版本', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aec-version-test-'))
  const knowledge = loadKnowledge(ROOT)
  assert.ok(knowledge.rulesVersion)
  assert.ok(knowledge.skills.length >= 10)
  assert.ok(knowledge.skills.every((skill) => /^[a-f0-9]{16}$/.test(skill.version)))
  const store = createStore(dir, { allowedSkills: new Set(knowledge.skills.map((skill) => skill.id)) })
  try {
    const first = store.listEmployees()[0]
    assert.equal(first.version, 1)
    const saved = store.saveEmployee({ ...first, persona: '更新后的人设' })
    assert.equal(saved.version, 2)
    assert.equal(store.listEmployees().find((emp) => emp.id === first.id).version, 2)
    const history = store.employeeVersionHistory(first.id)
    assert.equal(history.versions.length, 2)
    assert.equal(history.versions[0].version, 1)
    assert.equal(history.versions[1].version, 2)
    assert.equal(history.versions[0].config.persona, first.persona)
    assert.equal(history.versions[1].config.persona, '更新后的人设')
    assert.ok(history.diffs[0].changes.some((change) => change.field === 'persona'))

    const skill = knowledge.skills[0]
    store.recordKnowledgeVersions(knowledge)
    store.recordKnowledgeVersions({
      skills: knowledge.skills.map((item) => item.id === skill.id
        ? { ...item, content: `${item.content}\n追加内容`, version: 'v2-test' }
        : item),
    })
    const skillHistory = store.skillVersionHistory(skill.id)
    assert.equal(skillHistory.versions.length, 2)
    assert.equal(skillHistory.versions[0].label, 'v1')
    assert.ok(skillHistory.diffs[0].changes.some((change) => change.field === 'content'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Task Snapshot 冻结 rules、Skills 正文与模板，运行时提示词读取快照', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aec-snapshot-test-'))
  const knowledge = loadKnowledge(ROOT)
  const store = createStore(dir, { allowedSkills: new Set(knowledge.skills.map((skill) => skill.id)) })
  const workflow = createWorkflow({
    store,
    driver: { async run() { throw new Error('autoStart=false should not run agents') } },
    knowledge,
    config: {},
  })
  const template = PRESET_TEMPLATES.find((item) => item.id === 'fp')
  const templateBody = template.body
  try {
    const created = workflow.createTask({
      requirement: '验证冻结快照', employeeIds: ['emp-alex', 'emp-emma'],
      autoStart: false, promptTemplateIds: ['fp'],
    })
    const rules = created.snapshot.rules
    const skillContent = created.snapshot.skills['product-analysis'].content
    assert.ok(rules)
    assert.ok(skillContent)
    knowledge.rules = 'MUTATED_RULES'
    knowledge.skillMap.get('product-analysis').content = 'MUTATED_SKILL'
    template.body = 'MUTATED_TEMPLATE'

    const systemPrompt = employeeSystemPrompt(created.team[0], knowledge, created)
    assert.ok(systemPrompt.includes(rules))
    assert.ok(!systemPrompt.includes('MUTATED_RULES'))
    assert.ok(systemPrompt.includes(skillContent))
    assert.ok(!systemPrompt.includes('MUTATED_SKILL'))
    const analysisPrompt = buildAnalysisPrompt(created.team[0], created)
    assert.ok(analysisPrompt.includes(templateBody.split('\n')[0]))
    assert.ok(!analysisPrompt.includes('MUTATED_TEMPLATE'))
  } finally {
    template.body = templateBody
    await workflow.shutdown()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('事实核查只接受任务内真实引用，并固定标注仅任务内核查', () => {
  const result = validateFactCheck(factCheck, task, cycle)
  assert.equal(result.scope, 'in-task-only')
  assert.equal(result.scopeLabel, '仅任务内核查')
  assert.equal(result.externalVerification, false)
  assert.deepEqual(result.claims[0].sourceRefs, ['m1', 'p1'])
  assert.equal(result.keyAssumptions[0].risk, 'high')
  assert.equal(result.keyAssumptions[0].confidence, 0.4)
  assert.equal(result.keyAssumptions[0].evidenceGrade, 'C')

  assert.throws(
    () => validateFactCheck({ ...factCheck, claims: [{ claim: '伪造引用', sourceRefs: ['m99'] }] }, task, cycle),
    /引用不存在/,
  )
  assert.throws(
    () => validateFactCheck({ ...factCheck, claims: [{ claim: '没有来源' }] }, task, cycle),
    /sourceRefs/,
  )
  assert.throws(() => validateFactCheck({ claims: [] }, task, cycle), /claims/)
  assert.throws(
    () => validateFactCheck({ claims: factCheck.claims, keyAssumptions: [{ assumption: '关键假设无来源' }] }, task, cycle),
    /关键假设.*sourceRefs/,
  )
  assert.throws(
    () => validateFactCheck({
      claims: factCheck.claims,
      keyAssumptions: [{ ...factCheck.keyAssumptions[0], confidence: undefined }],
    }, task, cycle),
    /confidence/,
  )
  assert.throws(
    () => validateFactCheck({
      claims: factCheck.claims,
      keyAssumptions: [{ ...factCheck.keyAssumptions[0], evidenceGrade: '' }],
    }, task, cycle),
    /evidenceGrade/,
  )
})

test('反方审查必须覆盖全部候选方案，并检查提案 ID 有效性', () => {
  const result = validateDevilAdvocate(devil, cycle)
  assert.equal(result.basis, 'task-material-only')
  assert.equal(result.targets.length, 2)
  assert.equal(result.targets[0].severity, 'high')
  assert.throws(
    () => validateDevilAdvocate({ targets: [devil.targets[0]], strongestObjection: '只有一项' }, cycle),
    /缺少对方案 p2/,
  )
  assert.throws(
    () => validateDevilAdvocate({ targets: [{ proposalId: 'p9', worstCase: 'x' }, devil.targets[1]], strongestObjection: 'x' }, cycle),
    /proposalId 无效/,
  )
  assert.throws(
    () => validateDevilAdvocate({ targets: devil.targets }, cycle),
    /strongestObjection/,
  )
  assert.throws(
    () => validateDevilAdvocate({ ...devil, alternativeProposal: '' }, cycle),
    /alternativeProposal/,
  )
})

test('审查提示词与投票上下文强制标注任务内边界并带入审查报告', () => {
  const factPrompt = buildFactCheckPrompt(task, cycle)
  assert.ok(factPrompt.includes('仅任务内核查'))
  assert.ok(factPrompt.includes('禁止声称核实了外部'))
  assert.ok(factPrompt.includes('m1'))
  assert.ok(factPrompt.includes('p1'))
  const devilPrompt = buildDevilAdvocatePrompt(task, cycle)
  assert.ok(devilPrompt.includes('只能依据任务内材料'))
  assert.ok(devilPrompt.includes('p1'))
  assert.ok(devilPrompt.includes('p2'))

  const reviewedCycle = {
    ...cycle,
    reviews: {
      factChecker: { ...validateFactCheck(factCheck, task, cycle), role: 'factChecker', at: '2026-12-16T00:00:00.000Z' },
      devilAdvocate: { ...validateDevilAdvocate(devil, cycle), role: 'devilAdvocate', at: '2026-12-16T00:00:00.000Z' },
    },
    ballots: { 'emp-emma': { rationale: 'SECRET-BALLOT-REASON' } },
  }
  const prompt = buildVotingPrompt(task.team[0], task, reviewedCycle)
  assert.ok(prompt.includes('独立审查报告（投票前必读；事实核查仅限任务内材料）'))
  assert.ok(prompt.includes('仅任务内核查'))
  assert.ok(prompt.includes('最强反对意见'))
  assert.ok(prompt.includes('p1'))
  assert.ok(!prompt.includes('SECRET-BALLOT-REASON'))
})
