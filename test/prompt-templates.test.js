import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { loadKnowledge } from '../lib/knowledge.js'
import { WORKFLOW_VERSION } from '../lib/constants.js'
import {
  PRESET_TEMPLATES,
  normalizePromptTemplateIds,
  promptTemplatesFor,
} from '../lib/prompt-templates.js'
import { buildAnalysisPrompt, buildDiscussionPrompt, buildProposalDraftPrompt } from '../lib/prompts.js'
import { createStore } from '../lib/store.js'
import { createWorkflow } from '../lib/workflow.js'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const EXPECTED_IDS = [
  'fp', 'socratic', 'deep', 'adversarial', 'decision', 'premortem', 'feynman', 'fivewhys',
  'mece', 'bias', 'learnpath', 'concept', 'quiz', 'codereview', 'testdesign', 'refactor',
  'explain', 'blindspot', 'snapshot', 'kickoff', 'prototype', 'plan', 'deviation', 'retro',
]

test('内置 24 条 PRESET_TEMPLATES 且字段完整、ID 唯一', () => {
  assert.equal(PRESET_TEMPLATES.length, 24)
  assert.deepEqual(PRESET_TEMPLATES.map((template) => template.id), EXPECTED_IDS)
  assert.equal(new Set(EXPECTED_IDS).size, 24)
  for (const template of PRESET_TEMPLATES) {
    assert.equal(typeof template.name, 'string')
    assert.ok(template.name.length > 0)
    assert.equal(typeof template.body, 'string')
    assert.ok(template.body.length > 0)
    assert.equal(template.builtin, true)
  }
  assert.equal(promptTemplatesFor(['fp', 'bad', 'retro']).map((template) => template.name).join(','), '第一性原理拆解,过程复盘')
  assert.deepEqual(normalizePromptTemplateIds(['fp', 'fp', '', 'nope', 'retro']), ['fp', 'retro'])
  assert.deepEqual(normalizePromptTemplateIds('fp'), [])
})

test('讨论方向注入独立分析、讨论与方案草案提示词', () => {
  const employee = { id: 'emp-alex', name: 'Alex', role: '产品经理', skills: [] }
  const task = {
    requirement: '开发一款面向年轻人的 AI 记账产品',
    maxRounds: 2,
    currentRound: 1,
    promptTemplateIds: ['fp', 'premortem'],
    bossNotes: [],
    messages: [],
    positions: {},
    team: [employee],
  }
  const firstPrinciples = PRESET_TEMPLATES.find((template) => template.id === 'fp')
  const premortem = PRESET_TEMPLATES.find((template) => template.id === 'premortem')
  const prompts = [
    buildAnalysisPrompt(employee, task),
    buildDiscussionPrompt(employee, task, 1, []),
    buildProposalDraftPrompt(employee, task),
  ]
  for (const prompt of prompts) {
    assert.ok(prompt.includes('## 本次讨论方向 / 思考角度'))
    assert.ok(prompt.includes(firstPrinciples.name))
    assert.ok(prompt.includes(firstPrinciples.body.split('\n')[0]))
    assert.ok(prompt.includes(premortem.name))
    assert.ok(prompt.includes(premortem.body.split('\n')[0]))
  }
  const fallback = buildAnalysisPrompt(employee, { ...task, promptTemplateIds: [] })
  assert.ok(fallback.includes('本次未指定额外讨论方向'))
  assert.ok(!fallback.includes('### 方向 1'))
})

test('任务创建与追加需求会校验并合并讨论方向模板', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aec-direction-test-'))
  const knowledge = loadKnowledge(ROOT)
  const store = createStore(dir, { allowedSkills: new Set(knowledge.skills.map((skill) => skill.id)) })
  const workflow = createWorkflow({
    store,
    driver: { async run() { throw new Error('autoStart=false should not run agents') } },
    knowledge,
    config: {},
  })
  try {
    const created = workflow.createTask({
      title: '讨论方向测试',
      requirement: '验证讨论方向模板的保存和提示词注入',
      employeeIds: ['emp-alex', 'emp-emma'],
      autoStart: false,
      minProposals: 4,
      promptTemplateIds: ['fp', 'bad-id', 'premortem', 'fp'],
    })
    assert.deepEqual(created.promptTemplateIds, ['fp', 'premortem'])
    assert.equal(created.minProposals, 4)
    assert.equal(created.snapshot.schemaVersion, 1)
    assert.equal(created.snapshot.workflow.version, WORKFLOW_VERSION)
    assert.equal(created.snapshot.workflow.minProposals, 4)
    assert.equal(created.snapshot.weights.marketValue, 0.25)
    assert.equal(created.snapshot.employees.length, 2)
    assert.equal(created.snapshot.employeeVersions['emp-alex'], 1)
    assert.ok(created.snapshot.rulesVersion)
    assert.ok(Object.keys(created.snapshot.skillVersions).length >= 1)
    assert.deepEqual(created.snapshot.promptTemplates.map((template) => template.id), ['fp', 'premortem'])
    assert.ok(created.snapshot.promptTemplates[0].body.includes('第一性原理'))

    workflow.addRequirement(created.id, '请补充复盘与执行视角', {
      promptTemplateIds: ['retro', 'fp', 'nope'],
    })
    const updated = workflow.getTask(created.id)
    assert.deepEqual(updated.promptTemplateIds, ['fp', 'premortem', 'retro'])
    assert.deepEqual(updated.snapshot.promptTemplates.map((template) => template.id), ['fp', 'premortem', 'retro'])
    assert.equal(updated.snapshot.promptTemplates[0].body, created.snapshot.promptTemplates[0].body)
    assert.ok(updated.events.some((event) => String(event.text || '').includes('讨论方向模板')))

    const prompt = buildAnalysisPrompt(store.listEmployees()[0], updated)
    assert.ok(prompt.includes('第一性原理拆解'))
    assert.ok(prompt.includes('过程复盘'))
  } finally {
    await workflow.shutdown()
    rmSync(dir, { recursive: true, force: true })
  }
})
