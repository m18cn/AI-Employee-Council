import { ArrowRight, Check, Crown, Lock, TrendingDown, TrendingUp } from 'lucide-react'
import { formatScore } from '../../lib/scoring.js'
import { cn } from '../../lib/cn.js'
import Avatar from '../ui/Avatar.jsx'
import Pill from '../ui/Pill.jsx'

export default function PodiumCard({
  proposal, stat, rank, revealed, selected, approved, margin, employees, employeeIds, onSelect,
}) {
  const isChampion = revealed && rank === 1
  const orderedEmployees = employeeIds
    .map((id) => employees.find((employee) => employee.id === id))
    .filter(Boolean)

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'relative flex h-full flex-col gap-3 rounded-xl border bg-white p-4 text-left shadow-card transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35',
        selected
          ? 'border-brand/55 ring-2 ring-brand/20'
          : 'border-line hover:border-line-strong hover:shadow-soft',
        isChampion && 'bg-gradient-to-br from-brand-soft/70 via-white to-white',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        {revealed ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {isChampion ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-amber-500 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                <Crown size={11} />
                RANK 01 · 冠军方案
              </span>
            ) : (
              <Pill tone="neutral" className="font-mono">RANK {String(rank).padStart(2, '0')}</Pill>
            )}
            {approved ? <Pill tone="approved">老板已批准</Pill> : null}
          </div>
        ) : (
          <Pill tone="neutral">
            <Lock size={11} />
            密封投票中
          </Pill>
        )}
        {selected ? (
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-white" aria-hidden="true">
            <Check size={11} strokeWidth={3} />
          </span>
        ) : null}
      </div>

      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold leading-6 tracking-tight text-ink">{proposal.title}</h3>
        <p className="mt-1 text-xs leading-5 text-ink-muted">{proposal.tagline}</p>
      </div>

      {revealed ? (
        <div className="flex items-end justify-between gap-2">
          <div className="flex items-baseline gap-1">
            <span className={cn('text-[30px] font-semibold leading-none tracking-tight tabular-nums', isChampion ? 'text-brand' : 'text-ink')}>
              {formatScore(stat.overall)}
            </span>
            <span className="text-[11px] text-ink-subtle">/ 10</span>
          </div>
          {isChampion ? (
            margin != null && margin > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-approved-soft px-2 py-0.5 text-[10.5px] font-semibold text-approved">
                <TrendingUp size={11} />
                +{formatScore(margin)} 分
              </span>
            ) : (
              <Pill tone="revised">与第二名并列</Pill>
            )
          ) : (
            <span className="text-[10.5px] text-ink-subtle">加权总分</span>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-lg border border-dashed border-line bg-slate-50/80 px-3 py-2.5">
          <Lock size={13} className="shrink-0 text-slate-500" />
          <div>
            <div className="text-xs font-medium text-ink">评分密封中</div>
            <div className="text-[10px] text-ink-subtle">全部选票提交后统一揭晓</div>
          </div>
        </div>
      )}

      {revealed && isChampion ? (
        <div className="flex flex-wrap gap-1.5">
          {orderedEmployees.map((employee) => (
            <span
              key={employee.id}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-white/80 py-0.5 pl-0.5 pr-1.5"
              title={`${employee.name} 对该方案的个人加权分 ${stat.employeeTotals?.[employee.id] != null ? formatScore(stat.employeeTotals[employee.id]) : '—'}`}
            >
              <Avatar employee={employee} size="xs" />
              <span className="text-[10px] text-ink-muted">{employee.name}</span>
              <span className="font-mono text-[10.5px] font-semibold tabular-nums text-ink">
                {stat.employeeTotals?.[employee.id] != null ? formatScore(stat.employeeTotals[employee.id]) : '—'}
              </span>
            </span>
          ))}
        </div>
      ) : null}

      {revealed && !isChampion ? (
        <div className="space-y-1.5 border-t border-line pt-2 text-[11px] leading-5">
          <div className="flex items-start gap-1.5 text-ink-muted">
            <TrendingUp size={12} className="mt-0.5 shrink-0 text-approved" />
            <span>{proposal.keyAdvantage}</span>
          </div>
          <div className="flex items-start gap-1.5 text-ink-muted">
            <TrendingDown size={12} className="mt-0.5 shrink-0 text-challenge" />
            <span>主要短板：{proposal.keyWeakness}</span>
          </div>
        </div>
      ) : null}

      {revealed && isChampion ? (
        <div className="flex items-start gap-1.5 rounded-lg border border-line bg-white/70 px-2.5 py-2 text-[11px] leading-5 text-ink-muted">
          <TrendingUp size={12} className="mt-0.5 shrink-0 text-approved" />
          <span>{proposal.keyAdvantage}</span>
        </div>
      ) : null}

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-2 text-[10.5px] text-ink-subtle">
        <span>{selected ? '当前查看方案' : '点击查看详情与评分剖析'}</span>
        <ArrowRight size={12} className={selected ? 'text-brand' : ''} />
      </div>
    </button>
  )
}
