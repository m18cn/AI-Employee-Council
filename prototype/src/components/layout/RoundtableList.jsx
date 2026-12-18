import { MessagesSquare, X } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useApp } from '../../state/AppContext.jsx'
import { STATUS_META } from '../ui/StatusBadge.jsx'

const STATUS_DOT = {
  CREATED: 'bg-slate-400',
  TEAM_BUILDING: 'bg-analysis',
  ANALYZING: 'bg-analysis',
  DISCUSSING: 'bg-analysis',
  PROPOSING: 'bg-brand',
  VOTING: 'bg-brand',
  PLANNING: 'bg-brand',
  PENDING_APPROVAL: 'bg-revised',
  APPROVED: 'bg-approved',
  IN_EXECUTION: 'bg-brand',
  COMPLETED: 'bg-approved',
  PAUSED: 'bg-slate-400',
  FAILED: 'bg-challenge',
  CANCELLED: 'bg-slate-400',
}

/**
 * 常驻圆桌列表：一桌一条目，点击切换当前圆桌。
 * 窄屏时由 App 放进抽屉，通过 onSelect 回调关闭抽屉。
 */
export default function RoundtableList({ onSelect, onClose }) {
  const { tasks, activeTaskId, switchTask, remoteLoading } = useApp()
  const visibleTasks = tasks.filter((task) => task && task.id)

  const select = (taskId) => {
    if (taskId !== activeTaskId) switchTask(taskId)
    onSelect?.()
  }

  return (
    <section className="flex h-full min-h-0 w-full flex-col bg-white" aria-label="圆桌列表">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <MessagesSquare size={15} className="shrink-0 text-brand" />
          <span className="text-xs font-semibold text-ink">圆桌列表</span>
          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink-muted">
            {visibleTasks.length}
          </span>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭圆桌列表"
            className="rounded-md p-1 text-ink-subtle transition-colors hover:bg-slate-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
          >
            <X size={15} />
          </button>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
        {!visibleTasks.length ? (
          <p className="px-2 py-6 text-center text-[11px] leading-5 text-ink-subtle">
            {remoteLoading ? '正在加载圆桌…' : '暂无圆桌，先在工作台提出一个需求。'}
          </p>
        ) : null}
        {visibleTasks.map((task) => {
          const selected = task.id === activeTaskId
          const meta = STATUS_META[task.status] || { label: task.status }
          const dot = STATUS_DOT[task.status] || 'bg-slate-400'
          const pending = task.status === 'PENDING_APPROVAL' && !task.archived
          return (
            <button
              key={task.id}
              type="button"
              onClick={() => select(task.id)}
              aria-current={selected ? 'true' : undefined}
              title={`${task.title} · ${meta.label || task.status}`}
              className={cn(
                'flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
                selected
                  ? 'border-blue-200 bg-brand-soft'
                  : 'border-transparent hover:bg-slate-50',
                task.archived && !selected && 'opacity-60',
              )}
            >
              <span className={cn('mt-1 h-2 w-2 shrink-0 rounded-full', dot)} />
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate text-[12px] font-medium', selected ? 'text-brand' : 'text-ink')}>
                  {task.title || '未命名圆桌'}
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] leading-4 text-ink-subtle">
                  <span className={cn(pending && 'font-medium text-amber-700')}>{meta.label || task.status}</span>
                  <span aria-hidden="true">·</span>
                  <span>{Array.isArray(task.employeeIds) ? task.employeeIds.length : 0} 人</span>
                  {task.currentRound ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>第 {task.currentRound} 轮</span>
                    </>
                  ) : null}
                  {task.parentTaskId ? (
                    <span className="rounded bg-slate-100 px-1 text-[9.5px] text-ink-muted">派生</span>
                  ) : null}
                  {task.archived ? (
                    <span className="rounded bg-slate-100 px-1 text-[9.5px] text-ink-muted">已归档</span>
                  ) : null}
                  {task.status === 'FAILED' && !task.archived ? (
                    <span className="rounded bg-rose-50 px-1 text-[9.5px] font-medium text-rose-600">失败</span>
                  ) : null}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
