import { cn } from '../../lib/cn.js'

function sourceClass(source) {
  if (source?.startsWith('agent.')) return 'text-sky-300'
  if (source === 'relay') return 'text-amber-300'
  if (source === 'boss') return 'text-rose-300'
  return 'text-slate-400'
}

function toneClass(tone) {
  if (tone === 'ok') return 'text-emerald-300'
  if (tone === 'warn') return 'text-amber-300'
  return 'text-slate-300'
}

export default function TerminalLog({ logs }) {
  const lines = logs || []
  return (
    <section className="overflow-hidden rounded-xl border border-slate-800 bg-terminal shadow-card">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1" aria-hidden="true">
            <span className="h-2 w-2 rounded-full bg-rose-400/80" />
            <span className="h-2 w-2 rounded-full bg-amber-400/80" />
            <span className="h-2 w-2 rounded-full bg-emerald-400/80" />
          </span>
          <span className="font-mono text-[10px] tracking-wide text-slate-400">agent_runtime.log</span>
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-wider text-emerald-300">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
          live
        </span>
      </div>
      <div className="max-h-[230px] space-y-1 overflow-y-auto p-3 font-mono text-[10px] leading-5">
        {lines.length ? (
          lines.map((line, index) => (
            <div key={index} className="flex gap-2">
              <span className="shrink-0 text-slate-500">{line.time}</span>
              <span className={cn('shrink-0', sourceClass(line.source))}>{line.source}</span>
              <span className={cn('min-w-0 break-all', toneClass(line.tone))}>{line.text}</span>
            </div>
          ))
        ) : (
          <div className="text-slate-500">[orchestrator] waiting for agent events…</div>
        )}
      </div>
      <div className="border-t border-slate-800 px-3 py-2 font-mono text-[9.5px] text-slate-500">
        session log · 仅用于审计与回溯，不参与推理
      </div>
    </section>
  )
}
