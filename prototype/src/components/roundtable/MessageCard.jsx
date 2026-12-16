import {
  ArrowRight,
  HelpCircle,
  Lock,
  Megaphone,
  MessageCircle,
  Quote,
  RefreshCw,
  ThumbsUp,
  Zap,
} from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { clip } from '../../data/templates.js'
import Avatar from '../ui/Avatar.jsx'
import Pill from '../ui/Pill.jsx'

function typeMeta(message, target) {
  const at = target ? target.role || target.name : '成员'
  switch (message.type) {
    case 'analysis':
      return { label: '独立分析', tone: 'analysis', Icon: Lock }
    case 'statement':
      return { label: message.stage === 'opening' ? '初始观点' : '公开立场', tone: 'brand', Icon: MessageCircle }
    case 'challenge':
      return { label: `质疑 @${at}`, tone: 'challenge', Icon: Zap }
    case 'question':
      return { label: `追问 @${at}`, tone: 'brand', Icon: HelpCircle }
    case 'response':
      return { label: `回应 @${at}`, tone: 'analysis', Icon: MessageCircle }
    case 'support':
      return { label: `支持 @${at}`, tone: 'approved', Icon: ThumbsUp }
    case 'supplement':
      return { label: `补充 @${at}`, tone: 'neutral', Icon: MessageCircle }
    case 'revision':
      return { label: '观点修正', tone: 'revised', Icon: RefreshCw }
    case 'boss':
      return { label: '老板补充要求', tone: 'brand', Icon: Megaphone }
    default:
      return { label: message.type || '消息', tone: 'neutral', Icon: MessageCircle }
  }
}

export default function MessageCard({ message, employees, msgById, highlighted, onLocate }) {
  const author = employees.find((employee) => employee.id === message.employeeId)
  const target = employees.find((employee) => employee.id === message.targetEmployeeId)
  const meta = typeMeta(message, target)
  const Icon = meta.Icon
  const referenced = message.refId ? msgById.get(message.refId) : null
  const referencedAuthor = referenced ? employees.find((employee) => employee.id === referenced.employeeId) : null
  const isBoss = message.employeeId === 'boss'
  const showQuote = Boolean(referenced) && !['revision'].includes(message.type)

  return (
    <article
      id={`message-${message.id}`}
      className={cn(
        'scroll-mt-24 rounded-xl border bg-white p-3.5 shadow-card transition-all',
        message.type === 'challenge' && 'border-rose-200/80',
        message.type === 'question' && 'border-blue-200/70',
        message.type === 'revision' && 'border-amber-200/90',
        message.type === 'analysis' && 'border-sky-100 bg-sky-50/20',
        message.type === 'boss' && 'border-blue-200 bg-brand-soft/35',
        message.type === 'support' && 'border-emerald-100',
        message.type === 'statement' && 'border-line',
        message.type === 'response' && 'border-line',
        message.type === 'supplement' && 'border-line',
        highlighted && 'flash-ring ring-2 ring-brand/45',
      )}
    >
      <div className="flex flex-wrap items-start gap-2.5">
        {isBoss ? (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-brand-soft text-brand" aria-hidden="true">
            <Megaphone size={15} />
          </div>
        ) : author ? (
          <Avatar employee={author} size="md" />
        ) : (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-slate-100 text-[10px] text-ink-subtle">?</div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[13px] font-semibold text-ink">{isBoss ? '老板' : author?.name || message.employeeId}</span>
            <span className="text-[10.5px] text-ink-subtle">{isBoss ? '需求方 · 最终决策人' : author?.role || ''}</span>
            <Pill tone={meta.tone}>
              <Icon size={11} />
              {meta.label}
            </Pill>
            <span className="ml-auto flex items-center gap-2 font-mono text-[10px] tabular-nums text-ink-subtle">
              <span>{message.time}</span>
              <span>{message.round ? `R${message.round}` : 'R0'}</span>
              <span>{message.id}</span>
            </span>
          </div>
        </div>
      </div>

      {showQuote && referenced ? (
        <button
          type="button"
          onClick={() => onLocate?.(referenced.id)}
          className="group mt-2.5 flex w-full items-start gap-2 rounded-lg border border-line bg-slate-50 px-3 py-2 text-left transition-colors hover:border-line-strong hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
          title={`点击定位原消息 ${referenced.id}`}
        >
          <Quote size={12} className="mt-0.5 shrink-0 text-ink-subtle" />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-1.5 text-[10.5px] font-medium text-ink-subtle">
              <span className="font-mono">{referenced.id}</span>
              <span>·</span>
              <span>{referencedAuthor ? `${referencedAuthor.name} · ${referencedAuthor.role}` : referenced.employeeId}</span>
              <span className="ml-auto hidden text-brand/70 group-hover:inline">定位原消息 →</span>
            </span>
            <span className="mt-0.5 block text-xs leading-5 text-ink-muted">{clip(referenced.content, 150)}</span>
          </span>
        </button>
      ) : null}

      <div className="mt-2.5">
        {message.type === 'analysis' ? (
          <>
            <p className="text-[13px] leading-6 text-ink">{message.content}</p>
            {Array.isArray(message.points) && message.points.length ? (
              <ul className="mt-2 space-y-1.5">
                {message.points.map((point, index) => (
                  <li key={index} className="flex items-start gap-2 text-xs leading-5 text-ink-muted">
                    <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-analysis" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ink-subtle">
              {typeof message.confidence === 'number' ? (
                <span className="font-mono tabular-nums">置信度 {message.confidence.toFixed(2)}</span>
              ) : null}
              <span className="inline-flex items-center gap-1">
                <Lock size={10} />
                独立会话输出 · 未读取其他员工结论
              </span>
            </div>
          </>
        ) : (
          <p className="whitespace-pre-wrap text-[13px] leading-6 text-ink">{message.content}</p>
        )}
      </div>

      {message.type === 'revision' ? (
        <div className="mt-3 rounded-lg border border-amber-200 bg-revised-soft/70 p-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-revised">
            <RefreshCw size={12} />
            观点修正对比
            {message.refId ? <span className="font-mono text-[10px] font-normal text-revised/75">ref: {message.refId}</span> : null}
          </div>
          <div className="mt-2 grid grid-cols-[58px_minmax(0,1fr)] gap-x-2 gap-y-2">
            <span className="pt-0.5 text-[10.5px] text-ink-subtle">原观点</span>
            <span className="text-xs leading-5 text-ink-muted line-through decoration-revised/50">{message.before}</span>
            <span className="flex items-center gap-1 pt-0.5 text-[10.5px] text-ink-subtle">
              <ArrowRight size={10} className="text-revised" />
              修正后
            </span>
            <span className="text-xs font-medium leading-5 text-ink">{message.after}</span>
            <span className="pt-0.5 text-[10.5px] text-ink-subtle">修正依据</span>
            <span className="text-xs leading-5 text-ink-muted">{message.reason}</span>
          </div>
        </div>
      ) : null}
    </article>
  )
}
