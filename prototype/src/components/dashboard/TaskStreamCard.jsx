import { useState } from 'react'
import { ArrowRight, Archive, Ban, Eye, Lock, Map, MoreHorizontal, RotateCcw, Trash2, TrendingUp } from 'lucide-react'
import { formatScore, rankProposals } from '../../lib/scoring.js'
import { useApp } from '../../state/AppContext.jsx'
import Avatar from '../ui/Avatar.jsx'
import Button from '../ui/Button.jsx'
import Modal from '../ui/Modal.jsx'
import Pill from '../ui/Pill.jsx'
import StatusBadge, { STATUS_META } from '../ui/StatusBadge.jsx'

function stageHint(task) {
  if (task.status === 'ANALYZING') return '员工独立分析中 · 互不可见'
  if (task.status === 'PAUSED') return '已暂停 · 上下文与消息已保留'
  if (task.status === 'DISCUSSING') return `第 ${task.currentRound || 1} 轮交叉辩论 · ${task.employeeIds.length} 名员工`
  if (task.status === 'VOTING') {
    return `独立密封投票 · ${task.voteStatus?.submitted?.length || 0}/${task.employeeIds.length} 已提交`
  }
  if (task.status === 'PENDING_APPROVAL') return '方案与计划已生成 · 等待老板最终拍板'
  if (task.status === 'APPROVED') return '老板已批准 · 执行计划已锁定'
  if (task.status === 'IN_EXECUTION') return '执行中 · 任务进度实时同步'
  if (task.status === 'COMPLETED') return '项目已完成 · 可查看验收与复盘'
  if (task.status === 'CANCELLED') return '任务已取消 · 不生成执行进度'
  return '查看任务详情'
}

const EXECUTION_LABELS = {
  NOT_STARTED: '待开始',
  IN_PROGRESS: '执行中',
  BLOCKED: '已阻塞',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
}

export default function TaskStreamCard({ task }) {
  const {
    employees, openTask, activeTaskId, cancelTask, archiveTask, unarchiveTask, getTaskDeleteCheck, deleteTask,
  } = useApp()
  const [menuOpen, setMenuOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteCheck, setDeleteCheck] = useState(null)
  const [deleteChecking, setDeleteChecking] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const participants = (task.employeeIds || []).map((id) => employees.find((employee) => employee.id === id)).filter(Boolean)
  const ranked = rankProposals(task.proposals, task.employeeIds)
  const top = task.voteStatus?.revealed ? ranked[0] : null
  const selected = task.id === activeTaskId
  const hasProposals = (task.proposals || []).length > 0
  const canOpenPlan = hasProposals && !['ANALYZING', 'DISCUSSING'].includes(task.status)
  const execution = task.execution && task.status !== 'CANCELLED' ? task.execution : null
  const canCancel = !task.archived && !['APPROVED', 'IN_EXECUTION', 'COMPLETED', 'CANCELLED'].includes(task.status)
  const canArchive = !task.archived && !['CREATED', 'TEAM_BUILDING', 'ANALYZING', 'DISCUSSING', 'PROPOSING', 'VOTING', 'PLANNING'].includes(task.status)

  const handleCancel = async () => {
    setCancelling(true)
    const ok = await cancelTask(task.id)
    setCancelling(false)
    if (ok) setCancelOpen(false)
  }

  const handleArchive = async () => {
    setMenuOpen(false)
    await archiveTask(task.id)
  }

  const handleUnarchive = async () => {
    setMenuOpen(false)
    await unarchiveTask(task.id)
  }

  const openDeleteConfirm = async () => {
    setMenuOpen(false)
    setDeleteOpen(true)
    setDeleteCheck(null)
    setDeleteChecking(true)
    const check = await getTaskDeleteCheck(task.id)
    setDeleteCheck(check)
    setDeleteChecking(false)
  }

  const handleDelete = async () => {
    if (!deleteCheck?.canDelete) return
    setDeleting(true)
    const ok = await deleteTask(task.id)
    setDeleting(false)
    if (ok) setDeleteOpen(false)
  }

  return (
    <>
    <article
      className={`rounded-xl border bg-white p-4 shadow-card transition-all hover:border-line-strong hover:shadow-soft ${
        selected ? 'border-blue-200 ring-1 ring-brand/10' : 'border-line'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={task.status} />
        {task.archived ? <Pill tone="neutral">已归档</Pill> : null}
        <span className="font-mono text-[10.5px] text-ink-subtle">{task.id}</span>
        <span className="ml-auto text-[10.5px] tabular-nums text-ink-subtle">更新于 {task.updatedAt}</span>
        <div className="relative">
          <button
            type="button"
            aria-label="更多任务操作"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
            className="rounded-md p-1 text-ink-subtle transition-colors hover:bg-slate-100 hover:text-ink"
          >
            <MoreHorizontal size={16} />
          </button>
          {menuOpen ? (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} aria-hidden="true" />
              <div className="absolute right-0 top-8 z-20 w-44 rounded-xl border border-line bg-white p-1.5 shadow-soft">
                <button
                  type="button"
                  onClick={() => { setMenuOpen(false); openTask(task.id, 'roundtable') }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] text-ink-muted hover:bg-slate-50 hover:text-ink"
                >
                  <Eye size={13} />
                  查看任务详情
                </button>
                {canCancel ? (
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); setCancelOpen(true) }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] text-ink-muted hover:bg-slate-50 hover:text-ink"
                  >
                    <Ban size={13} />
                    取消任务
                  </button>
                ) : null}
                {canArchive ? (
                  <button
                    type="button"
                    onClick={handleArchive}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] text-ink-muted hover:bg-slate-50 hover:text-ink"
                  >
                    <Archive size={13} />
                    归档任务
                  </button>
                ) : null}
                {task.archived ? (
                  <button
                    type="button"
                    onClick={handleUnarchive}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] text-ink-muted hover:bg-slate-50 hover:text-ink"
                  >
                    <RotateCcw size={13} />
                    取消归档
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={openDeleteConfirm}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 size={13} />
                  删除任务
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className="mt-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold tracking-tight text-ink">{task.title}</h3>
          <p className="mt-1 line-clamp-1 text-xs leading-5 text-ink-muted">{task.requirement}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-center">
          <div className="flex -space-x-2">
            {participants.slice(0, 6).map((employee) => (
              <div key={employee.id} className="rounded-full ring-2 ring-white">
                <Avatar employee={employee} size="sm" />
              </div>
            ))}
          </div>
          <span className="ml-2 text-[11.5px] text-ink-muted">{participants.length} 名员工</span>
        </div>
        <span className="text-[11px] text-ink-subtle">·</span>
        <span className="text-[11.5px] text-ink-muted">{stageHint(task)}</span>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-slate-50/70 px-3 py-2">
        {top ? (
          <>
            <div className="flex min-w-0 items-center gap-2">
              <TrendingUp size={14} className="shrink-0 text-brand" />
              <span className="min-w-0 truncate text-xs text-ink-muted">
                第一名：<span className="font-semibold text-ink">{top.title}</span>
              </span>
            </div>
            <span className="shrink-0 font-mono text-[15px] font-semibold tabular-nums text-brand">
              {formatScore(top.stats.overall)} <span className="text-[10px] font-normal text-ink-subtle">/ 10</span>
            </span>
          </>
        ) : task.status === 'VOTING' ? (
          <>
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <Lock size={13} className="text-slate-500" />
              密封投票中 · {task.voteStatus?.submitted?.length || 0}/{task.employeeIds.length} 已提交
            </div>
            <span className="font-mono text-[10.5px] text-ink-subtle">待全部提交后揭晓</span>
          </>
        ) : task.status === 'PENDING_APPROVAL' ? (
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <Lock size={13} className="text-revised" />
            方案与计划已生成 · 等待老板审批
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono text-[10.5px] text-brand/80">round {task.currentRound || 0}/{task.maxRounds}</span>
            {task.proposals?.length ? '候选方案已留档，待本轮讨论结束后重新冻结' : '方案尚未冻结 · 继续讨论中'}
          </div>
        )}
      </div>

      {execution ? (
        <div className="mt-3 rounded-lg border border-line bg-white px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
              <span className="font-medium text-ink">执行：{EXECUTION_LABELS[execution.status] || execution.status}</span>
              <span>进度 {execution.progress || 0}%</span>
              <span>任务 {execution.completedTaskCount || 0}/{execution.taskCount || 0}</span>
              {execution.blockedTaskCount ? <span className="text-challenge">阻塞 {execution.blockedTaskCount}</span> : null}
              {execution.currentStageName ? <span>当前阶段：{execution.currentStageName}</span> : null}
            </div>
            <Button size="sm" variant="outline" onClick={() => openTask(task.id, 'execution')}>
              查看执行详情
              <ArrowRight size={13} />
            </Button>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand" style={{ width: `${execution.progress || 0}%` }} />
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10.5px] text-ink-subtle">
          <Lock size={11} />
          独立上下文 · 消息可追溯
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => openTask(task.id, 'roundtable')}>
            进入圆桌
            <ArrowRight size={13} />
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!canOpenPlan}
            title={canOpenPlan ? '查看方案与执行计划' : '进入方案阶段后解锁'}
            onClick={() => openTask(task.id, 'proposals', { proposalTab: 'roadmap' })}
          >
            <Map size={13} />
            查看执行计划
          </Button>
        </div>
      </div>
    </article>
    <Modal
      open={cancelOpen}
      onClose={() => setCancelOpen(false)}
      title="取消任务"
      description="取消会终止当前任务，但保留全部历史记录。"
      size="sm"
      footer={
        <>
          <Button type="button" variant="secondary" size="sm" onClick={() => setCancelOpen(false)}>暂不取消</Button>
          <Button type="button" variant="danger" size="sm" disabled={cancelling} onClick={handleCancel}>
            {cancelling ? '取消中…' : '确认取消任务'}
          </Button>
        </>
      }
    >
      <p className="text-xs leading-6 text-ink-muted">
        确认取消任务 <span className="font-semibold text-ink">{task.title}</span> 吗？取消后消息、方案、投票、执行计划与 Agent 会话引用都会保留，任务状态变为已取消。
      </p>
    </Modal>

    <Modal
      open={deleteOpen}
      onClose={() => { if (!deleting) setDeleteOpen(false) }}
      title="删除任务"
      description="删除前先检查任务关联数据；Host 会再次校验，不能安全删除时会拒绝。"
      size="md"
      footer={
        <>
          <Button type="button" variant="secondary" size="sm" onClick={() => setDeleteOpen(false)} disabled={deleting}>取消</Button>
          <Button
            type="button"
            variant="danger"
            size="sm"
            disabled={deleteChecking || deleting || !deleteCheck?.canDelete}
            onClick={handleDelete}
          >
            {deleting ? '删除中…' : '确认删除'}
          </Button>
        </>
      }
    >
      {deleteChecking ? (
        <div className="py-4 text-center text-xs text-ink-subtle">正在检查任务关联数据…</div>
      ) : deleteCheck ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink">
            <span className="font-semibold">{deleteCheck.title}</span>
            <Pill tone={STATUS_META[deleteCheck.status]?.tone || 'neutral'}>
              {STATUS_META[deleteCheck.status]?.label || deleteCheck.status}
            </Pill>
            {deleteCheck.archived ? <Pill tone="neutral">已归档</Pill> : null}
          </div>
          <dl className="grid grid-cols-1 gap-2 rounded-lg border border-line bg-slate-50/60 p-3 text-[11px] leading-5 sm:grid-cols-2">
            <div><dt className="text-[10px] text-ink-subtle">讨论记录</dt><dd className="text-ink-muted">{deleteCheck.messages || deleteCheck.rounds ? `${deleteCheck.messages} 条消息 / ${deleteCheck.rounds} 轮讨论` : '无'}</dd></div>
            <div><dt className="text-[10px] text-ink-subtle">方案与投票</dt><dd className="text-ink-muted">{deleteCheck.proposals || deleteCheck.ballots ? `${deleteCheck.proposals} 个方案 / ${deleteCheck.ballots} 张选票` : '无'}</dd></div>
            <div><dt className="text-[10px] text-ink-subtle">执行实体</dt><dd className="text-ink-muted">{deleteCheck.execution ? '存在' : '无'}</dd></div>
            <div><dt className="text-[10px] text-ink-subtle">最终结果</dt><dd className="text-ink-muted">{deleteCheck.finalOutcome ? '存在' : '无'}</dd></div>
            <div><dt className="text-[10px] text-ink-subtle">员工经验引用</dt><dd className="text-ink-muted">{deleteCheck.experienceReferences || 0} 条（已确认 {deleteCheck.confirmedExperienceReferences || 0} 条）</dd></div>
            <div><dt className="text-[10px] text-ink-subtle">Agent 运行记录</dt><dd className="text-ink-muted">{deleteCheck.agentRuns || 0} 条</dd></div>
          </dl>
          {deleteCheck.canDelete ? (
            <div className="rounded-lg border border-emerald-200 bg-approved-soft px-3 py-2 text-[11px] text-approved">
              该任务没有讨论、方案、投票、执行实体、最终结果或员工经验引用，可以安全删除。
            </div>
          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-800">
              <div className="font-medium">当前不能删除：</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {(deleteCheck.reasons || []).map((reason) => <li key={reason}>{reason}</li>)}
              </ul>
              {deleteCheck.suggestedAction === 'archive' ? <div className="mt-1">建议使用「归档任务」保留历史并从工作区隐藏。</div> : null}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-rose-200 bg-challenge-soft px-3 py-2 text-[11px] text-challenge">无法获取删除检查结果，请重试。</div>
      )}
    </Modal>
    </>
  )
}
