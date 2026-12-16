import { CheckCircle2, Clock, Flag, GitCompareArrows, ShieldCheck } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import Avatar from '../ui/Avatar.jsx'
import Pill from '../ui/Pill.jsx'

const POSITION_META = {
  retained: { label: '坚持原判', tone: 'neutral' },
  revised: { label: '已妥协修正', tone: 'revised' },
  minority: { label: '保留少数派意见', tone: 'challenge' },
}

const CONFLICT_META = {
  resolved: { tone: 'approved' },
  open: { tone: 'revised' },
  minority: { tone: 'challenge' },
}

export default function ConsensusPanel({ task, employees }) {
  const matrix = task.positionMatrix || []
  const conflicts = task.conflicts || []
  const messages = task.messages || []
  const crossMessages = messages.filter((message) => ['challenge', 'question', 'response', 'support', 'supplement', 'revision'].includes(message.type))
  const revisions = messages.filter((message) => message.type === 'revision')
  const refs = messages.filter((message) => message.refId)
  const validRefs = refs.filter((message) => messages.some((item) => item.id === message.refId))
  const refPercent = refs.length ? Math.round((validRefs.length / refs.length) * 100) : 100
  const submitted = task.voteStatus?.submitted?.length || 0
  const total = task.employeeIds.length
  const revealed = Boolean(task.voteStatus?.revealed)

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-line bg-white p-4 shadow-card">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <GitCompareArrows size={15} className="text-brand" />
              观点演变矩阵
            </h2>
            <p className="mt-1 text-[11px] leading-5 text-ink-subtle">初始立场 vs 当前立场，记录坚持、修正与少数派意见</p>
          </div>
        </div>
        {matrix.length ? (
          <div className="mt-3 space-y-3">
            {matrix.map((row) => {
              const employee = employees.find((item) => item.id === row.employeeId)
              if (!employee) return null
              const position = POSITION_META[row.status] || POSITION_META.retained
              return (
                <div key={row.employeeId} className="border-t border-line pt-3 first:border-t-0 first:pt-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Avatar employee={employee} size="xs" />
                    <span className="text-xs font-semibold text-ink">{employee.name}</span>
                    <span className="text-[10.5px] text-ink-subtle">{employee.role}</span>
                    <Pill tone={position.tone} className="ml-auto">{position.label}</Pill>
                  </div>
                  <div className="mt-2 grid grid-cols-[38px_minmax(0,1fr)] gap-x-2 gap-y-1.5">
                    <span className="text-[10px] text-ink-subtle">初始</span>
                    <span className="text-[11.5px] leading-5 text-ink-muted">{row.initial}</span>
                    <span className="text-[10px] text-ink-subtle">当前</span>
                    <span className={cn('text-[11.5px] font-medium leading-5', row.status === 'revised' ? 'text-revised' : 'text-ink')}>{row.current}</span>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="mt-3 rounded-lg border border-dashed border-line px-3 py-4 text-[11.5px] leading-5 text-ink-subtle">
            独立分析尚未完成，员工视角公开后将在此生成观点演变矩阵。
          </div>
        )}
      </section>

      <section className="rounded-xl border border-line bg-white p-4 shadow-card">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Flag size={15} className="text-challenge" />
          核心分歧焦点
        </h2>
        <p className="mt-1 text-[11px] leading-5 text-ink-subtle">自动提取当前争论最激烈的冲突点，并标注解决状态</p>
        {conflicts.length ? (
          <div className="mt-3 space-y-2.5">
            {conflicts.map((conflict) => {
              const meta = CONFLICT_META[conflict.status] || CONFLICT_META.open
              return (
                <div key={conflict.id} className="rounded-lg border border-line bg-slate-50/60 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-ink">
                      <span className="font-medium">{conflict.left}</span>
                      <span className="rounded bg-white px-1 font-mono text-[9.5px] text-ink-subtle">vs</span>
                      <span className="font-medium">{conflict.right}</span>
                    </div>
                    <Pill tone={meta.tone}>{conflict.statusLabel}</Pill>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-5 text-ink-muted">{conflict.note}</p>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="mt-3 rounded-lg border border-dashed border-line px-3 py-4 text-[11.5px] leading-5 text-ink-subtle">
            暂无分歧焦点，等待更多讨论消息后生成。
          </div>
        )}
      </section>

      <section className="rounded-xl border border-line bg-white p-4 shadow-card">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <ShieldCheck size={15} className="text-approved" />
          真实性校验
        </h2>
        <div className="mt-3 space-y-2">
          <div className="flex items-center gap-2 text-[11.5px] text-ink-muted">
            <CheckCircle2 size={14} className="shrink-0 text-approved" />
            每个员工独立会话 · {task.employeeIds.length} 个隔离上下文
          </div>
          <div className="flex items-center gap-2 text-[11.5px] text-ink-muted">
            <CheckCircle2 size={14} className="shrink-0 text-approved" />
            成员间真实引用 · {refPercent}% 引用可追溯（{refs.length} 处）
          </div>
          <div className="flex items-center gap-2 text-[11.5px] text-ink-muted">
            {revealed || (total > 0 && submitted === total) ? (
              <CheckCircle2 size={14} className="shrink-0 text-approved" />
            ) : (
              <Clock size={14} className="shrink-0 text-revised" />
            )}
            独立密封投票 · {submitted}/{total} 已提交{revealed ? ' · 已揭晓' : ' · 密封中'}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-line pt-2 font-mono text-[10px] tabular-nums text-ink-subtle">
            <span>消息 {messages.length}</span>
            <span>交叉消息 {crossMessages.length}</span>
            <span>观点修正 {revisions.length}</span>
          </div>
        </div>
      </section>
    </div>
  )
}
