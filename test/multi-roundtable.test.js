import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { loadKnowledge } from '../lib/knowledge.js'
import { presentTask, taskSummary } from '../lib/present.js'
import { createStore } from '../lib/store.js'
import { createWorkflow } from '../lib/workflow.js'
import { adaptTask } from '../prototype/src/lib/remote.js'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const TEAM = ['emp-alex', 'emp-emma']

function makeEnv(driver, workflowConfig = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'aec-multi-'))
  const knowledge = loadKnowledge(ROOT)
  const store = createStore(dir, { allowedSkills: new Set(knowledge.skills.map((skill) => skill.id)) })
  const workflow = createWorkflow({
    store,
    driver: { run: driver },
    knowledge,
    config: { maxConcurrency: 2, runTimeoutMs: 5000, maxAttempts: 2, hardMaxRounds: 4, ...workflowConfig },
  })
  return {
    dir, store, workflow,
    async cleanup() {
      await workflow.shutdown()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

async function waitFor(predicate, timeoutMs = 3000) {
  const startedAt = Date.now()
  while (!predicate()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error('等待条件超时')
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

test('lineage：派生圆桌记录 parentTaskId、上下文隔离且父桌删除受保护', async () => {
  const env = makeEnv(async () => { throw new Error('不应调用 driver') })
  try {
    const parent = env.workflow.createTask({
      title: '父圆桌', requirement: '验证父圆桌的上下文', employeeIds: TEAM, autoStart: false, maxRounds: 1,
    })
    parent.messages.push({
      id: 'm-parent', taskId: parent.id, senderId: 'emp-alex', receiverId: 'public',
      messageType: 'statement', content: '父桌私有发言', createdAt: new Date().toISOString(),
    })
    const child = env.workflow.createTask({
      title: '子圆桌', requirement: '基于父桌派生的新议题', employeeIds: TEAM, autoStart: false,
      parentTaskId: parent.id, maxRounds: 1,
    })
    assert.equal(child.parentTaskId, parent.id)
    assert.equal(child.messages.length, 0, '子桌不得继承父桌讨论消息')
    assert.equal(child.cycles.length, 0, '子桌不得继承父桌方案与投票')
    assert.notEqual(child.messages, parent.messages)
    assert.notEqual(child.positions, parent.positions)
    assert.notEqual(child.snapshot, parent.snapshot)
    assert.equal(taskSummary(env.store.getTask(child.id)).parentTaskId, parent.id)
    assert.equal(presentTask(child).parentTaskId, parent.id)

    const parentCheck = env.workflow.taskDeleteCheck(parent.id)
    assert.equal(parentCheck.canDelete, false)
    assert.deepEqual(parentCheck.childTaskIds, [child.id])
    assert.equal(parentCheck.parentTaskId, null)
    assert.ok(parentCheck.reasons.some((reason) => reason.includes('lineage')))
    assert.throws(() => env.workflow.deleteTask(parent.id), /派生圆桌|lineage/)

    const childCheck = env.workflow.taskDeleteCheck(child.id)
    assert.equal(childCheck.parentTaskId, parent.id)
    assert.equal(childCheck.canDelete, true)
    assert.throws(() => env.workflow.createTask({
      requirement: '来源圆桌不存在时拒绝创建', employeeIds: TEAM, autoStart: false, parentTaskId: 'task-missing',
    }), /来源圆桌不存在/)
  } finally {
    await env.cleanup()
  }
})

test('全局 Agent 并发配额与 FIFO 队列跨圆桌生效', async () => {
  const starts = []
  const pending = []
  let running = 0
  let maxRunning = 0
  const driver = async (req) => {
    starts.push({ taskId: req.taskId, employeeId: req.employeeId, kind: req.kind })
    running += 1
    maxRunning = Math.max(maxRunning, running)
    return new Promise((resolve, reject) => {
      let settled = false
      const finish = (fn, value) => {
        if (settled) return
        settled = true
        running -= 1
        fn(value)
      }
      req.signal.addEventListener('abort', () => finish(reject, new Error('运行被中止')), { once: true })
      pending.push({
        release: () => finish(resolve, {
          text: JSON.stringify({
            understanding: '测试理解', position: `立场-${req.employeeId}`, keyPoints: ['要点'],
            opportunities: ['机会'], risks: ['风险'], recommendation: '建议', proposalIdeas: ['想法'], confidence: 0.8,
          }),
        }),
      })
    })
  }
  const env = makeEnv(driver, { maxConcurrency: 1 })
  try {
    const roundtableA = env.workflow.createTask({
      requirement: '圆桌 A 的需求', employeeIds: TEAM, maxRounds: 1,
    })
    await waitFor(() => pending.length === 1)
    const roundtableB = env.workflow.createTask({
      requirement: '圆桌 B 的需求', employeeIds: TEAM, maxRounds: 1,
    })
    await new Promise((resolve) => setTimeout(resolve, 30))

    const releaseNext = async () => {
      await waitFor(() => pending.length > 0)
      const entry = pending.shift()
      entry.release()
      await new Promise((resolve) => setTimeout(resolve, 30))
    }
    await releaseNext()
    await releaseNext()
    await releaseNext()

    assert.equal(maxRunning, 1, '跨圆桌同时运行的 Agent 不得超过全局配额')
    assert.deepEqual(
      starts.slice(0, 4).map((item) => item.taskId),
      [roundtableA.id, roundtableB.id, roundtableA.id, roundtableB.id],
      '等待者应按 FIFO 顺序获得 Agent 配额',
    )
    env.workflow.pause(roundtableA.id)
    env.workflow.pause(roundtableB.id)
    await env.workflow.waitForIdle(roundtableA.id)
    await env.workflow.waitForIdle(roundtableB.id)
    assert.equal(env.workflow.getTask(roundtableA.id).status, 'PAUSED')
    assert.equal(env.workflow.getTask(roundtableB.id).status, 'PAUSED')
  } finally {
    await env.cleanup()
  }
})

test('前端适配保留 parentTaskId', () => {
  const adapted = adaptTask({
    id: 'task-child', title: '派生圆桌', requirement: '需求', status: 'CREATED',
    parentTaskId: 'task-parent', team: [], employeeIds: [],
  })
  assert.equal(adapted.parentTaskId, 'task-parent')
})

test('多圆桌 UI 源文件包含常驻列表、当前圆桌切换器、待审批汇总与窄屏抽屉', () => {
  const app = readFileSync(join(ROOT, 'prototype', 'src', 'App.jsx'), 'utf8')
  const topBar = readFileSync(join(ROOT, 'prototype', 'src', 'components', 'layout', 'TopBar.jsx'), 'utf8')
  const list = readFileSync(join(ROOT, 'prototype', 'src', 'components', 'layout', 'RoundtableList.jsx'), 'utf8')

  assert.match(app, /RoundtableList/)
  assert.match(app, /hidden.*lg:block/, '桌面端应常驻圆桌列表')
  assert.match(app, /role="dialog"/, '窄屏应提供抽屉容器')
  assert.match(app, /lg:hidden/, '抽屉仅在窄屏显示')
  assert.match(topBar, /当前圆桌/)
  assert.match(topBar, /待审批 \{pendingCount\} 桌/)
  assert.match(topBar, /switchTask/)
  assert.match(topBar, /aria-haspopup="listbox"/)
  assert.match(list, /aria-label="圆桌列表"/)
  assert.match(list, /switchTask/)
})
