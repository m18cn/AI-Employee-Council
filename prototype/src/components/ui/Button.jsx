import { cn } from '../../lib/cn.js'

const VARIANTS = {
  primary:
    'bg-brand text-white border border-brand hover:bg-brand-hover shadow-sm disabled:bg-slate-300 disabled:border-slate-300 disabled:text-slate-500 disabled:shadow-none',
  secondary:
    'bg-white text-ink border border-line hover:border-line-strong hover:bg-slate-50 disabled:text-slate-400 disabled:bg-slate-50 disabled:border-line',
  ghost:
    'bg-transparent text-ink-muted border border-transparent hover:bg-slate-100 hover:text-ink disabled:text-slate-300 disabled:hover:bg-transparent',
  outline:
    'bg-white text-brand border border-blue-200 hover:bg-brand-soft disabled:text-slate-400 disabled:border-line disabled:bg-slate-50',
  danger:
    'bg-white text-challenge border border-rose-200 hover:bg-challenge-soft disabled:text-slate-400 disabled:border-line disabled:bg-slate-50',
}

const SIZES = {
  xs: 'h-7 px-2.5 text-[11px] gap-1 rounded-lg',
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-lg',
  md: 'h-9 px-4 text-[13px] gap-1.5 rounded-lg',
  lg: 'h-10 px-5 text-[13px] gap-2 rounded-xl',
}

export default function Button({ variant = 'secondary', size = 'md', className, children, type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 disabled:cursor-not-allowed',
        VARIANTS[variant] || VARIANTS.secondary,
        SIZES[size] || SIZES.md,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}
