import { cn } from '../../lib/cn.js'

const TONES = {
  brand: 'bg-brand-soft text-brand border-blue-200',
  analysis: 'bg-analysis-soft text-analysis border-sky-200',
  revised: 'bg-revised-soft text-revised border-amber-200',
  approved: 'bg-approved-soft text-approved border-emerald-200',
  neutral: 'bg-slate-100 text-slate-600 border-slate-200',
}

export default function KpiCard({ icon: Icon, label, value, helper, tone = 'brand', highlight = false }) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-xl border bg-white p-4 shadow-card transition-shadow hover:shadow-soft',
        highlight ? 'border-amber-200 bg-gradient-to-br from-revised-soft/80 to-white' : 'border-line',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-muted">{label}</span>
        <span className={cn('flex h-8 w-8 items-center justify-center rounded-lg border', TONES[tone] || TONES.brand)}>
          <Icon size={15} />
        </span>
      </div>
      <div>
        <div className={cn('text-[28px] font-semibold leading-none tracking-tight tabular-nums', highlight ? 'text-revised' : 'text-ink')}>
          {value}
        </div>
        {helper ? <div className="mt-1.5 text-[11px] leading-4 text-ink-subtle">{helper}</div> : null}
      </div>
    </div>
  )
}
