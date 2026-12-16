import { useState } from 'react'
import { Lock, Send } from 'lucide-react'
import { cn } from '../../lib/cn.js'
import { useApp } from '../../state/AppContext.jsx'
import Button from '../ui/Button.jsx'
import PromptDirectionPicker from '../ui/PromptDirectionPicker.jsx'

export default function BossBar({ task }) {
  const { addRequirement } = useApp()
  const [text, setText] = useState('')
  const [directions, setDirections] = useState([])
  const locked = ['APPROVED', 'CANCELLED'].includes(task?.status)
  const nextRound = Math.max(1, (task?.currentRound || 0) + 1)

  const submit = async (event) => {
    event.preventDefault()
    if (locked) return
    if (await addRequirement(task.id, text, { promptTemplateIds: directions })) {
      setText('')
      setDirections([])
    }
  }

  return (
    <div className="sticky bottom-0 z-20 border-t border-line bg-white/95 px-6 py-3 shadow-[0_-4px_16px_rgba(15,23,42,0.05)] backdrop-blur">
      <form onSubmit={submit} className="mx-auto flex w-full max-w-[1500px] flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-blue-200 bg-brand-soft text-[10px] font-bold text-brand">B</span>
            老板观察员控制台
            <span className="font-mono text-[10px] font-normal text-ink-subtle">next: Round {nextRound}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[10.5px] text-ink-subtle">
            <Lock size={11} />
            追加需求将开启新轮次，不覆盖历史记录
          </div>
        </div>
        <PromptDirectionPicker
          compact
          disabled={locked}
          value={directions}
          onChange={setDirections}
          idPrefix="boss-direction"
        />
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            disabled={locked}
            aria-label="老板补充要求或指定追问"
            placeholder={locked ? '任务已批准归档，如需调整请新建任务或先在方案页重新讨论' : '以老板身份追加补充要求或指定追问某个问题…'}
            className={cn(
              'h-10 min-w-[220px] flex-1 rounded-lg border border-line bg-white px-3 text-[13px] text-ink outline-none transition placeholder:text-ink-subtle/70 focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-ink-subtle',
            )}
          />
          <Button type="submit" variant="primary" size="md" disabled={locked || !text.trim()} className="h-10">
            <Send size={14} />
            发送并开启新一轮讨论
          </Button>
        </div>
      </form>
    </div>
  )
}
