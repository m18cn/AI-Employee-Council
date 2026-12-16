import { useMemo, useState } from 'react'
import { Check, Rocket, ShieldCheck, Sparkles } from 'lucide-react'
import { EXAMPLE_REQUIREMENT } from '../../data/constants.js'
import { cn } from '../../lib/cn.js'
import { useApp } from '../../state/AppContext.jsx'
import Avatar from '../ui/Avatar.jsx'
import Button from '../ui/Button.jsx'
import PromptDirectionPicker from '../ui/PromptDirectionPicker.jsx'
import Switch from '../ui/Switch.jsx'

const inputClass =
  'h-9 w-full rounded-lg border border-line bg-white px-3 text-[13px] text-ink outline-none transition placeholder:text-ink-subtle/70 focus:border-brand focus:ring-2 focus:ring-brand/15'

const selectClass =
  'h-9 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15'

export default function NewTaskPanel() {
  const { employees, createTask } = useApp()
  const enabledEmployees = useMemo(() => employees.filter((employee) => employee.enabled), [employees])
  const [title, setTitle] = useState('')
  const [requirement, setRequirement] = useState('')
  const [selected, setSelected] = useState(() => new Set(enabledEmployees.slice(0, 4).map((employee) => employee.id)))
  const [maxRounds, setMaxRounds] = useState(3)
  const [minProposals, setMinProposals] = useState(2)
  const [enforceIndependent, setEnforceIndependent] = useState(true)
  const [directions, setDirections] = useState([])
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const fillExample = () => {
    setRequirement(EXAMPLE_REQUIREMENT)
    setError('')
  }

  const toggle = (id) => {
    setError('')
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const submit = async (event) => {
    event.preventDefault()
    if (submitting) return
    if (requirement.trim().length < 4) {
      setError('请填写客户原始需求（至少 4 个字符）')
      return
    }
    if (selected.size < 2) {
      setError('至少选择 2 名参与员工，圆桌讨论才能形成交叉观点')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      await createTask({
        title,
        requirement,
        employeeIds: [...selected],
        maxRounds,
        minProposals,
        enforceIndependentAnalysis: enforceIndependent,
        promptTemplateIds: directions,
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-xl border border-line bg-white p-4 shadow-card xl:sticky xl:top-6"
      aria-label="新建客户需求"
    >
      <div>
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-blue-200 bg-brand-soft text-brand">
            <Rocket size={14} />
          </span>
          <h2 className="text-sm font-semibold text-ink">新建客户需求</h2>
        </div>
        <p className="mt-1.5 text-[11px] leading-5 text-ink-subtle">快速发起一场多 Agent 圆桌决策，历史上下文自动隔离。</p>
      </div>

      {error ? (
        <div className="rounded-lg border border-rose-200 bg-challenge-soft px-3 py-2 text-[11.5px] text-challenge" role="alert">
          {error}
        </div>
      ) : null}

      <div>
        <label htmlFor="new-task-title" className="text-xs font-medium text-ink-muted">任务标题</label>
        <input
          id="new-task-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="例如：AI 记账产品开发方案"
          className={cn(inputClass, 'mt-1.5')}
        />
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="new-task-requirement" className="text-xs font-medium text-ink-muted">客户原始需求</label>
          <button
            type="button"
            onClick={fillExample}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-brand transition-colors hover:text-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 rounded"
          >
            <Sparkles size={11} />
            填入记账产品示例
          </button>
        </div>
        <textarea
          id="new-task-requirement"
          value={requirement}
          onChange={(event) => setRequirement(event.target.value)}
          rows={4}
          placeholder="把客户提出的原始需求完整写在这里…"
          className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-[13px] leading-6 text-ink outline-none transition placeholder:text-ink-subtle/70 focus:border-brand focus:ring-2 focus:ring-brand/15"
        />
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-ink-muted">指派参与员工</span>
          <span className="font-mono text-[10.5px] tabular-nums text-ink-subtle">已选 {selected.size} 人</span>
        </div>
        {enabledEmployees.length ? (
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {enabledEmployees.map((employee) => {
              const checked = selected.has(employee.id)
              return (
                <button
                  key={employee.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggle(employee.id)}
                  className={cn(
                    'relative flex min-w-0 items-start gap-2 rounded-lg border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
                    checked
                      ? 'border-brand/40 bg-brand-soft/70 ring-1 ring-brand/10'
                      : 'border-line bg-white hover:border-line-strong hover:bg-slate-50',
                  )}
                >
                  <Avatar employee={employee} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1">
                      <span className="truncate text-[11.5px] font-semibold text-ink">{employee.name}</span>
                      <span className="truncate text-[10px] text-ink-subtle">{employee.role}</span>
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[9.5px] text-ink-subtle">{employee.model}</span>
                  </span>
                  {checked ? (
                    <span className="absolute right-1.5 top-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-brand text-white">
                      <Check size={9} strokeWidth={3} />
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        ) : (
          <div className="mt-1.5 rounded-lg border border-dashed border-line px-3 py-3 text-[11.5px] text-ink-subtle">
            暂无启用的 AI 员工，请先前往「AI 员工档案」启用至少 2 名员工。
          </div>
        )}
      </div>

      <PromptDirectionPicker
        value={directions}
        onChange={setDirections}
        idPrefix="new-task-direction"
      />

      <div className="rounded-lg border border-line bg-slate-50/60 p-3">
        <div className="mb-2 text-xs font-medium text-ink-muted">讨论规则预设</div>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="block">
            <span className="text-[10.5px] text-ink-subtle">最大辩论轮次</span>
            <select value={maxRounds} onChange={(event) => setMaxRounds(Number(event.target.value))} className={cn(selectClass, 'mt-1')}>
              {[2, 3, 4, 5].map((value) => (
                <option key={value} value={value}>{value} 轮{value === 3 ? '（推荐）' : ''}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[10.5px] text-ink-subtle">最低生成方案数</span>
            <select value={minProposals} onChange={(event) => setMinProposals(Number(event.target.value))} className={cn(selectClass, 'mt-1')}>
              {[2, 3, 4].map((value) => (
                <option key={value} value={value}>≥ {value} 个</option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11.5px] font-medium text-ink">强制独立分析</div>
            <div className="text-[10px] leading-4 text-ink-subtle">分析完成前互不可见，杜绝从众偏差</div>
          </div>
          <Switch checked={enforceIndependent} onChange={setEnforceIndependent} label="强制独立分析" />
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-blue-100 bg-brand-soft/60 px-3 py-2.5 text-[10.5px] leading-5 text-ink-muted">
        <ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand" />
        <span>每次新任务自动隔离历史讨论上下文，防止跨项目记忆污染。AI 团队仅分析与规划，未经老板审批不会执行任何动作。</span>
      </div>

      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={enabledEmployees.length < 2 || submitting}>
        <Rocket size={15} />
        {submitting ? '正在启动…' : '启动圆桌决策工作流'}
      </Button>
    </form>
  )
}
