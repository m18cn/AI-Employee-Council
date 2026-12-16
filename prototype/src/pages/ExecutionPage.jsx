import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft, CheckCircle2, CircleAlert, ClipboardCheck, Clock, GitBranch, History, ListChecks, Play, RefreshCw, X,
} from 'lucide-react'
import Button from '../components/ui/Button.jsx'
import Pill from '../components/ui/Pill.jsx'
import { cn } from '../lib/cn.js'
import { apiGet, apiPost } from '../lib/remote.js'
import { useApp } from '../state/AppContext.jsx'

const STATUS_META = {
  NOT_STARTED: { label: '待开始', tone: 'neutral' },
  IN_PROGRESS: { label: '进行中', tone: 'analysis' },
  BLOCKED: { label: '已阻塞', tone: 'revised' },
  COMPLETED: { label: '已完成', tone: 'approved' },
  CANCELLED: { label: '已取消', tone: 'neutral' },
}

const TABS = [
  { id: 'overview', label: '项目概览' },
  { id: 'tasks', label: '阶段与任务' },
  { id: 'dependencies', label: '依赖关系' },
  { id: 'changes', label: '变更记录' },
  { id: 'review', label: '验收与复盘' },
]

function statusMeta(status, label) {
  const meta = STATUS_META[status] || { label: label || status || '待开始', tone: 'neutral' }
  return label ? { ...meta, label } : meta
}

function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleString('zh-CN', { hour12: false })
}

function toLocalInput(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (number) => String(number).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function toIsoOrNull(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function splitList(value) {
  return [...new Set(String(value || '').split(/[\n,，;；]+/).map((item) => item.trim()).filter(Boolean))]
}

function executionTasks(execution) {
  return (execution?.stages || []).flatMap((stage) => (stage.tasks || []).map((task) => ({
    ...task,
    stageId: stage.id,
    stageName: stage.name,
  })))
}

function projectMeta(project) {
  const execution = project.execution || {}
  const stages = execution.stages || []
  const tasks = executionTasks(execution)
  const completedTasks = tasks.filter((task) => task.status === 'COMPLETED').length
  const blockedTasks = tasks.filter((task) => task.status === 'BLOCKED').length
  const currentStage = stages.find((stage) => !['COMPLETED', 'CANCELLED'].includes(stage.status)) || stages[stages.length - 1] || null
  const owner = stages.find((stage) => stage.owner)?.owner || '待指定'
  const cancelled = project.taskStatus === 'CANCELLED'
  const status = cancelled ? 'CANCELLED' : execution.status || 'NOT_STARTED'
  return { stages, tasks, completedTasks, blockedTasks, currentStage, owner, status, cancelled }
}

function EmptyState({ children }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-white px-6 py-12 text-center text-xs leading-6 text-ink-subtle">
      {children}
    </div>
  )
}

export default function ExecutionPage() {
  const { remote, activeTaskId, goToPage, showToast } = useApp()
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [selectedTaskId, setSelectedTaskId] = useState('')
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [tab, setTab] = useState('overview')
  const [taskDraftItem, setTaskDraftItem] = useState(null)
  const [taskDraft, setTaskDraft] = useState(null)
  const [savingTask, setSavingTask] = useState(false)
  const [outcomeEditing, setOutcomeEditing] = useState(false)
  const [outcomeSaving, setOutcomeSaving] = useState(false)
  const [outcomeDraft, setOutcomeDraft] = useState({
    actualResults: '', lessons: '', bossEvaluation: '', evaluatedAt: '',
  })

  async function loadProjects() {
    if (!remote) return []
    setLoading(true)
    setError('')
    try {
      const response = await apiGet('/execution')
      const list = Array.isArray(response.executions) ? response.executions : []
      setProjects(list)
      return list
    } catch (requestError) {
      setError(requestError.message)
      return []
    } finally {
      setLoading(false)
    }
  }

  async function loadDetail(taskId) {
    if (!remote || !taskId) return null
    setDetailLoading(true)
    setError('')
    try {
      const [executionResponse, taskResponse] = await Promise.all([
        apiGet(`/execution?taskId=${encodeURIComponent(taskId)}`),
        apiGet(`/task?id=${encodeURIComponent(taskId)}`),
      ])
      const next = {
        execution: executionResponse.execution,
        changes: Array.isArray(executionResponse.changes) ? executionResponse.changes : [],
        task: taskResponse.task,
      }
      setDetail(next)
      return next
    } catch (requestError) {
      setError(requestError.message)
      setDetail(null)
      return null
    } finally {
      setDetailLoading(false)
    }
  }

  useEffect(() => {
    if (!remote) return undefined
    loadProjects().then((list) => {
      if (!selectedTaskId && activeTaskId && list.some((project) => project.taskId === activeTaskId)) {
        setSelectedTaskId(activeTaskId)
      }
    })
    return undefined
    // 仅在进入页面或任务切换时初始化；后续操作由按钮显式刷新。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote, activeTaskId])

  useEffect(() => {
    if (!remote || !selectedTaskId) {
      setDetail(null)
      return
    }
    setTab('overview')
    setTaskDraftItem(null)
    setOutcomeEditing(false)
    loadDetail(selectedTaskId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote, selectedTaskId])

  const stats = useMemo(() => ({
    projects: projects.length,
    active: projects.filter((project) => {
      const meta = projectMeta(project)
      return !meta.cancelled && ['IN_PROGRESS', 'BLOCKED'].includes(meta.status)
    }).length,
    completedTasks: projects.reduce((total, project) => total + projectMeta(project).completedTasks, 0),
    blockedTasks: projects.reduce((total, project) => total + projectMeta(project).blockedTasks, 0),
  }), [projects])

  const openProject = (taskId) => {
    setSelectedTaskId(taskId)
    setTab('overview')
    setTaskDraftItem(null)
    setOutcomeEditing(false)
  }

  const refreshAll = async () => {
    const list = await loadProjects()
    if (selectedTaskId && list.some((project) => project.taskId === selectedTaskId)) {
      await loadDetail(selectedTaskId)
    } else if (selectedTaskId) {
      setSelectedTaskId('')
      setDetail(null)
    }
  }

  const startProject = async () => {
    if (!detail?.task?.id) return
    try {
      await apiPost('/execution/start', { taskId: detail.task.id })
      await refreshAll()
      showToast('项目已开始执行', 'success')
    } catch (requestError) {
      showToast(`开始执行失败：${requestError.message}`, 'error')
    }
  }

  const openTaskDraft = (task, stageId) => {
    setTaskDraftItem({ ...task, stageId })
    setTaskDraft({
      status: task.status || 'NOT_STARTED',
      owner: task.owner || '',
      progress: String(task.progress ?? 0),
      plannedStart: toLocalInput(task.plannedStart),
      plannedEnd: toLocalInput(task.plannedEnd),
      dependsOn: (task.dependsOn || []).join(', '),
      blockers: (task.blockers || []).join('\n'),
      acceptance: task.acceptance || '',
      reason: '',
    })
  }

  const saveTask = async (overrides = {}, reasonOverride = '') => {
    if (!detail?.task?.id || !taskDraftItem || !taskDraft) return
    setSavingTask(true)
    try {
      const changes = {
        status: overrides.status ?? taskDraft.status,
        owner: taskDraft.owner.trim(),
        progress: Number(taskDraft.progress) || 0,
        plannedStart: toIsoOrNull(taskDraft.plannedStart),
        plannedEnd: toIsoOrNull(taskDraft.plannedEnd),
        dependsOn: splitList(taskDraft.dependsOn),
        blockers: splitList(taskDraft.blockers),
        acceptance: taskDraft.acceptance.trim(),
        ...overrides,
      }
      await apiPost('/execution/update', {
        taskId: detail.task.id,
        stageId: taskDraftItem.stageId,
        executionTaskId: taskDraftItem.id,
        reason: reasonOverride || taskDraft.reason.trim() || '执行管理更新任务',
        actor: '老板',
        changes,
      })
      const nextDetail = await loadDetail(detail.task.id)
      const updatedTask = executionTasks(nextDetail?.execution).find((task) => task.id === taskDraftItem.id)
      if (updatedTask) openTaskDraft(updatedTask, updatedTask.stageId)
      await loadProjects()
      showToast('任务已更新', 'success')
    } catch (requestError) {
      showToast(`更新任务失败：${requestError.message}`, 'error')
    } finally {
      setSavingTask(false)
    }
  }

  const openOutcomeEditor = () => {
    const outcome = detail?.task?.decisionRecord?.finalOutcome || {}
    setOutcomeDraft({
      actualResults: outcome.actualResults || '',
      lessons: outcome.lessons || '',
      bossEvaluation: outcome.bossEvaluation || '',
      evaluatedAt: toLocalInput(outcome.evaluatedAt),
    })
    setOutcomeEditing(true)
  }

  const saveOutcome = async () => {
    if (!detail?.task?.id) return
    if (!outcomeDraft.actualResults.trim()) {
      showToast('请填写实际成果', 'error')
      return
    }
    setOutcomeSaving(true)
    try {
      const evaluatedAt = outcomeDraft.evaluatedAt ? toIsoOrNull(outcomeDraft.evaluatedAt) : new Date().toISOString()
      await apiPost('/task/final-outcome', {
        taskId: detail.task.id,
        actualResults: outcomeDraft.actualResults.trim(),
        lessons: outcomeDraft.lessons.trim(),
        bossEvaluation: outcomeDraft.bossEvaluation.trim(),
        evaluatedAt: evaluatedAt || new Date().toISOString(),
      })
      await loadDetail(detail.task.id)
      await loadProjects()
      setOutcomeEditing(false)
      showToast('最终结果与复盘已保存', 'success')
    } catch (requestError) {
      showToast(`保存最终结果失败：${requestError.message}`, 'error')
    } finally {
      setOutcomeSaving(false)
    }
  }

  if (!remote) {
    return (
      <div className="mx-auto w-full max-w-[1500px] px-6 py-6">
        <h1 className="text-lg font-semibold tracking-tight text-ink">执行管理</h1>
        <p className="mt-1 text-xs text-ink-muted">执行管理使用真实任务与执行数据，请在 DSH 插件环境中查看。</p>
      </div>
    )
  }

  const detailExecution = detail?.execution
  const detailTask = detail?.task
  const detailMeta = detailExecution ? projectMeta({ execution: detailExecution, taskStatus: detailTask?.status }) : null
  const detailStages = detailExecution?.stages || []
  const allTasks = executionTasks(detailExecution)
  const outcome = detailTask?.decisionRecord?.finalOutcome || { status: 'pending', actualResults: '', lessons: '', bossEvaluation: '', evaluatedAt: null }
  const outcomeCompleted = outcome.status === 'completed'
  const canRecordOutcome = detailTask && !['CANCELLED', 'PENDING_APPROVAL', 'CREATED'].includes(detailTask.status)
  const outcomeStatusLabel = outcomeCompleted ? '已完成复盘' : '尚未录入'

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-5 px-6 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">执行管理</h1>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            管理已批准方案的执行项目、阶段、任务、依赖、阻塞、验收与最终复盘。
          </p>
        </div>
        <Button type="button" variant="secondary" size="md" onClick={refreshAll} disabled={loading || detailLoading}>
          <RefreshCw size={13} />
          刷新
        </Button>
      </div>

      {error ? <div className="rounded-xl border border-rose-200 bg-challenge-soft px-4 py-3 text-xs text-challenge" role="alert">{error}</div> : null}

      {!selectedTaskId ? (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="执行统计">
            {[
              { label: '执行项目总数', value: stats.projects, helper: '已批准并生成执行实体', tone: 'brand' },
              { label: '正在执行的项目', value: stats.active, helper: '进行中或已阻塞', tone: 'analysis' },
              { label: '已完成任务', value: stats.completedTasks, helper: '所有项目的已完成任务', tone: 'approved' },
              { label: '当前阻塞任务', value: stats.blockedTasks, helper: '需要老板解除阻塞', tone: 'revised' },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-line bg-white p-4 shadow-card">
                <div className="text-[11px] font-medium text-ink-subtle">{item.label}</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums text-ink">{item.value}</div>
                <div className="mt-1 text-[10.5px] text-ink-subtle">{item.helper}</div>
              </div>
            ))}
          </section>

          {loading ? (
            <div className="rounded-xl border border-line bg-white px-4 py-10 text-center text-xs text-ink-subtle">正在加载执行项目…</div>
          ) : projects.length ? (
            <div className="space-y-3">
              {projects.map((project) => {
                const meta = projectMeta(project)
                const status = statusMeta(meta.status)
                return (
                  <article key={project.taskId} className="rounded-xl border border-line bg-white p-4 shadow-card">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-ink">{project.title}</h3>
                          <Pill tone={status.tone}>{status.label}</Pill>
                        </div>
                        <p className="mt-1 text-[11px] text-ink-subtle">
                          来源方案：{project.execution?.proposalTitle || project.decision?.proposalTitle || '—'} · 负责人：{meta.owner}
                        </p>
                      </div>
                      <Button type="button" variant="primary" size="sm" onClick={() => openProject(project.taskId)}>查看项目</Button>
                    </div>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-brand" style={{ width: `${project.execution?.progress || 0}%` }} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-ink-subtle">
                      <span>总体进度：{project.execution?.progress || 0}%</span>
                      <span>当前阶段：{meta.currentStage?.name || '—'}</span>
                      <span>任务：{meta.completedTasks}/{meta.tasks.length}</span>
                      <span>阻塞任务：{meta.blockedTasks}</span>
                      <span>最后更新：{formatDateTime(project.taskUpdatedAt || project.execution?.updatedAt)}</span>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <EmptyState>
              尚无已批准并生成执行实体的项目。
              <div className="mt-3 flex justify-center">
                <Button type="button" variant="primary" size="sm" onClick={() => goToPage('proposals')}>前往方案与投票</Button>
              </div>
            </EmptyState>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => { setSelectedTaskId(''); setDetail(null) }}>
              <ArrowLeft size={13} />
              返回执行项目列表
            </Button>
            {detailTask ? <span className="text-[11px] text-ink-subtle">项目：{detailTask.title}</span> : null}
          </div>

          {detailLoading && !detail ? (
            <div className="rounded-xl border border-line bg-white px-4 py-10 text-center text-xs text-ink-subtle">正在加载项目详情…</div>
          ) : null}

          {detailExecution && detailTask ? (
            <>
              <section className="rounded-xl border border-line bg-white p-4 shadow-card">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-ink">{detailTask.title}</h2>
                      <Pill tone={statusMeta(detailMeta.status).tone}>{statusMeta(detailMeta.status).label}</Pill>
                    </div>
                    <p className="mt-1 max-w-3xl text-[11px] leading-5 text-ink-muted">{detailTask.requirement}</p>
                    <p className="mt-1 text-[10.5px] text-ink-subtle">
                      来源方案：{detailExecution.proposalTitle || detailTask.decision?.proposalTitle || '—'} · 项目负责人：{detailMeta.owner}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {detailExecution.status === 'NOT_STARTED' && detailTask.status === 'APPROVED' ? (
                      <Button type="button" variant="primary" size="sm" onClick={startProject}>
                        <Play size={13} />
                        开始执行
                      </Button>
                    ) : null}
                    <span className="font-mono text-[11px] text-ink-subtle">总体进度 {detailExecution.progress || 0}%</span>
                  </div>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-brand" style={{ width: `${detailExecution.progress || 0}%` }} />
                </div>
              </section>

              <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="执行项目详情视图">
                {TABS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === item.id}
                    onClick={() => setTab(item.id)}
                    className={cn(
                      'rounded-lg border px-3 py-1.5 text-[11.5px] font-medium transition-colors',
                      tab === item.id
                        ? 'border-brand/35 bg-brand-soft text-brand'
                        : 'border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink',
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {tab === 'overview' ? (
                <section className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {[
                    ['项目状态', statusMeta(detailMeta.status).label],
                    ['当前阶段', detailMeta.currentStage?.name || '—'],
                    ['总体进度', `${detailExecution.progress || 0}%`],
                    ['开始时间', formatDateTime(detailExecution.startedAt)],
                    ['计划完成时间', formatDateTime(detailMeta.tasks.map((task) => task.plannedEnd).filter(Boolean).sort().at(-1))],
                    ['实际完成时间', formatDateTime(detailExecution.completedAt)],
                    ['最后更新时间', formatDateTime(detailExecution.updatedAt)],
                    ['任务完成', `${detailMeta.completedTasks}/${detailMeta.tasks.length}`],
                    ['阻塞任务', String(detailMeta.blockedTasks)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl border border-line bg-white p-3">
                      <div className="text-[10px] font-medium text-ink-subtle">{label}</div>
                      <div className="mt-1 text-xs font-medium text-ink">{value}</div>
                    </div>
                  ))}
                  <div className="md:col-span-2 xl:col-span-3 rounded-xl border border-line bg-white p-4">
                    <div className="text-xs font-semibold text-ink">阶段进度</div>
                    <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                      {detailStages.map((stage) => {
                        const meta = statusMeta(stage.status)
                        const tasks = stage.tasks || []
                        const completed = tasks.filter((task) => task.status === 'COMPLETED').length
                        return (
                          <div key={stage.id} className="rounded-lg border border-line bg-slate-50/60 p-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11.5px] font-semibold text-ink">{stage.name}</span>
                              <Pill tone={meta.tone} className="text-[10px]">{meta.label}</Pill>
                            </div>
                            <div className="mt-1 text-[10px] text-ink-subtle">任务 {completed}/{tasks.length} · 进度 {stage.progress || 0}%</div>
                            <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-200">
                              <div className="h-full rounded-full bg-brand" style={{ width: `${stage.progress || 0}%` }} />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </section>
              ) : null}

              {tab === 'tasks' ? (
                <section className="space-y-4">
                  {detailStages.map((stage) => (
                    <div key={stage.id} className="rounded-xl border border-line bg-white p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-ink">{stage.name}</h3>
                        <Pill tone={statusMeta(stage.status).tone}>{statusMeta(stage.status).label}</Pill>
                        <span className="ml-auto font-mono text-[10px] text-ink-subtle">{stage.progress || 0}%</span>
                      </div>
                      <div className="mt-3 space-y-2">
                        {(stage.tasks || []).length ? stage.tasks.map((task) => {
                          const meta = statusMeta(task.status)
                          return (
                            <button
                              key={task.id}
                              type="button"
                              onClick={() => openTaskDraft(task, stage.id)}
                              className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-slate-50/50 px-3 py-2.5 text-left transition-colors hover:border-line-strong"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-[11.5px] font-medium text-ink">{task.title}</span>
                                  <Pill tone={meta.tone} className="text-[10px]">{meta.label}</Pill>
                                </div>
                                {task.description ? <div className="mt-1 text-[10px] leading-4 text-ink-subtle">{task.description}</div> : null}
                                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-ink-subtle">
                                  <span>负责人：{task.owner || '待指定'}</span>
                                  <span>进度：{task.progress || 0}%</span>
                                  <span>计划：{task.plannedStart ? formatDateTime(task.plannedStart) : '待排期'} → {task.plannedEnd ? formatDateTime(task.plannedEnd) : '待排期'}</span>
                                  {task.dependsOn?.length ? <span>依赖：{task.dependsOn.join('、')}</span> : null}
                                  {task.blockers?.length ? <span className="text-challenge">阻塞：{task.blockers.join('；')}</span> : null}
                                </div>
                                {task.acceptance ? <div className="mt-1 text-[10px] text-ink-subtle">验收：{task.acceptance}</div> : null}
                              </div>
                              <span className="shrink-0 text-[10px] font-medium text-brand">编辑任务</span>
                            </button>
                          )
                        }) : <div className="text-[11px] text-ink-subtle">该阶段尚未拆解任务。</div>}
                      </div>
                    </div>
                  ))}
                </section>
              ) : null}

              {tab === 'dependencies' ? (
                <section className="rounded-xl border border-line bg-white p-4">
                  <div className="flex items-center gap-2">
                    <GitBranch size={14} className="text-brand" />
                    <h3 className="text-sm font-semibold text-ink">任务依赖关系</h3>
                  </div>
                  <p className="mt-1 text-[10.5px] text-ink-subtle">依赖来源、目标、当前状态与阻塞原因均来自真实执行任务。</p>
                  <div className="mt-3 space-y-2">
                    {allTasks.some((task) => task.dependsOn?.length) ? allTasks.flatMap((task) => (task.dependsOn || []).map((dependencyId) => {
                      const source = allTasks.find((item) => item.id === dependencyId)
                      const sourceMeta = source ? statusMeta(source.status) : { label: '依赖缺失', tone: 'challenge' }
                      return (
                        <div key={`${task.id}-${dependencyId}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-slate-50/60 px-3 py-2.5">
                          <button type="button" onClick={() => source && openTaskDraft(source, source.stageId)} className="text-[11px] font-medium text-ink hover:text-brand">
                            {source?.title || dependencyId}
                          </button>
                          <span className="text-[10px] text-ink-subtle">→ 依赖 →</span>
                          <button type="button" onClick={() => openTaskDraft(task, task.stageId)} className="text-[11px] font-medium text-ink hover:text-brand">
                            {task.title}
                          </button>
                          <Pill tone={sourceMeta.tone} className="ml-auto text-[10px]">{source ? sourceMeta.label : '缺失'}</Pill>
                          {source?.blockers?.length ? <span className="w-full text-[10px] text-challenge">阻塞：{source.blockers.join('；')}</span> : null}
                        </div>
                      )
                    })) : <div className="text-[11px] text-ink-subtle">当前没有任务依赖。可在任务详情中填写依赖任务 ID。</div>}
                  </div>
                </section>
              ) : null}

              {tab === 'changes' ? (
                <section className="rounded-xl border border-line bg-white p-4">
                  <div className="flex items-center gap-2">
                    <History size={14} className="text-brand" />
                    <h3 className="text-sm font-semibold text-ink">计划变更记录</h3>
                  </div>
                  <div className="mt-3 space-y-3">
                    {(detail.changes || []).length ? [...detail.changes].reverse().map((entry) => (
                      <article key={entry.id} className="border-l-2 border-brand/30 pl-3">
                        <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-ink-subtle">
                          <span>{formatDateTime(entry.at)}</span>
                          <span>·</span>
                          <span>{entry.actor || '老板'}</span>
                          <span>·</span>
                          <span className="text-ink-muted">{entry.targetType === 'stage' ? '阶段' : '任务'}：{entry.targetName}</span>
                        </div>
                        {entry.reason ? <div className="mt-1 text-[11px] text-ink-muted">原因：{entry.reason}</div> : null}
                        <div className="mt-1.5 space-y-1">
                          {(entry.changes || []).map((change) => (
                            <div key={change.field} className="rounded-md border border-line bg-slate-50/60 px-2.5 py-1.5 text-[10.5px] leading-4 text-ink-subtle">
                              <span className="font-medium text-ink-muted">{change.field}</span>
                              {'：'}
                              <span>{JSON.stringify(change.before)}</span>
                              {' → '}
                              <span className="text-ink-muted">{JSON.stringify(change.after)}</span>
                            </div>
                          ))}
                        </div>
                      </article>
                    )) : <div className="text-[11px] text-ink-subtle">暂无计划变更记录。</div>}
                  </div>
                </section>
              ) : null}

              {tab === 'review' ? (
                <section className="space-y-4">
                  <div className="rounded-xl border border-line bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ClipboardCheck size={14} className="text-brand" />
                        <h3 className="text-sm font-semibold text-ink">验收标准</h3>
                      </div>
                      <Pill tone={outcomeCompleted ? 'approved' : 'revised'}>{outcomeStatusLabel}</Pill>
                    </div>
                    <div className="mt-3 space-y-2 text-[11px] leading-5 text-ink-muted">
                      {detailStages.some((stage) => stage.acceptance) ? detailStages.map((stage) => (
                        <div key={stage.id} className="rounded-lg border border-line bg-slate-50/60 px-3 py-2">
                          <span className="font-medium text-ink">{stage.name}：</span>{stage.acceptance || '未填写验收标准'}
                        </div>
                      )) : <div className="text-ink-subtle">尚未填写阶段验收标准。</div>}
                      {detailStages.flatMap((stage) => (stage.tasks || []).filter((task) => task.blockers?.length)).map((task) => (
                        <div key={task.id} className="flex items-start gap-1.5 text-challenge">
                          <CircleAlert size={12} className="mt-1 shrink-0" />
                          <span>遗留/阻塞：{task.title} · {task.blockers.join('；')}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-line bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-ink">最终结果与复盘</h3>
                        <p className="mt-1 text-[10.5px] text-ink-subtle">保存后展示只读结果；可再次编辑修正。已取消任务不会显示虚假执行成果。</p>
                      </div>
                      {canRecordOutcome ? (
                        <Button type="button" variant="secondary" size="sm" onClick={openOutcomeEditor}>
                          {outcomeCompleted ? '修改最终结果' : '录入最终结果'}
                        </Button>
                      ) : (
                        <Pill tone="neutral">当前任务状态不可录入</Pill>
                      )}
                    </div>
                    {outcomeCompleted ? (
                      <dl className="mt-3 grid grid-cols-1 gap-3 text-[11px] leading-5 md:grid-cols-2">
                        <div className="rounded-lg border border-line bg-slate-50/50 p-3"><dt className="text-[10px] font-medium text-ink-subtle">实际成果</dt><dd className="mt-1 text-ink-muted">{outcome.actualResults || '—'}</dd></div>
                        <div className="rounded-lg border border-line bg-slate-50/50 p-3"><dt className="text-[10px] font-medium text-ink-subtle">经验教训</dt><dd className="mt-1 text-ink-muted">{outcome.lessons || '—'}</dd></div>
                        <div className="rounded-lg border border-line bg-slate-50/50 p-3"><dt className="text-[10px] font-medium text-ink-subtle">老板评价</dt><dd className="mt-1 text-ink-muted">{outcome.bossEvaluation || '—'}</dd></div>
                        <div className="rounded-lg border border-line bg-slate-50/50 p-3"><dt className="text-[10px] font-medium text-ink-subtle">复盘时间</dt><dd className="mt-1 text-ink-muted">{formatDateTime(outcome.evaluatedAt)}</dd></div>
                      </dl>
                    ) : (
                      <div className="mt-3 rounded-lg border border-dashed border-line bg-slate-50/60 px-3 py-5 text-center text-[11px] text-ink-subtle">尚未录入最终结果。</div>
                    )}
                    {outcomeEditing ? (
                      <div className="mt-4 space-y-3 border-t border-line pt-4">
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          {[
                            ['actualResults', '实际成果'],
                            ['lessons', '经验教训'],
                            ['bossEvaluation', '老板评价'],
                          ].map(([key, label]) => (
                            <label key={key} className="text-[10.5px] font-medium text-ink-muted">
                              {label}
                              <textarea
                                rows={3}
                                value={outcomeDraft[key]}
                                onChange={(event) => setOutcomeDraft((prev) => ({ ...prev, [key]: event.target.value }))}
                                className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-[11.5px] leading-5 text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                              />
                            </label>
                          ))}
                          <label className="text-[10.5px] font-medium text-ink-muted">
                            复盘时间
                            <input
                              type="datetime-local"
                              value={outcomeDraft.evaluatedAt}
                              onChange={(event) => setOutcomeDraft((prev) => ({ ...prev, evaluatedAt: event.target.value }))}
                              className="mt-1 h-8 w-full rounded-lg border border-line bg-white px-2.5 text-[11.5px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                            />
                          </label>
                        </div>
                        <div className="flex justify-end gap-2">
                          <Button type="button" variant="secondary" size="sm" onClick={() => setOutcomeEditing(false)}>取消</Button>
                          <Button type="button" variant="primary" size="sm" disabled={outcomeSaving} onClick={saveOutcome}>
                            {outcomeSaving ? '保存中…' : '保存最终结果'}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </section>
              ) : null}
            </>
          ) : null}
        </>
      )}

      {taskDraftItem && taskDraft ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[1px]"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setTaskDraftItem(null) }}
          role="presentation"
        >
          <aside role="dialog" aria-modal="true" aria-label="编辑执行任务" className="flex h-full w-full max-w-[560px] flex-col border-l border-line bg-white shadow-soft">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-ink">编辑执行任务</h2>
                <p className="mt-1 text-[11px] text-ink-subtle">{taskDraftItem.stageName} · {taskDraftItem.id}</p>
              </div>
              <button type="button" onClick={() => setTaskDraftItem(null)} aria-label="关闭任务抽屉" className="rounded-lg p-1 text-ink-subtle hover:bg-slate-100 hover:text-ink">
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              <div>
                <div className="text-xs font-semibold text-ink">{taskDraftItem.title}</div>
                <div className="mt-1 text-[10.5px] text-ink-subtle">更新时间：{formatDateTime(taskDraftItem.updatedAt)}</div>
                {taskDraftItem.moduleName || taskDraftItem.featureName ? (
                  <div className="mt-1 text-[10.5px] text-ink-subtle">
                    模块：{taskDraftItem.moduleName || '—'} · 功能：{taskDraftItem.featureName || '—'}
                  </div>
                ) : null}
                {taskDraftItem.technicalDesign ? (
                  <div className="mt-2 rounded-lg border border-line bg-slate-50/60 p-2.5 text-[10.5px] leading-4 text-ink-muted">
                    <span className="font-medium text-ink-muted">技术设计：</span>{taskDraftItem.technicalDesign}
                  </div>
                ) : null}
                {taskDraftItem.testTasks?.length ? (
                  <div className="mt-2 text-[10.5px] leading-4 text-ink-subtle">
                    测试任务：{taskDraftItem.testTasks.join('；')}
                  </div>
                ) : null}
              </div>
              <label className="block text-[10.5px] font-medium text-ink-muted">
                任务状态
                <select
                  value={taskDraft.status}
                  onChange={(event) => setTaskDraft((prev) => ({ ...prev, status: event.target.value }))}
                  className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2.5 text-[12px] text-ink outline-none focus:border-brand"
                >
                  <option value="NOT_STARTED">待开始</option>
                  <option value="IN_PROGRESS">进行中</option>
                  <option value="BLOCKED">已阻塞</option>
                  <option value="COMPLETED">已完成</option>
                  <option value="CANCELLED">已取消</option>
                </select>
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-[10.5px] font-medium text-ink-muted">
                  负责人
                  <input
                    value={taskDraft.owner}
                    onChange={(event) => setTaskDraft((prev) => ({ ...prev, owner: event.target.value }))}
                    className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2.5 text-[12px] text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block text-[10.5px] font-medium text-ink-muted">
                  进度（%）
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={taskDraft.progress}
                    onChange={(event) => setTaskDraft((prev) => ({ ...prev, progress: event.target.value }))}
                    className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2.5 text-[12px] text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block text-[10.5px] font-medium text-ink-muted">
                  计划开始
                  <input
                    type="datetime-local"
                    value={taskDraft.plannedStart}
                    onChange={(event) => setTaskDraft((prev) => ({ ...prev, plannedStart: event.target.value }))}
                    className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2.5 text-[11px] text-ink outline-none focus:border-brand"
                  />
                </label>
                <label className="block text-[10.5px] font-medium text-ink-muted">
                  计划完成
                  <input
                    type="datetime-local"
                    value={taskDraft.plannedEnd}
                    onChange={(event) => setTaskDraft((prev) => ({ ...prev, plannedEnd: event.target.value }))}
                    className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2.5 text-[11px] text-ink outline-none focus:border-brand"
                  />
                </label>
              </div>
              <label className="block text-[10.5px] font-medium text-ink-muted">
                依赖任务 ID（逗号或换行分隔）
                <textarea
                  rows={2}
                  value={taskDraft.dependsOn}
                  onChange={(event) => setTaskDraft((prev) => ({ ...prev, dependsOn: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-[11.5px] leading-5 text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
              </label>
              <label className="block text-[10.5px] font-medium text-ink-muted">
                阻塞原因（逗号或换行分隔，解除阻塞时清空）
                <textarea
                  rows={2}
                  value={taskDraft.blockers}
                  onChange={(event) => setTaskDraft((prev) => ({ ...prev, blockers: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-[11.5px] leading-5 text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
              </label>
              <label className="block text-[10.5px] font-medium text-ink-muted">
                验收标准
                <textarea
                  rows={3}
                  value={taskDraft.acceptance}
                  onChange={(event) => setTaskDraft((prev) => ({ ...prev, acceptance: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-[11.5px] leading-5 text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
              </label>
              <label className="block text-[10.5px] font-medium text-ink-muted">
                更新原因
                <input
                  value={taskDraft.reason}
                  onChange={(event) => setTaskDraft((prev) => ({ ...prev, reason: event.target.value }))}
                  placeholder="例如：明确负责人与验收口径"
                  className="mt-1 h-9 w-full rounded-lg border border-line bg-white px-2.5 text-[12px] text-ink outline-none focus:border-brand"
                />
              </label>
            </div>
            <div className="shrink-0 space-y-2 border-t border-line bg-slate-50/60 px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="primary" size="sm" disabled={savingTask} onClick={() => saveTask()}>保存更新</Button>
                <Button type="button" variant="secondary" size="sm" disabled={savingTask} onClick={() => saveTask({ status: 'IN_PROGRESS' }, '开始任务')}>开始任务</Button>
                <Button type="button" variant="secondary" size="sm" disabled={savingTask} onClick={() => saveTask({ status: 'BLOCKED' }, '标记阻塞')}>标记阻塞</Button>
                <Button type="button" variant="secondary" size="sm" disabled={savingTask} onClick={() => saveTask({ status: 'IN_PROGRESS', blockers: [] }, '解除阻塞')}>解除阻塞</Button>
                <Button type="button" variant="secondary" size="sm" disabled={savingTask} onClick={() => saveTask({ status: 'COMPLETED', progress: 100 }, '标记完成')}>标记完成</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setTaskDraftItem(null)}>关闭</Button>
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  )
}
