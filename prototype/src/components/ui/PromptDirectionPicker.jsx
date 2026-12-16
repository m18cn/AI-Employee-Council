import { useMemo, useState } from 'react'
import { ChevronDown, Compass, X } from 'lucide-react'
import { PRESET_TEMPLATES } from '../../data/promptTemplates.js'
import { cn } from '../../lib/cn.js'

export default function PromptDirectionPicker({
  value = [],
  onChange,
  compact = false,
  disabled = false,
  idPrefix = 'direction',
}) {
  const [open, setOpen] = useState(false)
  const selected = useMemo(() => new Set(value), [value])
  const selectedTemplates = useMemo(
    () => PRESET_TEMPLATES.filter((template) => selected.has(template.id)),
    [selected],
  )

  const toggle = (id) => {
    if (disabled) return
    onChange(selected.has(id) ? value.filter((item) => item !== id) : [...value, id])
  }

  const remove = (id) => {
    if (disabled) return
    onChange(value.filter((item) => item !== id))
  }

  return (
    <div className="rounded-lg border border-line bg-slate-50/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
          <Compass size={13} className="text-brand" />
          讨论方向（可选）
          <span className="text-[10.5px] font-normal text-ink-subtle">· 已选 {value.length} 个</span>
        </div>
        <button
          type="button"
          disabled={disabled}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px] font-medium text-brand transition-colors hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 disabled:cursor-not-allowed disabled:text-slate-300"
        >
          {open ? '收起模板' : '选择模板'}
          <ChevronDown size={12} className={cn('transition-transform', open && 'rotate-180')} />
        </button>
      </div>

      {selectedTemplates.length ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {selectedTemplates.map((template) => (
            <span
              key={template.id}
              title={template.body}
              className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-white px-2 py-0.5 text-[10.5px] text-brand"
            >
              <span>{template.name}</span>
              <button
                type="button"
                disabled={disabled}
                aria-label={`移除讨论方向 ${template.name}`}
                onClick={() => remove(template.id)}
                className="rounded-full text-brand/70 transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:text-slate-300"
              >
                <X size={10} />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-1.5 text-[10.5px] leading-4 text-ink-subtle">
          不选择时按各岗位独立判断；选择 1 个或多个模板可为本次圆桌指定额外思考角度。
        </p>
      )}

      {open ? (
        <div
          className={cn(
            'mt-2 space-y-1.5 overflow-y-auto rounded-lg border border-line bg-white p-2',
            compact ? 'max-h-40' : 'max-h-56',
          )}
        >
          <p className="px-1 text-[10px] leading-4 text-ink-subtle">
            内置 24 条默认模板；模板正文将作为本次任务的讨论方向注入员工独立分析、讨论与方案草案提示词。
          </p>
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {PRESET_TEMPLATES.map((template) => (
              <label
                key={template.id}
                htmlFor={`${idPrefix}-${template.id}`}
                className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-slate-50"
              >
                <input
                  id={`${idPrefix}-${template.id}`}
                  type="checkbox"
                  disabled={disabled}
                  checked={selected.has(template.id)}
                  onChange={() => toggle(template.id)}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-blue-600"
                />
                <span className="min-w-0">
                  <span className="block truncate text-[11.5px] font-medium text-ink">{template.name}</span>
                  <span className="block truncate text-[10px] text-ink-subtle">
                    {template.domain}
                    {template.stage ? ` · ${template.stage}` : ''}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
