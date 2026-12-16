import { useMemo, useState } from 'react'
import { Archive, ClipboardCheck, MessagesSquare, Users } from 'lucide-react'
import KpiCard from '../components/dashboard/KpiCard.jsx'
import NewTaskPanel from '../components/dashboard/NewTaskPanel.jsx'
import TaskStreamCard from '../components/dashboard/TaskStreamCard.jsx'
import { cn } from '../lib/cn.js'
import { useApp } from '../state/AppContext.jsx'

const FILTERS = [
  { id: 'all', label: '全部' },
  { id: 'discussing', label: '讨论中' },
  { id: 'voting', label: '投票中' },
  { id: 'pending', label: '待审批' },
  { id: 'executing', label: '执行中' },
  { id: 'completed', label: '已完成' },
  { id: 'cancelled', label: '已取消' },
  { id: 'archived', label: '已归档' },
]

function matchesFilter(task, filter) {
  if (filter === 'archived') return Boolean(task.archived)
  if (task.archived) return false
  if (filter === 'all') return true
  if (filter === 'discussing') {
    return task.status === 'DISCUSSING' || task.status === 'ANALYZING' || (task.status === 'PAUSED' && task.pausedFrom !== 'VOTING')
  }
  if (filter === 'voting') return task.status === 'VOTING' || (task.status === 'PAUSED' && task.pausedFrom === 'VOTING')
  if (filter === 'pending') return task.status === 'PENDING_APPROVAL'
  if (filter === 'executing') {
    return task.status === 'IN_EXECUTION'
      || (task.execution && ['IN_PROGRESS', 'BLOCKED'].includes(task.execution.status))
  }
  if (filter === 'completed') return task.status === 'COMPLETED' || task.execution?.status === 'COMPLETED'
  if (filter === 'cancelled') return task.status === 'CANCELLED'
  return true
}

export default function DashboardPage() {
  const { employees, tasks } = useApp()
  const [filter, setFilter] = useState('all')

  const enabledCount = employees.filter((employee) => employee.enabled).length
  const ongoing = tasks.filter((task) => !task.archived && ['ANALYZING', 'DISCUSSING', 'VOTING'].includes(task.status))
  const pendingCount = tasks.filter((task) => !task.archived && task.status === 'PENDING_APPROVAL').length
  const archivedTaskCount = tasks.filter((task) => task.archived).length
  const highestRound = ongoing.reduce((value, task) => Math.max(value, task.currentRound || 0), 0)

  const counts = useMemo(() => Object.fromEntries(
    FILTERS.map((item) => [item.id, tasks.filter((task) => matchesFilter(task, item.id)).length]),
  ), [tasks])
  const visibleTasks = tasks.filter((task) => matchesFilter(task, filter))

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-5 px-6 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">决策工作台</h1>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            老板提出需求 · AI 员工独立分析 · 圆桌交叉辩论 · 多维独立投票 · 可追踪执行计划
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-[10.5px] text-ink-subtle">
          <span className="h-1.5 w-1.5 rounded-full bg-approved" />
          独立上下文隔离已开启
        </span>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="关键指标">
        <KpiCard
          icon={Users}
          label="在编 AI 员工"
          value={employees.length}
          helper={`${enabledCount} 名启用中 · 独立人设与 Skills`}
          tone="brand"
        />
        <KpiCard
          icon={MessagesSquare}
          label="进行中圆桌"
          value={ongoing.length}
          helper={ongoing.length ? `最高第 ${highestRound} 轮 · 讨论与投票并行推进` : '当前没有进行中的圆桌讨论'}
          tone="analysis"
        />
        <KpiCard
          icon={ClipboardCheck}
          label="待老板审批方案"
          value={pendingCount}
          helper={pendingCount ? '等待老板最终拍板后才会锁定执行' : '暂无待审批方案'}
          tone="revised"
          highlight={pendingCount > 0}
        />
        <KpiCard
          icon={Archive}
          label="已归档任务"
          value={archivedTaskCount}
          helper="归档任务保留全部历史，可在已归档筛选恢复"
          tone="approved"
        />
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(340px,3fr)]">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">最近需求任务流</h2>
              <p className="mt-0.5 text-[11px] text-ink-subtle">每条需求对应独立的圆桌讨论上下文与决策记录</p>
            </div>
            <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="任务筛选">
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === item.id}
                  onClick={() => setFilter(item.id)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
                    filter === item.id
                      ? 'border-brand/30 bg-brand-soft text-brand'
                      : 'border-transparent text-ink-muted hover:bg-white hover:text-ink',
                  )}
                >
                  {item.label}
                  <span className="ml-1 font-mono text-[10px] tabular-nums opacity-70">{counts[item.id]}</span>
                </button>
              ))}
            </div>
          </div>

          {visibleTasks.length ? (
            <div className="space-y-3">
              {visibleTasks.map((task) => (
                <TaskStreamCard key={task.id} task={task} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-white/70 px-6 py-12 text-center">
              <div className="text-xs font-medium text-ink">当前筛选下暂无任务</div>
              <p className="text-[11px] text-ink-subtle">切换筛选条件，或在右侧新建客户需求启动一场圆桌讨论。</p>
            </div>
          )}
        </div>

        <div className="min-w-0">
          <NewTaskPanel />
        </div>
      </section>
    </div>
  )
}
