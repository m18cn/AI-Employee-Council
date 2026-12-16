import { useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  History,
  PenLine,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { SKILL_LABEL } from '../../data/constants.js'
import { cn } from '../../lib/cn.js'
import Avatar from '../ui/Avatar.jsx'
import Button from '../ui/Button.jsx'
import Pill from '../ui/Pill.jsx'
import Switch from '../ui/Switch.jsx'

export default function EmployeeCard({ employee, onEdit, onHistory, onDelete, onToggle }) {
  const [expanded, setExpanded] = useState(false)
  const attributes = [
    ['人设性格', employee.persona],
    ['专业领域', employee.expertise],
    ['思考风格', employee.thinkingStyle],
    ['决策倾向', employee.decisionBias],
  ]

  return (
    <article
      className={cn(
        'flex flex-col rounded-xl border bg-white p-4 shadow-card transition-shadow hover:shadow-soft',
        employee.enabled ? 'border-line' : 'border-line bg-slate-50/70',
      )}
    >
      <div className="flex items-start gap-3">
        <Avatar employee={employee} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-ink">{employee.name}</h3>
            <span className="text-[11.5px] text-ink-subtle">· {employee.role}</span>
            <Pill tone="neutral" className="text-[10px]">{employee.roleCategory}</Pill>
          </div>
          <div className="mt-1 text-[10.5px] text-ink-subtle">
            {employee.enabled ? '在编 · 可参与新任务' : '已停用 · 不参与新任务'}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Switch
            checked={employee.enabled}
            onChange={() => onToggle(employee.id)}
            label={`切换 ${employee.name} 的启用状态`}
          />
          <span className="text-[10px] text-ink-subtle">{employee.enabled ? '已启用' : '已停用'}</span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Pill tone="brand" className="font-mono text-[10px]">
          <Cpu size={11} />
          {employee.model}
        </Pill>
        {(employee.skills || []).map((skillId) => (
          <span
            key={skillId}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-slate-50 px-2 py-0.5 text-[10.5px] text-ink-muted"
          >
            <Sparkles size={10} className="text-brand" />
            {SKILL_LABEL[skillId] || skillId}
          </span>
        ))}
      </div>

      <p className="mt-3 line-clamp-2 text-xs leading-5 text-ink-muted">{employee.persona}</p>

      {expanded ? (
        <div className="mt-3 space-y-2.5 border-t border-line pt-3">
          {attributes.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[58px_minmax(0,1fr)] gap-2 text-xs leading-5">
              <span className="text-[10.5px] text-ink-subtle">{label}</span>
              <span className="text-ink-muted">{value || '未填写'}</span>
            </div>
          ))}
          <div className="rounded-lg border border-rose-100 bg-challenge-soft/50 px-2.5 py-2 text-[11px] leading-5 text-ink-muted">
            <span className="font-semibold text-challenge">发言规则（禁止盲从）：</span>
            {employee.speakingRule}
          </div>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className="mt-3 inline-flex w-fit items-center gap-1 rounded text-[10.5px] font-medium text-brand transition-colors hover:text-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
      >
        {expanded ? '收起核心属性' : '展开核心属性'}
        {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
      </button>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <div className="flex flex-wrap gap-0.5">
          <Button size="xs" variant="ghost" onClick={() => onEdit(employee)}>
            <PenLine size={12} />
             编辑档案与行为规范
          </Button>
          <Button size="xs" variant="ghost" onClick={() => onHistory(employee)}>
            <History size={12} />
            历史参会记录
          </Button>
        </div>
        <Button
          size="xs"
          variant="ghost"
          className="text-challenge hover:bg-challenge-soft hover:text-challenge"
          onClick={() => onDelete(employee)}
        >
          <Trash2 size={12} />
          删除
        </Button>
      </div>
    </article>
  )
}
