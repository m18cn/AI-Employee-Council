import { useEffect, useRef, useState } from 'react'
import { Ban, Check, ChevronDown, Lock, Menu, Pause, Play, Plus, RefreshCw, Send } from 'lucide-react'
import { ACTIVE_STATUSES, FLOW_STEPS } from '../../data/constants.js'
import { cn } from '../../lib/cn.js'
import { useApp } from '../../state/AppContext.jsx'
import Button from '../ui/Button.jsx'
import Modal from '../ui/Modal.jsx'
import PromptDirectionPicker from '../ui/PromptDirectionPicker.jsx'
import StatusBadge, { STATUS_META } from '../ui/StatusBadge.jsx'

export function stageStepIndex(task) {
  if (!task) return 0
  if (task.status === 'PAUSED') {
    if (task.pausedFrom === 'VOTING' || task.pausedFrom === 'PLANNING') return 5
    if (task.pausedFrom === 'PROPOSING') return 4
    if (task.pausedFrom === 'ANALYZING') return 1
    return 3
  }
  if (['APPROVED', 'PENDING_APPROVAL', 'IN_EXECUTION', 'COMPLETED'].includes(task.status)) return 6
  if (task.status === 'PLANNING') return 5
  if (task.status === 'VOTING') return 5
  if (task.status === 'PROPOSING') return 4
  if (task.status === 'DISCUSSING') return 3
  if (task.status === 'ANALYZING' || task.status === 'TEAM_BUILDING') return 1
  return 0
}

function TaskStepper({ task }) {
  if (!task) return null
  const current = stageStepIndex(task)
  const approved = ['APPROVED', 'IN_EXECUTION', 'COMPLETED'].includes(task.status)
  const paused = task.status === 'PAUSED'
  return (
    <div className="no-scrollbar flex min-w-max items-center gap-1.5 overflow-x-auto px-1 py-1" role="list" aria-label="任务状态机进度">
      {FLOW_STEPS.map((step, index) => {
        const done = approved || index < current
        const active = !approved && index === current
        const label = step.key === 'debate'
          ? `${step.label}${task.currentRound ? ` (Round ${task.currentRound}/${task.maxRounds})` : ''}`
          : step.label
        return (
          <div key={step.key} className="flex items-center gap-1.5" role="listitem">
            {index > 0 ? (
              <span className={cn('h-px w-3', index <= current || approved ? 'bg-brand/40' : 'bg-line')} aria-hidden="true" />
            ) : null}
            <div
              className={cn(
                'flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] leading-4 transition-colors',
                done && 'border-approved/25 bg-approved-soft text-approved',
                active && !paused && 'border-brand/30 bg-brand-soft font-semibold text-brand',
                active && paused && 'border-slate-200 bg-slate-100 font-semibold text-slate-600',
                !done && !active && 'border-transparent text-ink-subtle',
              )}
              aria-current={active ? 'step' : undefined}
            >
              <span
                className={cn(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-semibold tabular-nums',
                  done && 'border-approved/30 bg-approved text-white',
                  active && !paused && 'border-brand bg-brand text-white',
                  active && paused && 'border-slate-400 bg-slate-500 text-white',
                  !done && !active && 'border-line-strong bg-white text-ink-subtle',
                )}
              >
                {done ? <Check size={10} strokeWidth={3} /> : index + 1}
              </span>
              <span className="whitespace-nowrap">{label}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export default function TopBar({ onOpenRoundtableList }) {
  const { activeTask, tasks, switchTask, togglePause, addRequirement, retryTask, cancelTask } = useApp()
  const [requirementOpen, setRequirementOpen] = useState(false)
  const [requirementText, setRequirementText] = useState('')
  const [requirementDirections, setRequirementDirections] = useState([])
  const [cancelOpen, setCancelOpen] = useState(false)
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const switcherRef = useRef(null)

  useEffect(() => {
    if (!switcherOpen) return undefined
    const onPointerDown = (event) => {
      if (!switcherRef.current?.contains(event.target)) setSwitcherOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setSwitcherOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [switcherOpen])

  if (!activeTask) return null

  const paused = activeTask.status === 'PAUSED'
  const pendingCount = tasks.filter((task) => !task.archived && task.status === 'PENDING_APPROVAL').length
  const canPause = ACTIVE_STATUSES.includes(activeTask.status) || paused
  const locked = ['APPROVED', 'IN_EXECUTION', 'COMPLETED', 'CANCELLED'].includes(activeTask.status)
  const canAdd = !locked
  const canCancel = !locked
  const failed = activeTask.status === 'FAILED'

  const closeModal = () => {
    setRequirementOpen(false)
    setRequirementText('')
    setRequirementDirections([])
  }

  const submitRequirement = async () => {
    if (await addRequirement(activeTask.id, requirementText, { promptTemplateIds: requirementDirections })) closeModal()
  }

  const submitCancel = async () => {
    if (await cancelTask(activeTask.id)) setCancelOpen(false)
  }

  return (
    <>
      <header className="relative z-30 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-white/95 px-5 py-2.5 backdrop-blur min-[1680px]:flex-nowrap">
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 min-[1680px]:max-w-[380px] min-[1680px]:flex-none">
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-subtle">当前圆桌</span>
            <div className="relative min-w-0" ref={switcherRef}>
              <button
                type="button"
                onClick={() => setSwitcherOpen((open) => !open)}
                aria-haspopup="listbox"
                aria-expanded={switcherOpen}
                aria-label={`切换当前圆桌，当前为 ${activeTask.title}`}
                title={activeTask.title}
                className="flex min-w-0 max-w-[260px] items-center gap-1 rounded-md px-1 py-0.5 text-[13px] font-semibold text-ink transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
              >
                <span className="truncate">{activeTask.title}</span>
                <ChevronDown size={13} className="shrink-0 text-ink-subtle" />
              </button>
              {switcherOpen ? (
                <div
                  role="listbox"
                  aria-label="圆桌列表"
                  className="absolute left-0 top-full z-40 mt-1 w-[320px] max-w-[80vw] rounded-xl border border-line bg-white p-1 shadow-soft"
                >
                  <div className="max-h-80 overflow-y-auto">
                    {tasks.map((task) => {
                      const selected = task.id === activeTask.id
                      const meta = STATUS_META[task.status]
                      return (
                        <button
                          key={task.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            if (!selected) switchTask(task.id)
                            setSwitcherOpen(false)
                          }}
                          className={cn(
                            'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
                            selected ? 'bg-brand-soft' : 'hover:bg-slate-50',
                          )}
                        >
                          <span className="min-w-0 flex-1">
                            <span className={cn('block truncate text-[12px] font-medium', selected ? 'text-brand' : 'text-ink')}>
                              {task.title || '未命名圆桌'}
                            </span>
                            <span className="mt-0.5 block text-[10.5px] text-ink-subtle">
                              {meta?.label || task.status}
                              {task.archived ? ' · 已归档' : ''}
                              {task.parentTaskId ? ' · 派生' : ''}
                            </span>
                          </span>
                          {selected ? <Check size={13} className="shrink-0 text-brand" /> : null}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : null}
            </div>
            <StatusBadge status={activeTask.status} />
            <button
              type="button"
              onClick={() => onOpenRoundtableList?.()}
              className="ml-auto rounded-md p-1 text-ink-subtle transition-colors hover:bg-slate-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 lg:hidden"
              aria-label="打开圆桌列表"
              title="打开圆桌列表"
            >
              <Menu size={16} />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {failed ? (
              <Button
                size="xs"
                variant="outline"
                onClick={() => retryTask(activeTask.id)}
                title="从断点继续运行失败的任务"
              >
                <RefreshCw size={12} />
                从断点重试
              </Button>
            ) : null}
            <Button
              size="xs"
              variant="ghost"
              disabled={!canPause}
              onClick={() => togglePause(activeTask.id)}
              title={paused ? '继续讨论' : '暂停讨论（保留上下文与消息）'}
            >
              {paused ? <Play size={12} /> : <Pause size={12} />}
              {paused ? '继续讨论' : '暂停讨论'}
            </Button>
            <Button
              size="xs"
              variant="outline"
              disabled={!canAdd}
              onClick={() => setRequirementOpen(true)}
              title={canAdd ? '以老板身份追加补充要求' : '已批准任务不可追加需求'}
            >
              <Plus size={12} />
              老板追加需求
            </Button>
            <Button
              size="xs"
              variant="ghost"
              disabled={!canCancel}
              onClick={() => setCancelOpen(true)}
              title={canCancel ? '取消任务（保留历史记录，不可恢复）' : '当前任务不可取消'}
              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            >
              <Ban size={12} />
              取消任务
            </Button>
          </div>
        </div>

        <div className="order-3 w-full min-w-0 min-[1680px]:order-none min-[1680px]:w-auto min-[1680px]:flex-1">
          <TaskStepper task={activeTask} />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-medium',
              pendingCount
                ? 'border-amber-200 bg-revised-soft text-amber-800'
                : 'border-line bg-white text-ink-subtle',
            )}
            title={pendingCount ? `有 ${pendingCount} 个圆桌等待老板审批` : '当前没有等待审批的圆桌'}
          >
            待审批 {pendingCount} 桌
          </span>
          <div
            className="hidden shrink-0 items-center gap-1.5 rounded-full border border-amber-200 bg-revised-soft px-3 py-1.5 text-[11px] font-medium text-amber-800 xl:flex"
            title="AI 团队只负责分析与规划；未经老板审批不会执行任何外部动作"
          >
            <Lock size={12} />
            仅限分析与规划 · 未经老板审批禁止执行
          </div>
        </div>
      </header>

      <Modal
        open={requirementOpen}
        onClose={closeModal}
        title="老板追加需求"
        description="追加需求将开启新一轮讨论，不会覆盖任何历史轮次、消息、方案与投票记录。"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={closeModal}>取消</Button>
            <Button variant="primary" size="sm" disabled={!requirementText.trim()} onClick={submitRequirement}>
              <Send size={13} />
              发送并开启新一轮讨论
            </Button>
          </>
        }
      >
        <label className="block text-xs font-medium text-ink-muted" htmlFor="topbar-requirement">补充要求 / 指定追问</label>
        <textarea
          id="topbar-requirement"
          value={requirementText}
          onChange={(event) => setRequirementText(event.target.value)}
          rows={4}
          autoFocus
          placeholder="例如：预算上限 10 万元，并要求优先考虑隐私合规。"
          className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-[13px] leading-6 text-ink outline-none transition placeholder:text-ink-subtle/70 focus:border-brand focus:ring-2 focus:ring-brand/15"
        />
        <p className="mt-2 text-[11px] leading-5 text-ink-subtle">
          当前任务：{activeTask.title} · 第 {Math.max(1, (activeTask.currentRound || 0) + 1)} 轮
        </p>
        <div className="mt-3">
          <PromptDirectionPicker
            compact
            value={requirementDirections}
            onChange={setRequirementDirections}
            idPrefix="topbar-direction"
          />
        </div>
      </Modal>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="取消任务"
        description="取消后工作流将停止，当前消息、方案与检查点保留，但任务无法继续运行。"
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setCancelOpen(false)}>暂不取消</Button>
            <Button variant="danger" size="sm" onClick={submitCancel}>
              <Ban size={13} />
              确认取消任务
            </Button>
          </>
        }
      >
        <p className="text-xs leading-6 text-ink-muted">
          确认取消任务 <span className="font-semibold text-ink">{activeTask.title}</span> 吗？已生成的历史消息、方案与投票记录不会被删除。
        </p>
      </Modal>
    </>
  )
}
