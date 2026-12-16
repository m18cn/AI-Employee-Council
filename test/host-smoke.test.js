import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { test } from 'node:test'

function callRoute(handler, method, path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = method === 'POST'
      ? Object.assign(Readable.from([Buffer.from(JSON.stringify(body || {}))]), { method, url: path, headers })
      : Object.assign(Readable.from([]), { method, url: path, headers })
    const res = {
      headersSent: false,
      statusCode: 0,
      body: '',
      headers: {},
      setHeader(name, value) { this.headers[name] = value },
      end(chunk) {
        this.headersSent = true
        this.body = chunk ? String(chunk) : ''
        try { resolve({ status: this.statusCode, json: JSON.parse(this.body) }) } catch (error) { reject(error) }
      },
    }
    Promise.resolve(handler(req, res)).catch(reject)
  })
}

test('Host 插件注册全部路由并响应员工/状态接口（临时数据目录）', async () => {
  const tempHome = mkdtempSync(join(tmpdir(), 'aec-home-'))
  const dataDir = join(tempHome, '.dsh', 'ai-employee-council')
  const seededTaskId = 'task-approved-api'
  mkdirSync(join(dataDir, 'tasks'), { recursive: true })
  writeFileSync(join(dataDir, 'tasks', `${seededTaskId}.json`), JSON.stringify({
    id: seededTaskId,
    title: '已批准执行计划',
    requirement: '验证最终结果与执行接口',
    status: 'APPROVED',
    team: [
      { id: 'emp-alex', name: 'Alex', role: '产品经理', skills: [] },
      { id: 'emp-emma', name: 'Emma', role: '技术总监', skills: [] },
    ],
    employeeIds: ['emp-alex', 'emp-emma'],
    decision: {
      id: 'decision-api-1', cycle: 1, proposalId: 'p1', proposalTitle: '方案一', note: '', approvedAt: '2026-12-16T09:00:00.000Z',
    },
    cycles: [{
      cycle: 1,
      proposals: [{ id: 'p1', title: '方案一' }],
      plans: {
        p1: {
          proposalId: 'p1', proposalTitle: '方案一', version: 1,
          content: {
            goal: '验证执行接口',
            phases: [{ name: '第一阶段', duration: '2 周', tasks: ['用户访谈'], deliverables: ['访谈记录'] }],
            team: [{ role: '产品经理', responsibility: '需求与验收' }],
            successCriteria: ['完成访谈'],
          },
        },
      },
    }],
    createdAt: '2026-12-16T08:00:00.000Z',
    updatedAt: '2026-12-16T09:00:00.000Z',
    messages: [],
    events: [],
    approvalHistory: [],
  }))
  const previousProfile = process.env.USERPROFILE
  const previousHome = process.env.HOME
  process.env.USERPROFILE = tempHome
  process.env.HOME = tempHome
  const routes = new Map()
  const disposers = []
  const ctx = {
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    webServer: {
      register(route) {
        if (routes.has(route.path)) throw new Error(`duplicate route ${route.path}`)
        routes.set(route.path, route.handler)
        return () => { routes.delete(route.path) }
      },
    },
    get(name) {
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'test-provider', model: 'test-model' }) }
      return undefined
    },
  }
  const { apply } = await import('../index.js')
  try {
    apply(ctx, {})
    assert.deepEqual([...routes.keys()].sort(), [
      '/ai-employee-council/v1/debug',
      '/ai-employee-council/v1/decision-map',
      '/ai-employee-council/v1/decision-map/snapshot',
      '/ai-employee-council/v1/decision-map/version',
      '/ai-employee-council/v1/employee',
      '/ai-employee-council/v1/employee/delete',
      '/ai-employee-council/v1/employee/experiences',
      '/ai-employee-council/v1/employee/experiences/expire',
      '/ai-employee-council/v1/employee/experiences/review',
      '/ai-employee-council/v1/employee/experiences/update',
      '/ai-employee-council/v1/employee/versions',
      '/ai-employee-council/v1/execution',
      '/ai-employee-council/v1/execution/changes',
      '/ai-employee-council/v1/execution/create',
      '/ai-employee-council/v1/execution/start',
      '/ai-employee-council/v1/execution/update',
      '/ai-employee-council/v1/skill/versions',
      '/ai-employee-council/v1/state',
      '/ai-employee-council/v1/task',
      '/ai-employee-council/v1/task/archive',
      '/ai-employee-council/v1/task/control',
      '/ai-employee-council/v1/task/delete',
      '/ai-employee-council/v1/task/delete-check',
      '/ai-employee-council/v1/task/final-outcome',
      '/ai-employee-council/v1/task/unarchive',
    ])
    const debug = await callRoute(routes.get('/ai-employee-council/v1/debug'), 'GET', '/ai-employee-council/v1/debug')
    assert.equal(debug.status, 200)
    assert.ok(debug.json.dataDir.toLowerCase().startsWith(tempHome.toLowerCase()), `dataDir 应在临时目录：${debug.json.dataDir}`)
    assert.equal(debug.json.skills.length, 10)

    const state = await callRoute(routes.get('/ai-employee-council/v1/state'), 'GET', '/ai-employee-council/v1/state')
    assert.equal(state.status, 200)
    assert.equal(state.json.ok, true)
    assert.equal(state.json.employees.length, 6)
    assert.equal(state.json.employees[0].name, 'Alex')
    const factChecker = state.json.employees.find((employee) => employee.id === 'emp-fact-checker')
    const devilAdvocate = state.json.employees.find((employee) => employee.id === 'emp-devil-advocate')
    assert.ok(factChecker)
    assert.equal(factChecker.name, '事实核查员')
    assert.equal(factChecker.role, 'Fact Checker')
    assert.equal(factChecker.roleCategory, '风控')
    assert.ok(factChecker.skills.includes('compliance'))
    assert.ok(devilAdvocate)
    assert.equal(devilAdvocate.name, '反方顾问')
    assert.equal(devilAdvocate.role, "Devil's Advocate")
    assert.equal(devilAdvocate.roleCategory, '风控')
    assert.ok(devilAdvocate.skills.includes('financial-analysis'))
    assert.equal(state.json.employees.find((employee) => employee.id === 'emp-alex').roleCategory, '产品')
    assert.ok(state.json.companyRules.content.includes('必须独立思考'))
    assert.ok(state.json.employees.find((employee) => employee.id === 'emp-alex').roleTemplateEffective.includes('用户为什么需要这个产品？'))
    assert.equal(state.json.skills.length, 10)
    assert.equal(state.json.dimensions.length, 6)
    assert.equal(state.json.defaultModel.provider, 'test-provider')
    const skillHistory = await callRoute(routes.get('/ai-employee-council/v1/skill/versions'), 'GET', '/ai-employee-council/v1/skill/versions?id=product-analysis')
    assert.equal(skillHistory.status, 200)
    assert.equal(skillHistory.json.ok, true)
    assert.ok(skillHistory.json.versions.length >= 1)

    const created = await callRoute(routes.get('/ai-employee-council/v1/employee'), 'POST', '/ai-employee-council/v1/employee', {
      name: 'Nova', role: '风险顾问', persona: '谨慎', skills: ['risk-assessment'],
      model: { provider: 'p', model: 'm' }, enabled: true,
    })
    assert.equal(created.status, 200)
    assert.match(created.json.employee.id, /^emp-/)
    assert.deepEqual(created.json.employee.skills, ['risk-assessment'])
    assert.equal(created.json.employee.model.provider, 'p')
    const employeeHistory = await callRoute(routes.get('/ai-employee-council/v1/employee/versions'), 'GET', `/ai-employee-council/v1/employee/versions?id=${created.json.employee.id}`)
    assert.equal(employeeHistory.status, 200)
    assert.equal(employeeHistory.json.versions.length, 1)

    const state2 = await callRoute(routes.get('/ai-employee-council/v1/state'), 'GET', '/ai-employee-council/v1/state')
    assert.equal(state2.json.employees.length, 7)

    const removed = await callRoute(routes.get('/ai-employee-council/v1/employee/delete'), 'POST', '/ai-employee-council/v1/employee/delete', { id: created.json.employee.id })
    assert.equal(removed.json.deleted, true)

    const badTask = await callRoute(routes.get('/ai-employee-council/v1/task'), 'POST', '/ai-employee-council/v1/task', { requirement: 'x', employeeIds: [] })
    assert.equal(badTask.status, 400)
    assert.equal(badTask.json.ok, false)
    const taskBody = { requirement: '幂等创建测试', employeeIds: ['emp-alex', 'emp-emma'], autoStart: false }
    const createdAtTask = await callRoute(routes.get('/ai-employee-council/v1/task'), 'POST', '/ai-employee-council/v1/task', taskBody, { 'Idempotency-Key': 'api-idem-1' })
    assert.equal(createdAtTask.status, 200)
    const duplicateTask = await callRoute(routes.get('/ai-employee-council/v1/task'), 'POST', '/ai-employee-council/v1/task', taskBody, { 'Idempotency-Key': 'api-idem-1' })
    assert.equal(duplicateTask.status, 200)
    assert.equal(duplicateTask.json.taskId, createdAtTask.json.taskId)
    const missingTask = await callRoute(routes.get('/ai-employee-council/v1/task'), 'GET', '/ai-employee-council/v1/task?id=task-missing')
    assert.equal(missingTask.status, 404)

    // 员工经验：写入 → 按员工查询 → 复盘确认
    const experienceWrite = await callRoute(
      routes.get('/ai-employee-council/v1/employee/experiences'),
      'POST',
      '/ai-employee-council/v1/employee/experiences',
      {
        employeeId: 'emp-alex',
        taskId: seededTaskId,
        assumptions: '目标用户愿意付费',
        evidence: '访谈记录',
        actualResults: '付费测试通过',
        deviation: '获客成本高于预期',
      },
    )
    assert.equal(experienceWrite.status, 200)
    assert.equal(experienceWrite.json.experience.reviewStatus, 'pending')
    assert.equal(experienceWrite.json.experience.confirmed, false)
    const experienceList = await callRoute(
      routes.get('/ai-employee-council/v1/employee/experiences'),
      'GET',
      '/ai-employee-council/v1/employee/experiences?id=emp-alex',
    )
    assert.equal(experienceList.status, 200)
    assert.equal(experienceList.json.experiences.length, 1)
    assert.equal(experienceList.json.experiences[0].actualResults, '付费测试通过')
    assert.equal(experienceList.json.counts.pending, 1)
    assert.equal(experienceList.json.performance.total, 1)
    assert.equal(experienceList.json.performance.taskCount, 1)
    const experienceUpdate = await callRoute(
      routes.get('/ai-employee-council/v1/employee/experiences/update'),
      'POST',
      '/ai-employee-council/v1/employee/experiences/update',
      {
        id: experienceWrite.json.experience.id,
        assumptions: '修改后的假设',
        actualResults: '修改后的实际结果',
      },
    )
    assert.equal(experienceUpdate.status, 200)
    assert.equal(experienceUpdate.json.experience.actualResults, '修改后的实际结果')
    assert.equal(experienceUpdate.json.experience.reviewStatus, 'pending')
    const experienceReview = await callRoute(
      routes.get('/ai-employee-council/v1/employee/experiences/review'),
      'POST',
      '/ai-employee-council/v1/employee/experiences/review',
      { id: experienceWrite.json.experience.id, confirmed: true, reviewer: '老板' },
    )
    assert.equal(experienceReview.status, 200)
    assert.equal(experienceReview.json.experience.reviewStatus, 'confirmed')
    assert.equal(experienceReview.json.experience.confirmed, true)
    const experienceList2 = await callRoute(
      routes.get('/ai-employee-council/v1/employee/experiences'),
      'GET',
      '/ai-employee-council/v1/employee/experiences?id=emp-alex',
    )
    assert.equal(experienceList2.json.counts.confirmed, 1)
    const experienceExpire = await callRoute(
      routes.get('/ai-employee-council/v1/employee/experiences/expire'),
      'POST',
      '/ai-employee-council/v1/employee/experiences/expire',
      { id: experienceWrite.json.experience.id, reviewer: '老板' },
    )
    assert.equal(experienceExpire.status, 200)
    assert.ok(experienceExpire.json.experience.expiredAt)
    assert.equal(experienceExpire.json.experience.confirmed, false)

    // 最终结果：受控写入后通过任务接口刷新可读
    const evaluatedAt = '2026-12-16T10:00:00.000Z'
    const outcome = await callRoute(
      routes.get('/ai-employee-council/v1/task/final-outcome'),
      'POST',
      '/ai-employee-council/v1/task/final-outcome',
      { taskId: seededTaskId, actualResults: '实际结果 A', lessons: '教训 B', bossEvaluation: '评价 C', evaluatedAt },
    )
    assert.equal(outcome.status, 200)
    assert.equal(outcome.json.task.decisionRecord.finalOutcome.status, 'completed')
    assert.equal(outcome.json.task.decisionRecord.finalOutcome.actualResults, '实际结果 A')
    const taskAfterOutcome = await callRoute(
      routes.get('/ai-employee-council/v1/task'),
      'GET',
      `/ai-employee-council/v1/task?id=${seededTaskId}`,
    )
    assert.equal(taskAfterOutcome.json.task.decisionRecord.finalOutcome.lessons, '教训 B')
    assert.equal(taskAfterOutcome.json.task.decisionRecord.finalOutcome.bossEvaluation, '评价 C')
    assert.equal(taskAfterOutcome.json.task.decisionRecord.finalOutcome.evaluatedAt, evaluatedAt)

    // 执行中心：创建、开始、更新与按任务查询变更记录
    const executionCreate = await callRoute(
      routes.get('/ai-employee-council/v1/execution/create'),
      'POST',
      '/ai-employee-council/v1/execution/create',
      { taskId: seededTaskId },
    )
    assert.equal(executionCreate.status, 200)
    assert.equal(executionCreate.json.execution.stages[0].tasks[0].title, '用户访谈')
    assert.equal(executionCreate.json.execution.stages[0].tasks[0].status, 'NOT_STARTED')
    const executionStart = await callRoute(
      routes.get('/ai-employee-council/v1/execution/start'),
      'POST',
      '/ai-employee-council/v1/execution/start',
      { taskId: seededTaskId },
    )
    assert.equal(executionStart.status, 200)
    assert.equal(executionStart.json.execution.status, 'IN_PROGRESS')
    const executionUpdate = await callRoute(
      routes.get('/ai-employee-council/v1/execution/update'),
      'POST',
      '/ai-employee-council/v1/execution/update',
      {
        taskId: seededTaskId,
        executionTaskId: 'exec-task-1',
        reason: '补充负责人和验收标准',
        actor: '老板',
        changes: { owner: 'Alex', progress: 60, acceptance: '完成访谈并归档' },
      },
    )
    assert.equal(executionUpdate.status, 200)
    assert.equal(executionUpdate.json.execution.stages[0].tasks[0].owner, 'Alex')
    assert.equal(executionUpdate.json.execution.changeLog.length, 1)
    const executionChanges = await callRoute(
      routes.get('/ai-employee-council/v1/execution/changes'),
      'GET',
      `/ai-employee-council/v1/execution/changes?taskId=${seededTaskId}`,
    )
    assert.equal(executionChanges.status, 200)
    assert.equal(executionChanges.json.changes.length, 1)
    assert.equal(executionChanges.json.changes[0].reason, '补充负责人和验收标准')
    const executionGet = await callRoute(
      routes.get('/ai-employee-council/v1/execution'),
      'GET',
      `/ai-employee-council/v1/execution?taskId=${seededTaskId}`,
    )
    assert.equal(executionGet.status, 200)
    assert.equal(executionGet.json.execution.stages[0].tasks[0].progress, 60)

    const decisionMap = await callRoute(
      routes.get('/ai-employee-council/v1/decision-map'),
      'GET',
      `/ai-employee-council/v1/decision-map?taskId=${seededTaskId}`,
    )
    assert.equal(decisionMap.status, 200)
    assert.equal(decisionMap.json.graph.approved, true)
    for (const layer of ['L1', 'L2', 'L3', 'L4', 'L5']) {
      assert.ok(decisionMap.json.graph.nodes.some((node) => node.layer === layer), `缺少 ${layer}`)
    }
    assert.ok(decisionMap.json.versions.length >= 1)

    const snapshot = await callRoute(
      routes.get('/ai-employee-council/v1/decision-map/snapshot'),
      'POST',
      '/ai-employee-council/v1/decision-map/snapshot',
      { taskId: seededTaskId, reason: '老板确认决策图' },
    )
    assert.equal(snapshot.status, 200)
    assert.ok(snapshot.json.version.id)
    const versionDetail = await callRoute(
      routes.get('/ai-employee-council/v1/decision-map/version'),
      'GET',
      `/ai-employee-council/v1/decision-map/version?taskId=${seededTaskId}&versionId=${snapshot.json.version.id}`,
    )
    assert.equal(versionDetail.status, 200)
    assert.equal(versionDetail.json.version.reason, '老板确认决策图')
    assert.ok(versionDetail.json.version.nodes.length > 0)

    const emptyTaskId = createdAtTask.json.taskId
    const cancelledEmpty = await callRoute(
      routes.get('/ai-employee-council/v1/task/control'),
      'POST',
      '/ai-employee-council/v1/task/control',
      { taskId: emptyTaskId, action: 'cancel' },
    )
    assert.equal(cancelledEmpty.status, 200)
    assert.equal(cancelledEmpty.json.task.status, 'CANCELLED')
    const archived = await callRoute(
      routes.get('/ai-employee-council/v1/task/archive'),
      'POST',
      '/ai-employee-council/v1/task/archive',
      { taskId: emptyTaskId, actor: '老板' },
    )
    assert.equal(archived.status, 200)
    assert.ok(archived.json.task.archivedAt)
    assert.equal(archived.json.task.status, 'CANCELLED')
    const unarchived = await callRoute(
      routes.get('/ai-employee-council/v1/task/unarchive'),
      'POST',
      '/ai-employee-council/v1/task/unarchive',
      { taskId: emptyTaskId },
    )
    assert.equal(unarchived.status, 200)
    assert.equal(unarchived.json.task.archivedAt, null)
    assert.equal(unarchived.json.task.status, 'CANCELLED')
    const deleteCheck = await callRoute(
      routes.get('/ai-employee-council/v1/task/delete-check'),
      'GET',
      `/ai-employee-council/v1/task/delete-check?id=${emptyTaskId}`,
    )
    assert.equal(deleteCheck.status, 200)
    assert.equal(deleteCheck.json.canDelete, true)
    assert.equal(deleteCheck.json.associations, undefined)
    assert.equal(deleteCheck.json.execution, false)
    assert.equal(deleteCheck.json.messages, 0)
    const deletedEmpty = await callRoute(
      routes.get('/ai-employee-council/v1/task/delete'),
      'POST',
      '/ai-employee-council/v1/task/delete',
      { taskId: emptyTaskId },
    )
    assert.equal(deletedEmpty.status, 200)
    assert.equal(deletedEmpty.json.deleted, true)
    const missingDeleted = await callRoute(
      routes.get('/ai-employee-council/v1/task'),
      'GET',
      `/ai-employee-council/v1/task?id=${emptyTaskId}`,
    )
    assert.equal(missingDeleted.status, 404)

    const protectedCheck = await callRoute(
      routes.get('/ai-employee-council/v1/task/delete-check'),
      'GET',
      `/ai-employee-council/v1/task/delete-check?id=${seededTaskId}`,
    )
    assert.equal(protectedCheck.status, 200)
    assert.equal(protectedCheck.json.canDelete, false)
    assert.ok(protectedCheck.json.reasons.length > 0)
    const protectedDelete = await callRoute(
      routes.get('/ai-employee-council/v1/task/delete'),
      'POST',
      '/ai-employee-council/v1/task/delete',
      { taskId: seededTaskId },
    )
    assert.equal(protectedDelete.status, 400)
    assert.equal(protectedDelete.json.ok, false)

    const wrongMethod = await callRoute(routes.get('/ai-employee-council/v1/state'), 'POST', '/ai-employee-council/v1/state', {})
    assert.equal(wrongMethod.status, 405)
  } finally {
    for (const dispose of disposers) {
      try { dispose() } catch { /* ignore */ }
    }
    await new Promise((resolve) => setTimeout(resolve, 30))
    if (previousProfile === undefined) delete process.env.USERPROFILE
    else process.env.USERPROFILE = previousProfile
    if (previousHome === undefined) delete process.env.HOME
    else process.env.HOME = previousHome
    rmSync(tempHome, { recursive: true, force: true })
  }
})
