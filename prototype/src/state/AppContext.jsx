import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { initialEmployees, initialTasks } from '../data/mock.js'
import { normalizePromptTemplateIds } from '../data/promptTemplates.js'
import { buildAnalysisFlow, clip, nowTime } from '../data/templates.js'
import { adaptEmployee, adaptTask, apiGet, apiPost, employeeToHost } from '../lib/remote.js'
import { bestProposalId } from '../lib/scoring.js'

const AppContext = createContext(null)

const initialData = {
  employees: initialEmployees.map((employee) => ({ ...employee, skills: [...employee.skills], history: [...employee.history] })),
  tasks: initialTasks,
  archivedCount: 9,
}

function nextMessageId(task) {
  const max = (task.messages || []).reduce((value, message) => {
    const match = /^msg-(\d+)$/.exec(message.id || '')
    return match ? Math.max(value, Number(match[1])) : value
  }, 0)
  return `msg-${String(max + 1).padStart(2, '0')}`
}

function appendLog(task, entry) {
  return [...(task.logs || []), entry]
}

function reducer(state, action) {
  switch (action.type) {
    case 'CREATE_TASK':
      return { ...state, tasks: [action.task, ...state.tasks] }

    case 'COMPLETE_ANALYSIS': {
      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.taskId || task.status !== 'ANALYZING') return task
          const employees = state.employees.filter((employee) => task.employeeIds.includes(employee.id))
          const nextSeq = (task.messages || []).reduce((value, message) => {
            const match = /^msg-(\d+)$/.exec(message.id || '')
            return match ? Math.max(value, Number(match[1])) : value
          }, 0) + 1
          const flow = buildAnalysisFlow(employees, task.requirement, action.time, nextSeq)
          return {
            ...task,
            status: 'DISCUSSING',
            stage: 3,
            currentRound: 1,
            updatedAt: '刚刚',
            autoMock: false,
            messages: [...(task.messages || []), ...flow.messages],
            seatStatus: flow.seatStatus,
            positionMatrix: flow.positionMatrix,
            conflicts: flow.conflicts,
            logs: [...(task.logs || []), ...flow.logs],
          }
        }),
      }
    }

    case 'TOGGLE_PAUSE': {
      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.taskId) return task
          if (task.status === 'PAUSED') {
            return {
              ...task,
              status: task.pausedFrom || 'DISCUSSING',
              pausedFrom: undefined,
              updatedAt: '刚刚',
              logs: appendLog(task, { time: action.time, source: 'orchestrator', tone: 'info', text: 'paused=false resumed=true' }),
            }
          }
          if (!['ANALYZING', 'DISCUSSING', 'VOTING'].includes(task.status)) return task
          return {
            ...task,
            pausedFrom: task.status,
            status: 'PAUSED',
            updatedAt: '刚刚',
            logs: appendLog(task, { time: action.time, source: 'orchestrator', tone: 'warn', text: `paused=true from=${task.status}` }),
          }
        }),
      }
    }

    case 'ADD_REQUIREMENT': {
      const addedPromptTemplateIds = normalizePromptTemplateIds(action.promptTemplateIds)
      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.taskId) return task
          if (['APPROVED', 'CANCELLED'].includes(task.status)) return task
          const analyzing = task.status === 'ANALYZING'
          const round = analyzing ? Math.max(1, task.currentRound || 1) : Math.max(1, (task.currentRound || 0) + 1)
          const message = {
            id: nextMessageId(task),
            employeeId: 'boss',
            stage: 'debate',
            round,
            type: 'boss',
            time: action.time,
            content: action.text,
          }
          const seatStatus = Object.fromEntries(
            Object.entries(task.seatStatus || {}).map(([id, seat]) => [id, { ...seat, state: 'done', label: '待回应' }]),
          )
          return {
            ...task,
            status: analyzing ? 'ANALYZING' : 'DISCUSSING',
            stage: analyzing ? 1 : 3,
            currentRound: analyzing ? (task.currentRound || 0) : round,
            maxRounds: Math.max(task.maxRounds, round),
            pausedFrom: undefined,
            approval: null,
            promptTemplateIds: normalizePromptTemplateIds([...(task.promptTemplateIds || []), ...addedPromptTemplateIds]),
            seatStatus,
            messages: [...(task.messages || []), message],
            voteStatus: { ...(task.voteStatus || {}), submitted: [], revealed: false },
            updatedAt: '刚刚',
            logs: appendLog(task, { time: action.time, source: 'boss', tone: 'info', text: `add_requirement round=${round} history_preserved=true` }),
          }
        }),
      }
    }

    case 'REVEAL_VOTING': {
      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.taskId || task.status !== 'VOTING') return task
          return {
            ...task,
            status: 'PENDING_APPROVAL',
            stage: 6,
            updatedAt: '刚刚',
            voteStatus: {
              submitted: [...task.employeeIds],
              total: task.employeeIds.length,
              revealed: true,
              revealedAt: action.time,
            },
            logs: appendLog(task, { time: action.time, source: 'orchestrator', tone: 'ok', text: `voting=sealed(${task.employeeIds.length}/${task.employeeIds.length}) revealed=true` }),
          }
        }),
      }
    }

    case 'APPROVE': {
      const current = state.tasks.find((task) => task.id === action.taskId)
      if (!current) return state
      const proposal = (current.proposals || []).find((item) => item.id === action.proposalId)
      if (!proposal) return state
      if (current.approval?.status === 'approved' && current.approval.proposalId === proposal.id) return state
      return {
        ...state,
        archivedCount: current.status === 'APPROVED' ? state.archivedCount : state.archivedCount + 1,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.taskId) return task
          return {
            ...task,
            status: 'APPROVED',
            stage: 6,
            updatedAt: '刚刚',
            approval: {
              proposalId: proposal.id,
              proposalTitle: proposal.title,
              status: 'approved',
              note: (action.note || '').trim(),
              approvedAt: action.time,
            },
            logs: appendLog(task, { time: action.time, source: 'boss', tone: 'ok', text: `approval approved proposal=${proposal.id} execution_locked=true` }),
          }
        }),
      }
    }

    case 'FINAL_OUTCOME': {
      return {
        ...state,
        tasks: state.tasks.map((task) => (
          task.id === action.taskId
            ? { ...task, finalOutcome: action.finalOutcome, updatedAt: '刚刚' }
            : task
        )),
      }
    }

    case 'REOPEN_TASK': {
      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.taskId) return task
          const round = Math.max(1, (task.currentRound || 0) + 1)
          const message = {
            id: nextMessageId(task),
            employeeId: 'boss',
            stage: 'debate',
            round,
            type: 'boss',
            time: action.time,
            content: `老板打回，要求重新讨论：${action.reason || '请针对当前方案的主要风险重新论证并收敛。'}`,
          }
          return {
            ...task,
            status: 'DISCUSSING',
            stage: 3,
            currentRound: round,
            maxRounds: Math.max(task.maxRounds, round),
            pausedFrom: undefined,
            approval: null,
            messages: [...(task.messages || []), message],
            voteStatus: { ...(task.voteStatus || {}), submitted: [], revealed: false },
            updatedAt: '刚刚',
            logs: appendLog(task, { time: action.time, source: 'boss', tone: 'warn', text: `reopen_round=${round} previous_proposals_preserved=true` }),
          }
        }),
      }
    }

    case 'CANCEL_TASK': {
      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.taskId || ['APPROVED', 'CANCELLED'].includes(task.status)) return task
          return {
            ...task,
            status: 'CANCELLED',
            pausedFrom: undefined,
            updatedAt: '刚刚',
            logs: appendLog(task, { time: action.time, source: 'boss', tone: 'warn', text: 'task_cancelled history_preserved=true' }),
          }
        }),
      }
    }

    case 'TOGGLE_EMPLOYEE':
      return {
        ...state,
        employees: state.employees.map((employee) =>
          employee.id === action.id ? { ...employee, enabled: !employee.enabled } : employee,
        ),
      }

    case 'SAVE_EMPLOYEE': {
      const exists = state.employees.some((employee) => employee.id === action.employee.id)
      return {
        ...state,
        employees: exists
          ? state.employees.map((employee) => (employee.id === action.employee.id ? { ...employee, ...action.employee } : employee))
          : [...state.employees, action.employee],
      }
    }

    case 'DELETE_EMPLOYEE':
      return { ...state, employees: state.employees.filter((employee) => employee.id !== action.id) }

    default:
      return state
  }
}

export function AppProvider({ children, embedded = false }) {
  const remote = Boolean(embedded)
  const [mockData, dispatch] = useReducer(reducer, initialData)
  const [remoteData, setRemoteData] = useState({
    employees: [], tasks: [], archivedCount: 0, defaultModel: null, companyRules: null,
  })
  const [remoteLoading, setRemoteLoading] = useState(remote)
  const [page, setPage] = useState('dashboard')
  const [activeTaskId, setActiveTaskId] = useState(remote ? '' : 'task-ledger')
  const [selectedProposalId, setSelectedProposalId] = useState(remote ? null : 'prop-light')
  const [proposalTab, setProposalTab] = useState('overview')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(Boolean(embedded))
  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)
  const remoteDataRef = useRef(remoteData)
  const remoteInitialErrorRef = useRef(false)
  remoteDataRef.current = remoteData
  const data = remote ? remoteData : mockData

  const showToast = useCallback((message, tone = 'default') => {
    setToast({ id: Date.now(), message, tone })
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 2800)
  }, [])

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
  }, [])

  const refreshRemote = useCallback(async () => {
    const state = await apiGet('/state')
    const employees = (Array.isArray(state.employees) ? state.employees : []).map(adaptEmployee)
    const cached = new Map((remoteDataRef.current.tasks || []).map((task) => [task.id, task]))
    const summaries = Array.isArray(state.tasks) ? state.tasks : []
    const tasks = (
      await Promise.all(
        summaries.map(async (summary) => {
          const cachedTask = cached.get(summary.id)
          if (cachedTask && cachedTask._hostUpdatedAt === summary.updatedAt) return cachedTask
          try {
            const detail = await apiGet(`/task?id=${encodeURIComponent(summary.id)}`)
            const adapted = adaptTask(detail.task)
            return adapted ? { ...adapted, _hostUpdatedAt: summary.updatedAt } : cachedTask || null
          } catch {
            return cachedTask || null
          }
        }),
      )
    ).filter(Boolean)
    setRemoteData((prev) => ({
      employees,
      tasks,
      archivedCount: Number(state.counts?.approved) || 0,
      defaultModel: state.defaultModel || prev.defaultModel || null,
      companyRules: state.companyRules || prev.companyRules || null,
    }))
    setRemoteLoading(false)
    return { state, employees, tasks }
  }, [])

  useEffect(() => {
    if (!remote) return undefined
    let cancelled = false
    let timer = null
    const tick = async () => {
      try {
        await refreshRemote()
      } catch (error) {
        if (!cancelled) {
          setRemoteLoading(false)
          if (!remoteInitialErrorRef.current) {
            remoteInitialErrorRef.current = true
            showToast(`加载插件数据失败：${error.message}`, 'error')
          }
        }
      } finally {
        if (!cancelled) timer = setTimeout(tick, 2200)
      }
    }
    tick()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [remote, refreshRemote, showToast])

  useEffect(() => {
    if (!remote) return
    if (!data.tasks.length) {
      if (activeTaskId) setActiveTaskId('')
      return
    }
    if (!data.tasks.some((task) => task.id === activeTaskId)) {
      setActiveTaskId(data.tasks[0].id)
    }
  }, [remote, data.tasks, activeTaskId])

  const activeTask = useMemo(
    () => data.tasks.find((task) => task.id === activeTaskId) || data.tasks[0] || null,
    [data.tasks, activeTaskId],
  )
  const selectedProposal = useMemo(() => {
    const list = activeTask?.proposals || []
    return list.find((proposal) => proposal.id === selectedProposalId) || list[0] || null
  }, [activeTask, selectedProposalId])

  useEffect(() => {
    if (!activeTask) return
    const list = activeTask.proposals || []
    if (!list.length) {
      if (selectedProposalId !== null) setSelectedProposalId(null)
      return
    }
    if (!list.some((proposal) => proposal.id === selectedProposalId)) {
      setSelectedProposalId(bestProposalId(activeTask) || list[0].id)
    }
  }, [activeTask, selectedProposalId])

  // 新任务的 Mock 流转：独立分析 2.2 秒后自动完成并公开初始观点。
  useEffect(() => {
    if (remote) return undefined
    const pending = data.tasks.filter((task) => task.status === 'ANALYZING' && task.autoMock)
    if (!pending.length) return undefined
    const timers = pending.map((task) =>
      setTimeout(() => {
        dispatch({ type: 'COMPLETE_ANALYSIS', taskId: task.id, time: nowTime() })
      }, 2200),
    )
    return () => timers.forEach((timer) => clearTimeout(timer))
  }, [data.tasks, remote])

  const goToPage = useCallback((nextPage) => setPage(nextPage), [])

  const openTask = useCallback((taskId, nextPage = 'roundtable', options = {}) => {
    const task = data.tasks.find((item) => item.id === taskId)
    if (!task) return
    setActiveTaskId(taskId)
    setSelectedProposalId(options.proposalId || bestProposalId(task))
    setProposalTab(options.proposalTab || 'overview')
    setPage(nextPage)
  }, [data.tasks])

  const switchTask = useCallback((taskId) => {
    const task = data.tasks.find((item) => item.id === taskId)
    if (!task) return
    setActiveTaskId(taskId)
    setSelectedProposalId(bestProposalId(task))
    setProposalTab('overview')
    showToast(`已切换当前圆桌：${task.title}`, 'info')
  }, [data.tasks, showToast])

  const patchRemoteTask = useCallback((hostTask) => {
    const adapted = adaptTask(hostTask)
    if (!adapted) return null
    const next = { ...adapted, _hostUpdatedAt: hostTask.updatedAt || '' }
    setRemoteData((prev) => {
      const exists = prev.tasks.some((task) => task.id === next.id)
      return {
        ...prev,
        tasks: exists ? prev.tasks.map((task) => (task.id === next.id ? next : task)) : [next, ...prev.tasks],
      }
    })
    return next
  }, [])

  const createTask = useCallback(async (form) => {
    const selected = data.employees.filter((employee) => form.employeeIds.includes(employee.id))
    if (!selected.length) return null
    if (remote) {
      if (selected.length < 2) {
        showToast('至少选择 2 名启用的参与员工', 'error')
        return null
      }
      try {
        const response = await apiPost('/task', {
          title: (form.title || '').trim() || undefined,
          requirement: (form.requirement || '').trim(),
          employeeIds: selected.map((employee) => employee.id),
          maxRounds: Number(form.maxRounds) || 3,
          minProposals: Number(form.minProposals) || 2,
          promptTemplateIds: normalizePromptTemplateIds(form.promptTemplateIds),
        })
        const created = patchRemoteTask(response.task)
        const id = created?.id || response.taskId
        setActiveTaskId(id)
        setSelectedProposalId(null)
        setProposalTab('overview')
        setPage('roundtable')
        showToast(`已创建任务，${selected.length} 名员工开始独立分析`, 'info')
        refreshRemote().catch(() => {})
        return id
      } catch (error) {
        showToast(`创建任务失败：${error.message}`, 'error')
        return null
      }
    }
    const id = `task-${Date.now().toString(36)}`
    const time = nowTime()
    const requirement = form.requirement.trim()
    const task = {
      id,
      title: form.title.trim() || `${clip(requirement, 26)} · 决策方案`,
      requirement,
      status: 'ANALYZING',
      stage: 1,
      currentRound: 0,
      maxRounds: Number(form.maxRounds) || 3,
      minProposals: Number(form.minProposals) || 2,
      enforceIndependentAnalysis: Boolean(form.enforceIndependentAnalysis),
      promptTemplateIds: normalizePromptTemplateIds(form.promptTemplateIds),
      employeeIds: selected.map((employee) => employee.id),
      createdAt: '刚刚',
      updatedAt: '刚刚',
      seatStatus: Object.fromEntries(
        selected.map((employee) => [employee.id, { state: 'thinking', label: '独立思考中…', stance: '正在隔离上下文中分析需求' }]),
      ),
      positionMatrix: [],
      conflicts: [],
      messages: [],
      proposals: [],
      ballots: [],
      voteStatus: { submitted: [], total: 0, revealed: false },
      approval: null,
      autoMock: true,
      logs: [{ time, source: 'orchestrator', tone: 'info', text: `task=${id} created stage=ANALYZING isolated_agents=${selected.length}` }],
    }
    dispatch({ type: 'CREATE_TASK', task })
    setActiveTaskId(id)
    setSelectedProposalId(null)
    setProposalTab('overview')
    setPage('roundtable')
    showToast(`已创建任务，${selected.length} 名员工开始独立分析`, 'info')
    return id
  }, [remote, data.employees, showToast, patchRemoteTask, refreshRemote])

  const togglePause = useCallback(async (taskId) => {
    const task = data.tasks.find((item) => item.id === taskId)
    if (remote) {
      if (!task) return false
      const action = task.status === 'PAUSED' ? 'resume' : 'pause'
      try {
        const response = await apiPost('/task/control', { taskId, action })
        patchRemoteTask(response.task)
        showToast(action === 'resume' ? '讨论已继续' : '讨论已暂停，当前上下文与消息已保留', 'info')
        refreshRemote().catch(() => {})
        return true
      } catch (error) {
        showToast(`操作失败：${error.message}`, 'error')
        return false
      }
    }
    dispatch({ type: 'TOGGLE_PAUSE', taskId, time: nowTime() })
    if (task?.status === 'PAUSED') showToast('讨论已继续', 'info')
    else if (task) showToast('讨论已暂停，当前上下文与消息已保留', 'info')
    return true
  }, [remote, data.tasks, showToast, patchRemoteTask, refreshRemote])

  const addRequirement = useCallback(async (taskId, text, options = {}) => {
    const value = (text || '').trim()
    if (!value) {
      showToast('请输入补充要求后再发送', 'error')
      return false
    }
    const task = data.tasks.find((item) => item.id === taskId)
    if (!task || ['APPROVED', 'CANCELLED'].includes(task.status)) {
      showToast('已批准的任务不可直接追加需求，请先新建任务', 'error')
      return false
    }
    const nextRound = Math.max(1, (task.currentRound || 0) + 1)
    const promptTemplateIds = normalizePromptTemplateIds(options?.promptTemplateIds)
    const directionHint = promptTemplateIds.length ? `，并追加 ${promptTemplateIds.length} 个讨论方向` : ''
    if (remote) {
      try {
        const response = await apiPost('/task/control', {
          taskId,
          action: 'addRequirement',
          text: value,
          promptTemplateIds,
        })
        patchRemoteTask(response.task)
        showToast(`已追加要求${directionHint}并开启新一轮讨论（不覆盖历史记录）`, 'info')
        refreshRemote().catch(() => {})
        return true
      } catch (error) {
        showToast(`追加要求失败：${error.message}`, 'error')
        return false
      }
    }
    dispatch({ type: 'ADD_REQUIREMENT', taskId, text: value, promptTemplateIds, time: nowTime() })
    showToast(`已追加要求${directionHint}并开启第 ${nextRound} 轮讨论（不覆盖历史记录）`, 'info')
    return true
  }, [remote, data.tasks, showToast, patchRemoteTask, refreshRemote])

  const approveProposal = useCallback(async (taskId, proposalId, note) => {
    const task = data.tasks.find((item) => item.id === taskId)
    const proposal = task?.proposals?.find((item) => item.id === proposalId)
    if (!task || !proposal) return false
    if (task.status !== 'PENDING_APPROVAL') {
      showToast('当前任务不在待审批状态', 'error')
      return false
    }
    if (!task.voteStatus?.revealed) {
      showToast('投票结果尚未揭晓，暂不可审批', 'error')
      return false
    }
    if (remote) {
      try {
        const response = await apiPost('/task/control', {
          taskId,
          action: 'approve',
          proposalId: proposal.sourceId || proposal.id,
          note: (note || '').trim(),
        })
        patchRemoteTask(response.task)
        showToast(`已批准「${proposal.title}」并锁定执行计划`, 'success')
        refreshRemote().catch(() => {})
        return true
      } catch (error) {
        showToast(`审批失败：${error.message}`, 'error')
        return false
      }
    }
    dispatch({ type: 'APPROVE', taskId, proposalId, note, time: nowTime() })
    showToast(`已批准「${proposal.title}」并锁定执行计划`, 'success')
    return true
  }, [remote, data.tasks, showToast, patchRemoteTask, refreshRemote])

  const saveFinalOutcome = useCallback(async (taskId, payload) => {
    const task = data.tasks.find((item) => item.id === taskId)
    if (!task) return false
    const actualResults = (payload?.actualResults || '').trim()
    if (!actualResults) {
      showToast('请填写实际结果', 'error')
      return false
    }
    const outcome = {
      actualResults,
      lessons: (payload?.lessons || '').trim(),
      bossEvaluation: (payload?.bossEvaluation || '').trim(),
      evaluatedAt: payload?.evaluatedAt || new Date().toISOString(),
    }
    if (remote) {
      try {
        const response = await apiPost('/task/final-outcome', { taskId, ...outcome })
        patchRemoteTask(response.task)
        showToast('最终结果已保存', 'success')
        refreshRemote().catch(() => {})
        return true
      } catch (error) {
        showToast(`保存最终结果失败：${error.message}`, 'error')
        return false
      }
    }
    dispatch({
      type: 'FINAL_OUTCOME',
      taskId,
      finalOutcome: { status: 'completed', ...outcome },
    })
    showToast('最终结果已保存', 'success')
    return true
  }, [remote, data.tasks, showToast, patchRemoteTask, refreshRemote])

  const listEmployeeExperiences = useCallback(async (employeeId) => {
    if (!remote || !employeeId) return []
    try {
      const response = await apiGet(`/employee/experiences?id=${encodeURIComponent(employeeId)}`)
      return Array.isArray(response.experiences) ? response.experiences : []
    } catch (error) {
      showToast(`加载员工经验失败：${error.message}`, 'error')
      return []
    }
  }, [remote, showToast])

  const reviewEmployeeExperience = useCallback(async (experienceId, confirmed) => {
    if (!remote) {
      showToast('仅真实任务数据支持复盘确认', 'info')
      return null
    }
    try {
      const response = await apiPost('/employee/experiences/review', { id: experienceId, confirmed })
      showToast(confirmed ? '经验已复盘确认，可进入后续任务提示' : '经验已标记为未确认，不进入任务提示', 'success')
      return response.experience || null
    } catch (error) {
      showToast(`更新经验状态失败：${error.message}`, 'error')
      return null
    }
  }, [remote, showToast])

  const updateEmployeeExperience = useCallback(async (experienceId, payload) => {
    if (!remote) {
      showToast('仅真实任务数据支持修改经验', 'info')
      return null
    }
    try {
      const response = await apiPost('/employee/experiences/update', { id: experienceId, ...payload })
      showToast('经验内容已保存，需重新复盘确认', 'success')
      return response.experience || null
    } catch (error) {
      showToast(`修改经验失败：${error.message}`, 'error')
      return null
    }
  }, [remote, showToast])

  const expireEmployeeExperience = useCallback(async (experienceId) => {
    if (!remote) {
      showToast('仅真实任务数据支持过期操作', 'info')
      return null
    }
    try {
      const response = await apiPost('/employee/experiences/expire', { id: experienceId })
      showToast('经验已标记为过期，不再注入后续任务提示', 'info')
      return response.experience || null
    } catch (error) {
      showToast(`标记过期失败：${error.message}`, 'error')
      return null
    }
  }, [remote, showToast])

  const reopenTask = useCallback(async (taskId, reason) => {
    const task = data.tasks.find((item) => item.id === taskId)
    if (!task) return false
    if (remote) {
      try {
        const response = await apiPost('/task/control', { taskId, action: 'rediscuss' })
        patchRemoteTask(response.task)
        setPage('roundtable')
        showToast('已打回重新讨论，并开启新一轮（历史记录已保留）', 'info')
        refreshRemote().catch(() => {})
        return true
      } catch (error) {
        showToast(`打回失败：${error.message}`, 'error')
        return false
      }
    }
    dispatch({ type: 'REOPEN_TASK', taskId, reason, time: nowTime() })
    setPage('roundtable')
    showToast('已打回重新讨论，并开启新一轮（历史记录已保留）', 'info')
    return true
  }, [remote, data.tasks, showToast, patchRemoteTask, refreshRemote])

  const revealVoting = useCallback((taskId) => {
    if (remote) {
      showToast('真实任务的投票由员工独立提交，全部提交后自动统一揭晓', 'info')
      return
    }
    const task = data.tasks.find((item) => item.id === taskId)
    if (!task || task.status !== 'VOTING') return
    dispatch({ type: 'REVEAL_VOTING', taskId, time: nowTime() })
    const top = bestProposalId({ ...task, voteStatus: { ...(task.voteStatus || {}), revealed: true } })
    if (top) setSelectedProposalId(top)
    showToast('选票已全部提交并揭晓，排名结果已锁定', 'success')
  }, [remote, data.tasks, showToast])

  const toggleEmployee = useCallback(async (id) => {
    const employee = data.employees.find((item) => item.id === id)
    if (remote) {
      if (!employee) return false
      try {
        await apiPost('/employee', employeeToHost(
          { ...employee, enabled: !employee.enabled },
          remoteData.defaultModel?.provider || '',
        ))
        await refreshRemote()
        showToast(`${employee.name} 已${employee.enabled ? '停用' : '启用'}`, 'info')
        return true
      } catch (error) {
        showToast(`更新失败：${error.message}`, 'error')
        return false
      }
    }
    dispatch({ type: 'TOGGLE_EMPLOYEE', id })
    if (employee) showToast(`${employee.name} 已${employee.enabled ? '停用' : '启用'}`, 'info')
    return true
  }, [remote, data.employees, remoteData.defaultModel, showToast, refreshRemote])

  const saveEmployee = useCallback(async (employee) => {
    const isNew = !employee.id
    if (remote) {
      try {
        const response = await apiPost('/employee', employeeToHost(employee, remoteData.defaultModel?.provider || ''))
        await refreshRemote()
        const saved = { ...employee, id: response.employee?.id || employee.id }
        showToast(isNew ? `已招募新 AI 员工 ${saved.name}` : `已保存 ${saved.name} 的档案与 AGENTS 规则`, 'success')
        return saved
      } catch (error) {
        showToast(`保存失败：${error.message}`, 'error')
        return null
      }
    }
    const payload = { ...employee, id: employee.id || `emp-${Date.now().toString(36)}` }
    dispatch({ type: 'SAVE_EMPLOYEE', employee: payload })
    showToast(isNew ? `已招募新 AI 员工 ${payload.name}` : `已保存 ${payload.name} 的档案与 AGENTS 规则`, 'success')
    return payload
  }, [remote, remoteData.defaultModel, showToast, refreshRemote])

  const deleteEmployee = useCallback(async (id) => {
    const employee = data.employees.find((item) => item.id === id)
    if (remote) {
      try {
        await apiPost('/employee/delete', { id })
        await refreshRemote()
        showToast(`已删除员工${employee ? ` ${employee.name}` : ''}（历史任务快照不受影响）`, 'info')
        return true
      } catch (error) {
        showToast(`删除失败：${error.message}`, 'error')
        return false
      }
    }
    dispatch({ type: 'DELETE_EMPLOYEE', id })
    showToast(`已删除员工${employee ? ` ${employee.name}` : ''}（历史任务快照不受影响）`, 'info')
    return true
  }, [remote, data.employees, showToast, refreshRemote])

  const retryTask = useCallback(async (taskId) => {
    if (!remote) {
      showToast('仅真实任务支持断点重试', 'info')
      return false
    }
    try {
      const response = await apiPost('/task/control', { taskId, action: 'retry' })
      patchRemoteTask(response.task)
      showToast('已从断点重试，已有检查点与消息均已保留', 'info')
      refreshRemote().catch(() => {})
      return true
    } catch (error) {
      showToast(`重试失败：${error.message}`, 'error')
      return false
    }
  }, [remote, showToast, patchRemoteTask, refreshRemote])

  const cancelTask = useCallback(async (taskId) => {
    const task = data.tasks.find((item) => item.id === taskId)
    if (!task || ['APPROVED', 'CANCELLED'].includes(task.status)) {
      showToast('当前任务状态不可取消', 'error')
      return false
    }
    if (remote) {
      try {
        const response = await apiPost('/task/control', { taskId, action: 'cancel' })
        patchRemoteTask(response.task)
        showToast('任务已取消，历史记录与检查点已保留', 'info')
        refreshRemote().catch(() => {})
        return true
      } catch (error) {
        showToast(`取消失败：${error.message}`, 'error')
        return false
      }
    }
    dispatch({ type: 'CANCEL_TASK', taskId, time: nowTime() })
    showToast('任务已取消，历史记录与检查点已保留', 'info')
    return true
  }, [remote, data.tasks, showToast, patchRemoteTask, refreshRemote])

  const archiveTask = useCallback(async (taskId) => {
    if (!remote) {
      showToast('仅真实任务支持归档', 'info')
      return false
    }
    try {
      const response = await apiPost('/task/archive', { taskId })
      patchRemoteTask(response.task)
      showToast('任务已归档，历史记录完整保留', 'info')
      refreshRemote().catch(() => {})
      return true
    } catch (error) {
      showToast(`归档失败：${error.message}`, 'error')
      return false
    }
  }, [remote, showToast, patchRemoteTask, refreshRemote])

  const unarchiveTask = useCallback(async (taskId) => {
    if (!remote) {
      showToast('仅真实任务支持取消归档', 'info')
      return false
    }
    try {
      const response = await apiPost('/task/unarchive', { taskId })
      patchRemoteTask(response.task)
      showToast('任务已取消归档，恢复到正常工作区', 'info')
      refreshRemote().catch(() => {})
      return true
    } catch (error) {
      showToast(`取消归档失败：${error.message}`, 'error')
      return false
    }
  }, [remote, showToast, patchRemoteTask, refreshRemote])

  const getTaskDeleteCheck = useCallback(async (taskId) => {
    if (!remote) {
      showToast('仅真实任务支持删除检查', 'info')
      return null
    }
    try {
      return await apiGet(`/task/delete-check?id=${encodeURIComponent(taskId)}`)
    } catch (error) {
      showToast(`删除检查失败：${error.message}`, 'error')
      return null
    }
  }, [remote, showToast])

  const deleteTask = useCallback(async (taskId) => {
    if (!remote) {
      showToast('仅真实任务支持删除', 'info')
      return false
    }
    try {
      await apiPost('/task/delete', { taskId })
      setRemoteData((prev) => ({ ...prev, tasks: prev.tasks.filter((task) => task.id !== taskId) }))
      if (activeTaskId === taskId) setActiveTaskId('')
      showToast('任务已删除', 'success')
      refreshRemote().catch(() => {})
      return true
    } catch (error) {
      showToast(`删除失败：${error.message}`, 'error')
      return false
    }
  }, [remote, activeTaskId, showToast, refreshRemote])

  const value = useMemo(() => ({
    ...data,
    page,
    activeTaskId,
    activeTask,
    selectedProposalId: selectedProposal?.id || null,
    selectedProposal,
    proposalTab,
    sidebarCollapsed,
    toast,
    remote,
    remoteLoading,
    setProposalTab,
    setSelectedProposalId,
    setSidebarCollapsed,
    goToPage,
    openTask,
    switchTask,
    createTask,
    togglePause,
    addRequirement,
    approveProposal,
    saveFinalOutcome,
    listEmployeeExperiences,
    reviewEmployeeExperience,
    updateEmployeeExperience,
    expireEmployeeExperience,
    reopenTask,
    revealVoting,
    toggleEmployee,
    saveEmployee,
    deleteEmployee,
    retryTask,
    cancelTask,
    archiveTask,
    unarchiveTask,
    getTaskDeleteCheck,
    deleteTask,
    showToast,
  }), [
    data, page, activeTaskId, activeTask, selectedProposal, proposalTab, sidebarCollapsed, toast, remote, remoteLoading,
    goToPage, openTask, switchTask, createTask, togglePause, addRequirement, approveProposal,
    saveFinalOutcome, listEmployeeExperiences, reviewEmployeeExperience,
    updateEmployeeExperience,
    expireEmployeeExperience,
    reopenTask, revealVoting, toggleEmployee, saveEmployee, deleteEmployee, retryTask, cancelTask, showToast,
    archiveTask, unarchiveTask, getTaskDeleteCheck, deleteTask,
  ])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp must be used inside AppProvider')
  return context
}
