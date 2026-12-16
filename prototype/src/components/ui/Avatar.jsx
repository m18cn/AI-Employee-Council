import { ROLE_THEME } from '../../data/constants.js'
import { cn } from '../../lib/cn.js'

const SIZES = {
  xs: 'h-6 w-6 text-[9px]',
  sm: 'h-7 w-7 text-[10px]',
  md: 'h-9 w-9 text-[11px]',
  lg: 'h-11 w-11 text-xs',
  xl: 'h-14 w-14 text-sm',
}

export default function Avatar({ employee, size = 'md', className }) {
  const theme = ROLE_THEME[employee?.roleCategory] || ROLE_THEME['产品']
  const name = employee?.name || 'AI'
  const initials = name.slice(0, 2).toUpperCase()
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full border font-semibold tracking-tight',
        SIZES[size] || SIZES.md,
        className,
      )}
      style={{ backgroundColor: theme.soft, color: theme.accent, borderColor: theme.border }}
      aria-hidden="true"
    >
      {initials}
    </div>
  )
}
