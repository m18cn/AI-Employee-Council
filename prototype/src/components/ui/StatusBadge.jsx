import { cn } from '../../lib/cn.js'
import Pill from './Pill.jsx'

export const STATUS_META = {
  CREATED: { label: '已创建', tone: 'neutral', pulse: true },
  TEAM_BUILDING: { label: '组建团队中', tone: 'analysis', pulse: true },
  ANALYZING: { label: '独立分析中', tone: 'analysis', pulse: true },
  DISCUSSING: { label: '圆桌讨论中', tone: 'analysis', pulse: true },
  PROPOSING: { label: '方案收敛中', tone: 'brand', pulse: true },
  VOTING: { label: '独立投票中', tone: 'brand', pulse: true },
  PLANNING: { label: '生成执行计划中', tone: 'brand', pulse: true },
  PENDING_APPROVAL: { label: '待老板审批', tone: 'revised' },
  APPROVED: { label: '老板已批准', tone: 'approved' },
  IN_EXECUTION: { label: '执行中', tone: 'brand', pulse: true },
  COMPLETED: { label: '已完成', tone: 'approved' },
  PAUSED: { label: '已暂停', tone: 'neutral' },
  FAILED: { label: '已失败', tone: 'challenge' },
  CANCELLED: { label: '已取消', tone: 'neutral' },
}

export default function StatusBadge({ status, className }) {
  const meta = STATUS_META[status] || { label: status, tone: 'neutral' }
  return (
    <Pill tone={meta.tone} className={className}>
      <span className={cn('h-1.5 w-1.5 rounded-full bg-current', meta.pulse && 'animate-pulse')} />
      {meta.label}
    </Pill>
  )
}
