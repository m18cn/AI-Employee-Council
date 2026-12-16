import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import Pill from '../ui/Pill.jsx'
import MessageCard from './MessageCard.jsx'

const TONE_ICON = {
  analysis: 'border-sky-200 bg-analysis-soft text-analysis',
  brand: 'border-blue-200 bg-brand-soft text-brand',
  challenge: 'border-rose-200 bg-challenge-soft text-challenge',
  revised: 'border-amber-200 bg-revised-soft text-revised',
}

export default function TimelineGroup({ group, employees, msgById, highlightedId, onLocate }) {
  const [collapsed, setCollapsed] = useState(false)
  const Icon = group.icon
  return (
    <section className="rounded-xl border border-line bg-slate-50/50 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border', TONE_ICON[group.tone] || TONE_ICON.brand)}>
            <Icon size={14} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-semibold text-ink">{group.title}</h3>
              {group.tag ? <Pill tone={group.tone}>{group.tag}</Pill> : null}
            </div>
            <p className="mt-1 text-[11px] leading-5 text-ink-subtle">{group.subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          aria-expanded={!collapsed}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-[10.5px] font-medium text-ink-subtle transition-colors hover:bg-white hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
        >
          <span className="font-mono tabular-nums">{group.messages.length} 条</span>
          {collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
        </button>
      </div>

      {collapsed ? null : (
        <div className="mt-3 space-y-2.5">
          {group.messages.map((message) => (
            <MessageCard
              key={message.id}
              message={message}
              employees={employees}
              msgById={msgById}
              highlighted={highlightedId === message.id}
              onLocate={onLocate}
            />
          ))}
        </div>
      )}
    </section>
  )
}
