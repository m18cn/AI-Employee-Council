/**
 * author ：m18cn
 * 更改时间：2026-12-16 12:40:00
 * 更新·新增：新建；AI Employee Council Host 插件入口（HTTP API + 工作流调度）
 * return：apply / inject
 */
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAgentDriver } from './lib/agent-runner.js'
import {
  DIMENSIONS, MAX_ROUNDS_OPTION, MAX_TEAM, MIN_TEAM, STAGE_FLOW, STATUS_LABELS,
} from './lib/constants.js'
import { loadKnowledge } from './lib/knowledge.js'
import { presentTask, taskSummary } from './lib/present.js'
import { roleTemplateFor, ROLE_TEMPLATE_LIBRARY_VERSION } from './lib/role-templates.js'
import { createStore } from './lib/store.js'
import { createWorkflow } from './lib/workflow.js'

export const inject = ['webServer', 'agents']

// v1 路径：避免与历史失败激活遗留的路由冲突；接口版本变化时递增。
const API_PREFIX = '/ai-employee-council/v1'
const MAX_BODY = 256 * 1024

function messageOf(error) {
  return error?.message ? String(error.message) : String(error)
}

function sendJson(res, status, body) {
  if (res.headersSent) return
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {})
      } catch {
        reject(new Error('请求体不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

export function apply(ctx, rawConfig = {}) {
  const rootDir = dirname(fileURLToPath(import.meta.url))
  const config = rawConfig && typeof rawConfig === 'object' ? rawConfig : {}
  const knowledge = loadKnowledge(rootDir)
  const dataDir = join(homedir(), '.dsh', 'ai-employee-council')
  const store = createStore(dataDir, { allowedSkills: new Set(knowledge.skills.map((skill) => skill.id)) })
  const driver = createAgentDriver(ctx, { dataDir, logger: console })
  const workflow = createWorkflow({ store, driver, knowledge, config, logger: console })

  function statePayload() {
    const employees = store.listEmployees()
    const employeesWithTemplates = employees.map((employee) => {
      const template = roleTemplateFor(employee)
      return {
        ...employee,
        roleTemplateEffective: template.content,
        roleTemplateTitle: template.title,
        roleTemplateSource: template.source,
      }
    })
    const tasks = store.listTasks().map(taskSummary)
    let defaultModel = null
    try {
      const selection = ctx.get('agentDefaultModel')?.currentSelection?.()
      if (selection) defaultModel = { provider: selection.provider, model: selection.model }
    } catch {
      defaultModel = null
    }
    return {
      ok: true,
      generatedAt: new Date().toISOString(),
      counts: {
        employees: employees.length,
        enabledEmployees: employees.filter((emp) => emp.enabled !== false).length,
        tasks: tasks.length,
        running: tasks.filter((task) => task.active || ['CREATED', 'TEAM_BUILDING', 'ANALYZING', 'DISCUSSING', 'PROPOSING', 'VOTING', 'PLANNING'].includes(task.status)).length,
        pendingApproval: tasks.filter((task) => task.status === 'PENDING_APPROVAL').length,
        approved: tasks.filter((task) => task.status === 'APPROVED').length,
      },
      employees: employeesWithTemplates,
      companyRules: { content: knowledge.rules, version: knowledge.rulesVersion || null },
      roleTemplateLibraryVersion: ROLE_TEMPLATE_LIBRARY_VERSION,
      tasks,
      skills: knowledge.skills.map((skill) => ({ id: skill.id, name: skill.name, description: skill.description })),
      dimensions: DIMENSIONS,
      statusLabels: STATUS_LABELS,
      flow: STAGE_FLOW,
      limits: { minTeam: MIN_TEAM, maxTeam: MAX_TEAM, maxRoundsOption: MAX_ROUNDS_OPTION },
      defaultModel,
    }
  }

  ctx.effect(() => {
    const disposers = []
    const register = (method, path, handler) => {
      const dispose = ctx.webServer.register({
        kind: 'exact',
        path: `${API_PREFIX}${path}`,
        handler: async (req, res) => {
          if (method && String(req.method || 'GET').toUpperCase() !== method) {
            return sendJson(res, 405, { ok: false, error: '不支持的请求方法' })
          }
          try {
            await handler(req, res, new URL(String(req.url) || '/', 'http://127.0.0.1'))
          } catch (error) {
            sendJson(res, 500, { ok: false, error: messageOf(error) })
          }
        },
      })
      disposers.push(dispose)
    }

    try {
      register('GET', '/state', async (_req, res) => {
      sendJson(res, 200, statePayload())
      })

      // webServer 的 exact 路由按 (kind, path) 唯一，方法分发在同一个处理器内完成。
      register(null, '/task', async (req, res, url) => {
      const method = String(req.method || 'GET').toUpperCase()
      if (method === 'GET') {
        const id = url.searchParams.get('id') || ''
        if (!id) return sendJson(res, 400, { ok: false, error: '缺少任务 id' })
        try {
          const task = workflow.getTask(id)
          sendJson(res, 200, { ok: true, task: presentTask(task) })
        } catch (error) {
          sendJson(res, 404, { ok: false, error: messageOf(error) })
        }
        return
      }
      if (method === 'POST') {
        try {
          const body = await readJsonBody(req)
          const headers = req.headers || {}
          const headerKey = headers['idempotency-key'] ?? headers['Idempotency-Key']
          const bodyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey : ''
          const idempotencyKey = typeof headerKey === 'string' && headerKey ? headerKey : bodyKey
          const task = workflow.createTask({ ...body, idempotencyKey })
          sendJson(res, 200, { ok: true, taskId: task.id, task: presentTask(task) })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: messageOf(error) })
        }
        return
      }
      sendJson(res, 405, { ok: false, error: '不支持的请求方法' })
      })

      register('POST', '/task/control', async (req, res) => {
      try {
        const body = await readJsonBody(req)
        const taskId = typeof body?.taskId === 'string' ? body.taskId : ''
        if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' })
        let task
        switch (body.action) {
          case 'pause':
            task = workflow.pause(taskId)
            break
          case 'resume':
            task = workflow.resume(taskId)
            break
          case 'cancel':
            task = workflow.cancel(taskId)
            break
          case 'retry':
            task = workflow.retry(taskId)
            break
          case 'approve':
            task = workflow.approve(taskId, { proposalId: body.proposalId, note: body.note })
            break
          case 'rediscuss':
            task = workflow.rediscuss(taskId)
            break
          case 'addRequirement':
            task = workflow.addRequirement(taskId, body.text, { promptTemplateIds: body.promptTemplateIds })
            break
          default:
            return sendJson(res, 400, { ok: false, error: `未知操作：${String(body.action)}` })
        }
        sendJson(res, 200, { ok: true, task: presentTask(task) })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: messageOf(error) })
      }
      })

      register('POST', '/employee', async (req, res) => {
      try {
        const body = await readJsonBody(req)
        const employee = store.saveEmployee(body)
        sendJson(res, 200, { ok: true, employee })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: messageOf(error) })
      }
      })

      register('GET', '/employee/versions', async (_req, res, url) => {
      const id = url.searchParams.get('id') || ''
      if (!id) return sendJson(res, 400, { ok: false, error: '缺少员工 id' })
      const history = store.employeeVersionHistory(id)
      if (!history.versions.length) return sendJson(res, 404, { ok: false, error: '员工版本不存在' })
      sendJson(res, 200, { ok: true, ...history })
      })

      register('GET', '/skill/versions', async (_req, res, url) => {
      const id = url.searchParams.get('id') || ''
      if (!id) return sendJson(res, 400, { ok: false, error: '缺少 Skill id' })
      const history = store.skillVersionHistory(id)
      if (!history.versions.length) return sendJson(res, 404, { ok: false, error: 'Skill 版本不存在' })
      sendJson(res, 200, { ok: true, ...history })
      })

      register('POST', '/employee/delete', async (req, res) => {
      try {
        const body = await readJsonBody(req)
        const id = typeof body?.id === 'string' ? body.id : ''
        if (!id) return sendJson(res, 400, { ok: false, error: '缺少员工 id' })
        const deleted = store.deleteEmployee(id)
        sendJson(res, 200, { ok: true, deleted })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: messageOf(error) })
      }
      })

      register(null, '/employee/experiences', async (req, res, url) => {
        const method = String(req.method || 'GET').toUpperCase()
        if (method === 'GET') {
          const id = url.searchParams.get('id') || ''
          if (!id) return sendJson(res, 400, { ok: false, error: '缺少员工 id' })
          if (!store.listEmployees().some((employee) => employee.id === id)) {
            return sendJson(res, 404, { ok: false, error: '员工不存在' })
          }
          const experiences = store.listEmployeeExperiences(id)
          const counts = { total: experiences.length, pending: 0, confirmed: 0, unconfirmed: 0, expired: 0 }
          for (const experience of experiences) {
            if (experience.expiredAt) counts.expired += 1
            else if (experience.reviewStatus === 'confirmed') counts.confirmed += 1
            else if (experience.reviewStatus === 'unconfirmed') counts.unconfirmed += 1
            else counts.pending += 1
          }
          const lastUpdatedAt = experiences.reduce((latest, item) => {
            const value = item.updatedAt || item.createdAt || ''
            return value > latest ? value : latest
          }, '') || null
          return sendJson(res, 200, {
            ok: true,
            employeeId: id,
            experiences,
            counts,
            performance: {
              total: experiences.length,
              confirmed: counts.confirmed,
              expired: counts.expired,
              taskCount: new Set(experiences.map((item) => item.taskId).filter(Boolean)).size,
              lastUpdatedAt,
            },
          })
        }
        if (method === 'POST') {
          try {
            const body = await readJsonBody(req)
            const employeeId = typeof body?.employeeId === 'string' ? body.employeeId : ''
            if (!employeeId) return sendJson(res, 400, { ok: false, error: '缺少员工 id' })
            const experience = store.saveEmployeeExperience(employeeId, body)
            sendJson(res, 200, { ok: true, experience })
          } catch (error) {
            sendJson(res, 400, { ok: false, error: messageOf(error) })
          }
          return
        }
        sendJson(res, 405, { ok: false, error: '不支持的请求方法' })
      })

      register('POST', '/employee/experiences/review', async (req, res) => {
        try {
          const body = await readJsonBody(req)
          const id = typeof body?.id === 'string' ? body.id : ''
          if (!id) return sendJson(res, 400, { ok: false, error: '缺少经验 id' })
          if (typeof body?.confirmed !== 'boolean') {
            return sendJson(res, 400, { ok: false, error: 'confirmed 必须为布尔值' })
          }
          const experience = store.reviewEmployeeExperience(id, body.confirmed, body.reviewer)
          if (!experience) return sendJson(res, 404, { ok: false, error: '经验记录不存在' })
          sendJson(res, 200, { ok: true, experience })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: messageOf(error) })
        }
      })

      register('POST', '/employee/experiences/update', async (req, res) => {
        try {
          const body = await readJsonBody(req)
          const id = typeof body?.id === 'string' ? body.id : ''
          if (!id) return sendJson(res, 400, { ok: false, error: '缺少经验 id' })
          const experience = store.updateEmployeeExperience(id, {
            assumptions: body.assumptions,
            evidence: body.evidence,
            actualResults: body.actualResults,
            deviation: body.deviation,
            scope: body.scope,
          })
          if (!experience) return sendJson(res, 404, { ok: false, error: '经验记录不存在' })
          sendJson(res, 200, { ok: true, experience })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: messageOf(error) })
        }
      })

      register('POST', '/employee/experiences/expire', async (req, res) => {
        try {
          const body = await readJsonBody(req)
          const id = typeof body?.id === 'string' ? body.id : ''
          if (!id) return sendJson(res, 400, { ok: false, error: '缺少经验 id' })
          const experience = store.expireEmployeeExperience(id, body.reviewer)
          if (!experience) return sendJson(res, 404, { ok: false, error: '经验记录不存在' })
          sendJson(res, 200, { ok: true, experience })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: messageOf(error) })
        }
      })

      register('POST', '/task/final-outcome', async (req, res) => {
        try {
          const body = await readJsonBody(req)
          const taskId = typeof body?.taskId === 'string' ? body.taskId : ''
          if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' })
          const task = workflow.recordFinalOutcome(taskId, body)
          sendJson(res, 200, { ok: true, task: presentTask(task) })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: messageOf(error) })
        }
      })

      register('GET', '/execution', async (_req, res, url) => {
        const taskId = url.searchParams.get('taskId') || url.searchParams.get('id') || ''
        if (!taskId) {
          return sendJson(res, 200, { ok: true, executions: workflow.listExecutions() })
        }
        try {
          const execution = workflow.getExecution(taskId)
          if (!execution) return sendJson(res, 404, { ok: false, error: '任务尚未创建执行计划' })
          sendJson(res, 200, { ok: true, execution, changes: execution.changeLog || [] })
        } catch (error) {
          sendJson(res, 404, { ok: false, error: messageOf(error) })
        }
      })

      register('POST', '/execution/create', async (req, res) => {
        try {
          const body = await readJsonBody(req)
          const taskId = typeof body?.taskId === 'string' ? body.taskId : ''
          if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' })
          const task = workflow.createExecution(taskId)
          sendJson(res, 200, { ok: true, task: presentTask(task), execution: task.execution })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: messageOf(error) })
        }
      })

      register('POST', '/execution/start', async (req, res) => {
        try {
          const body = await readJsonBody(req)
          const taskId = typeof body?.taskId === 'string' ? body.taskId : ''
          if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' })
          const task = workflow.startExecution(taskId)
          sendJson(res, 200, { ok: true, task: presentTask(task), execution: task.execution })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: messageOf(error) })
        }
      })

      register('POST', '/execution/update', async (req, res) => {
        try {
          const body = await readJsonBody(req)
          const taskId = typeof body?.taskId === 'string' ? body.taskId : ''
          if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' })
          const task = workflow.updateExecution(taskId, {
            stageId: body.stageId,
            executionTaskId: body.executionTaskId,
            changes: body.changes,
            reason: body.reason,
            actor: body.actor,
          })
          sendJson(res, 200, { ok: true, task: presentTask(task), execution: task.execution })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: messageOf(error) })
        }
      })

      register('GET', '/execution/changes', async (_req, res, url) => {
        const taskId = url.searchParams.get('taskId') || url.searchParams.get('id') || ''
        if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' })
        try {
          const execution = workflow.getExecution(taskId)
          if (!execution) return sendJson(res, 404, { ok: false, error: '任务尚未创建执行计划' })
          sendJson(res, 200, { ok: true, taskId, changes: execution.changeLog || [] })
        } catch (error) {
          sendJson(res, 404, { ok: false, error: messageOf(error) })
        }
      })

      register('GET', '/decision-map', async (_req, res, url) => {
        const taskId = url.searchParams.get('taskId') || url.searchParams.get('id') || ''
        if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' })
        try {
          const cycle = Number(url.searchParams.get('cycle'))
          const proposalId = url.searchParams.get('proposalId') || ''
          const result = workflow.getDecisionMap(taskId, {
            ...(Number.isFinite(cycle) && cycle > 0 ? { cycle } : {}),
            ...(proposalId ? { proposalId } : {}),
          })
          sendJson(res, 200, { ok: true, ...result })
        } catch (error) {
          sendJson(res, 404, { ok: false, error: messageOf(error) })
        }
      })

      register('GET', '/decision-map/version', async (_req, res, url) => {
        const taskId = url.searchParams.get('taskId') || url.searchParams.get('id') || ''
        const versionId = url.searchParams.get('versionId') || ''
        if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' })
        if (!versionId) return sendJson(res, 400, { ok: false, error: '缺少 versionId' })
        try {
          const version = workflow.getDecisionMapVersion(taskId, versionId)
          if (!version) return sendJson(res, 404, { ok: false, error: '决策关系图版本不存在' })
          sendJson(res, 200, { ok: true, version })
        } catch (error) {
          sendJson(res, 404, { ok: false, error: messageOf(error) })
        }
      })

      register('POST', '/decision-map/snapshot', async (req, res) => {
        try {
          const body = await readJsonBody(req)
          const taskId = typeof body?.taskId === 'string' ? body.taskId : ''
          if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' })
          const { task, version } = workflow.snapshotDecisionMap(taskId, body.reason)
          sendJson(res, 200, { ok: true, version, task: presentTask(task) })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: messageOf(error) })
        }
      })

      register('POST', '/task/archive', async (req, res) => {
        try {
          const body = await readJsonBody(req)
          const taskId = typeof body?.taskId === 'string' ? body.taskId : ''
          if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' })
          const task = workflow.archiveTask(taskId, body.actor)
          sendJson(res, 200, { ok: true, task: presentTask(task) })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: messageOf(error) })
        }
      })

      register('POST', '/task/unarchive', async (req, res) => {
        try {
          const body = await readJsonBody(req)
          const taskId = typeof body?.taskId === 'string' ? body.taskId : ''
          if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' })
          const task = workflow.unarchiveTask(taskId)
          sendJson(res, 200, { ok: true, task: presentTask(task) })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: messageOf(error) })
        }
      })

      register('GET', '/task/delete-check', async (_req, res, url) => {
        const taskId = url.searchParams.get('id') || url.searchParams.get('taskId') || ''
        if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' })
        try {
          sendJson(res, 200, { ok: true, ...workflow.taskDeleteCheck(taskId) })
        } catch (error) {
          sendJson(res, 404, { ok: false, error: messageOf(error) })
        }
      })

      register('POST', '/task/delete', async (req, res) => {
        try {
          const body = await readJsonBody(req)
          const taskId = typeof body?.taskId === 'string' ? body.taskId : ''
          if (!taskId) return sendJson(res, 400, { ok: false, error: '缺少 taskId' })
          const result = workflow.deleteTask(taskId)
          sendJson(res, 200, { ok: true, ...result })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: messageOf(error) })
        }
      })

      register('GET', '/debug', async (_req, res) => {
      const tasks = store.listTasks().map((task) => ({
        id: task.id, status: task.status, running: workflow.isRunning(task.id),
        activeRuns: Object.keys(task.activeRuns || {}), failure: task.failure || null,
      }))
      sendJson(res, 200, {
        ok: true, dataDir, skills: knowledge.skills.map((skill) => skill.id),
        rulesLength: knowledge.rules.length, tasks,
        defaultModel: ctx.get('agentDefaultModel')?.currentSelection?.() || null,
      })
      })
    } catch (error) {
      // 部分注册失败时回收已注册路由，避免遗留占用导致后续无法重载。
      for (const dispose of disposers) {
        try { dispose() } catch { /* ignore */ }
      }
      throw error
    }

    return () => {
      for (const dispose of disposers) {
        try { dispose() } catch { /* 释放失败不阻塞停用 */ }
      }
      void workflow.shutdown().catch(() => undefined)
    }
  }, 'ai-employee-council-routes')
}
