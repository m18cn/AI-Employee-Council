import { Check, RefreshCw } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import Avatar from '../ui/Avatar.jsx'

const STATE_CLASSES = {
  thinking: 'border-sky-200 bg-analysis-soft text-analysis breathe',
  responding: 'border-sky-200 bg-analysis-soft text-analysis breathe',
  revised: 'border-amber-200 bg-revised-soft text-revised',
  done: 'border-emerald-200 bg-approved-soft text-approved',
  paused: 'border-slate-200 bg-slate-100 text-slate-600',
  failed: 'border-rose-200 bg-challenge-soft text-challenge',
}

export default function SeatCard({ employee, seat, selected, paused, onToggle }) {
  const state = paused ? 'paused' : seat?.state || 'done'
  const label = paused ? '已暂停' : seat?.label || '发言完成'
  const active = state === 'thinking' || state === 'responding'
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      title={`${employee.name} · ${employee.role}｜${label}｜点击筛选其发言与往来消息`}
      className={cn(
        'flex flex-col gap-2 rounded-xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
        selected
          ? 'border-brand/45 bg-brand-soft/60 ring-1 ring-brand/15'
          : 'border-line bg-white hover:border-line-strong hover:bg-slate-50/60',
      )}
    >
      <div className="flex items-start gap-2.5">
        <Avatar employee={employee} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold text-ink">{employee.name}</span>
            <span className="truncate text-[10.5px] text-ink-subtle">· {employee.role}</span>
          </div>
          <div className="mt-0.5 truncate font-mono text-[9.5px] text-ink-subtle">{employee.model}</div>
        </div>
        {selected ? (
          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand text-white">
            <Check size={10} strokeWidth={3} />
          </span>
        ) : null}
      </div>

      <div className={cn('flex w-fit items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium leading-4', STATE_CLASSES[state] || STATE_CLASSES.done)}>
        {active ? (
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-50" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
          </span>
        ) : state === 'revised' ? (
          <RefreshCw size={10} />
        ) : state === 'done' ? (
          <Check size={10} strokeWidth={2.6} />
        ) : (
          <span className="h-1.5 w-1.5 rounded-full bg-current" />
        )}
        {label}
      </div>

      <p className="line-clamp-2 text-[11px] leading-[1.55] text-ink-muted">
        <span className="text-ink-subtle">核心立场：</span>
        {seat?.stance || '等待发言'}
      </p>
    </button>
  )
}
