import {
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  ListChecks,
  MessagesSquare,
  Network,
  Sparkles,
  Users,
  Vote,
} from 'lucide-react'
import { ACTIVE_STATUSES, APP_NAME } from '../../data/constants.js'
import { cn } from '../../lib/cn.js'
import { useApp } from '../../state/AppContext.jsx'
import { STATUS_META } from '../ui/StatusBadge.jsx'

const NAV_ITEMS = [
  { id: 'dashboard', label: '决策工作台', icon: LayoutDashboard },
  { id: 'roundtable', label: '圆桌会议室', icon: MessagesSquare },
  { id: 'proposals', label: '方案与投票', icon: Vote },
  { id: 'decision-map', label: '决策关系图', icon: Network },
  { id: 'execution', label: '执行管理', icon: ListChecks },
  { id: 'employees', label: 'AI 员工档案', icon: Users },
]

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

export default function Sidebar() {
  const {
    page, goToPage, sidebarCollapsed, setSidebarCollapsed, tasks, employees,
    activeTaskId, switchTask, activeTask,
  } = useApp()

  const pendingCount = tasks.filter((task) => task.status === 'PENDING_APPROVAL').length
  const activeTasks = tasks.slice(0, 3)
  const enabledCount = employees.filter((employee) => employee.enabled).length

  const badgeOf = (id) => {
    if (id === 'dashboard') return String(tasks.filter((task) => !task.archived).length)
    if (id === 'roundtable') return activeTask?.currentRound ? `R${activeTask.currentRound}` : '—'
    if (id === 'proposals') return pendingCount ? String(pendingCount) : undefined
    if (id === 'execution') {
      const count = tasks.filter((task) => task.execution).length
      return count ? String(count) : undefined
    }
    if (id === 'employees') return String(employees.length)
    return undefined
  }

  return (
    <aside
      className={cn(
        'flex h-full shrink-0 flex-col border-r border-line bg-white transition-[width] duration-200',
        sidebarCollapsed ? 'w-[68px]' : 'w-[220px]',
      )}
    >
      <div className={cn('flex h-16 shrink-0 items-center gap-2.5 border-b border-line', sidebarCollapsed ? 'justify-center px-2' : 'px-4')}>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-indigo-600 text-white shadow-sm">
          <Sparkles size={16} />
        </div>
        {!sidebarCollapsed ? (
          <div className="min-w-0">
            <div className="truncate text-[12.5px] font-semibold leading-tight tracking-tight text-ink">AI Employee Council</div>
            <div className="mt-0.5 text-[10.5px] leading-tight text-ink-subtle">圆桌决策中心</div>
          </div>
        ) : null}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="主导航">
        {!sidebarCollapsed ? (
          <div className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-subtle">工作空间</div>
        ) : null}
        <div className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = page === item.id
            const badge = badgeOf(item.id)
            const isAlert = item.id === 'proposals' && pendingCount > 0
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => goToPage(item.id)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
                  active ? 'bg-brand-soft text-brand' : 'text-ink-muted hover:bg-slate-100 hover:text-ink',
                  sidebarCollapsed && 'justify-center px-0',
                )}
              >
                {active ? <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-brand" /> : null}
                <Icon size={17} strokeWidth={active ? 2.15 : 1.8} className="shrink-0" />
                {!sidebarCollapsed ? <span className="flex-1 truncate text-left">{item.label}</span> : null}
                {!sidebarCollapsed && badge ? (
                  <span
                    className={cn(
                      'flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold tabular-nums',
                      isAlert
                        ? 'bg-amber-100 text-amber-700'
                        : active
                          ? 'bg-white text-brand shadow-sm'
                          : 'bg-slate-100 text-slate-600',
                    )}
                  >
                    {badge}
                  </span>
                ) : null}
                {sidebarCollapsed && badge ? (
                  <span
                    className={cn(
                      'absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full',
                      isAlert ? 'bg-revised' : 'bg-slate-300',
                    )}
                  />
                ) : null}
              </button>
            )
          })}
        </div>
      </nav>

      <div className={cn('border-t border-line py-3', sidebarCollapsed ? 'px-2' : 'px-3')}>
        {!sidebarCollapsed ? (
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-subtle">活跃任务</span>
            <span className="text-[10px] tabular-nums text-ink-subtle">{activeTasks.length}</span>
          </div>
        ) : null}
        <div className={cn('space-y-1', sidebarCollapsed && 'flex flex-col items-center')}>
          {activeTasks.map((task) => {
            const selected = task.id === activeTaskId
            const meta = STATUS_META[task.status]
            const dot = STATUS_DOT[task.status] || 'bg-slate-400'
            if (sidebarCollapsed) {
              return (
                <button
                  key={task.id}
                  type="button"
                  title={`${task.title} · ${meta?.label || task.status}`}
                  onClick={() => switchTask(task.id)}
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-lg border transition-colors',
                    selected ? 'border-blue-200 bg-brand-soft' : 'border-transparent hover:bg-slate-100',
                  )}
                >
                  <span className={cn('h-2 w-2 rounded-full', dot, ACTIVE_STATUSES.includes(task.status) && 'animate-pulse')} />
                </button>
              )
            }
            return (
              <button
                key={task.id}
                type="button"
                title={`${task.title} · ${meta?.label || task.status}`}
                onClick={() => switchTask(task.id)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
                  selected ? 'border-blue-200 bg-brand-soft/70' : 'border-transparent hover:bg-slate-50',
                )}
              >
                <span className={cn('h-2 w-2 shrink-0 rounded-full', dot, ACTIVE_STATUSES.includes(task.status) && 'animate-pulse')} />
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate text-[11.5px] font-medium', selected ? 'text-brand' : 'text-ink')}>{task.title}</span>
                  <span className="mt-0.5 block text-[10px] text-ink-subtle">{meta?.label || task.status}</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="border-t border-line px-2 py-2">
        <button
          type="button"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          title={sidebarCollapsed ? '展开侧栏' : '收起侧栏'}
          aria-label={sidebarCollapsed ? '展开侧栏' : '收起侧栏'}
          className={cn(
            'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-ink-subtle transition-colors hover:bg-slate-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
            sidebarCollapsed && 'justify-center',
          )}
        >
          {sidebarCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          {!sidebarCollapsed ? <span>收起侧栏</span> : null}
        </button>
      </div>

      <div className={cn('border-t border-line py-3', sidebarCollapsed ? 'flex justify-center px-2' : 'px-4')}>
        {sidebarCollapsed ? (
          <span className="flex h-5 w-5 items-center justify-center" title={`独立 Agent 会话已启用 · ${enabledCount}/${employees.length} 名启用员工`}>
            <span className="h-2 w-2 rounded-full bg-approved animate-pulse" />
          </span>
        ) : (
          <div>
            <div className="flex items-center gap-2 text-[11.5px] font-medium text-ink">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-approved opacity-40" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-approved" />
              </span>
              独立 Agent 会话已启用
            </div>
            <div className="mt-1 text-[10.5px] leading-4 text-ink-subtle">
              {enabledCount}/{employees.length} 名员工启用 · 独立上下文已隔离
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
