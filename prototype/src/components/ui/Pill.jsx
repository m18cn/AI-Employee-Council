import { cn } from '../../lib/cn.js'

const TONES = {
  brand: 'bg-brand-soft text-brand border-blue-200',
  analysis: 'bg-analysis-soft text-analysis border-sky-200',
  challenge: 'bg-challenge-soft text-challenge border-rose-200',
  revised: 'bg-revised-soft text-revised border-amber-200',
  approved: 'bg-approved-soft text-approved border-emerald-200',
  neutral: 'bg-slate-100 text-slate-600 border-slate-200',
  dark: 'bg-slate-900 text-white border-slate-900',
}

export default function Pill({ tone = 'neutral', className, children }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-5',
        TONES[tone] || TONES.neutral,
        className,
      )}
    >
      {children}
    </span>
  )
}
