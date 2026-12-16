import { useState } from 'react'
import { CheckCircle2, Clock, Lock, RotateCcw, ShieldCheck } from 'lucide-react'
import { formatScore, rankProposals } from '../../lib/scoring.js'
import { cn } from '../../lib/cn.js'
import { useApp } from '../../state/AppContext.jsx'
import Button from '../ui/Button.jsx'
import Pill from '../ui/Pill.jsx'

function toLocalInput(value) {
  const date = value ? new Date(value) : new Date()
  if (Number.isNaN(date.getTime())) return toLocalInput('')
  const pad = (number) => String(number).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function formatOutcomeTime(value) {
  const date = value ? new Date(value) : null
  if (!date || Number.isNaN(date.getTime())) return value || '—'
  return date.toLocaleString('zh-CN', { hour12: false })
}

export default function BossDecisionFooter({ task, proposal, revealed, approved, rank, overall }) {
  const { approveProposal, saveFinalOutcome, reopenTask, setSelectedProposalId, showToast, goToPage } = useApp()
  const [note, setNote] = useState('')
  const [outcomeOpen, setOutcomeOpen] = useState(false)
  const [outcomeSaving, setOutcomeSaving] = useState(false)
  const [outcomeForm, setOutcomeForm] = useState({
    actualResults: '', lessons: '', bossEvaluation: '', evaluatedAt: toLocalInput(''),
  })
  const proposals = task.proposals || []
  const approval = approved ? task.approval : null
  const outcome = task.finalOutcome && typeof task.finalOutcome === 'object'
    ? task.finalOutcome
    : { status: 'pending', actualResults: '', lessons: '', bossEvaluation: '', evaluatedAt: null }
  const canApprove = revealed && !approved && task.status === 'PENDING_APPROVAL' && Boolean(proposal)
  const canSwitch = proposals.length > 1 && !approved
  const planning = task.status === 'PLANNING'

  const handleSwitch = () => {
    if (!canSwitch) return
    const currentIndex = proposals.findIndex((item) => item.id === proposal.id)
    const next = proposals[(currentIndex + 1) % proposals.length]
    setSelectedProposalId(next.id)
    showToast(`已切换候选方案：${next.title}，确认后点击批准`, 'info')
  }

  const handleApprove = async () => {
    if (!canApprove) return
    const ok = await approveProposal(task.id, proposal.id, note)
    if (ok) setNote('')
  }

  const openOutcomeEditor = () => {
    setOutcomeForm({
      actualResults: outcome.actualResults || '',
      lessons: outcome.lessons || '',
      bossEvaluation: outcome.bossEvaluation || '',
      evaluatedAt: toLocalInput(outcome.evaluatedAt),
    })
    setOutcomeOpen(true)
  }

  const submitOutcome = async () => {
    setOutcomeSaving(true)
    try {
      const parsed = outcomeForm.evaluatedAt ? new Date(outcomeForm.evaluatedAt) : new Date()
      const evaluatedAt = Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString()
      const ok = await saveFinalOutcome(task.id, { ...outcomeForm, evaluatedAt })
      if (ok) setOutcomeOpen(false)
    } finally {
      setOutcomeSaving(false)
    }
  }

  const ranked = rankProposals(proposals, task.employeeIds)
  const top = ranked[0]

  return (
    <div className="sticky bottom-0 z-20 border-t border-line bg-white/95 px-6 py-3 shadow-[0_-4px_16px_rgba(15,23,42,0.05)] backdrop-blur">
      <div className="mx-auto flex w-full max-w-[1500px] flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {approved ? (
              <Pill tone="approved">
                <ShieldCheck size={11} />
                老板已批准并锁定计划
              </Pill>
            ) : planning ? (
              <Pill tone="analysis">
                <Clock size={11} />
                投票已揭晓 · 执行计划生成中
              </Pill>
            ) : revealed ? (
              <Pill tone="revised">
                <Clock size={11} />
                等待老板最终拍板
              </Pill>
            ) : (
              <Pill tone="neutral">
                <Lock size={11} />
                密封投票进行中 · 审批尚未开启
              </Pill>
            )}
            {approved && approval ? (
              <span className="text-xs font-semibold text-ink">{approval.proposalTitle}</span>
            ) : proposal ? (
              <span className="text-xs font-semibold text-ink">
                {proposal.title}
                {revealed && rank ? (
                  <span className="ml-1.5 font-mono text-[10.5px] font-normal text-ink-subtle">
                    RANK {String(rank).padStart(2, '0')} · {formatScore(overall)} / 10
                  </span>
                ) : null}
              </span>
            ) : null}
            {approved && approval?.note ? (
              <span className="text-[11px] text-ink-subtle">批注：{approval.note}</span>
            ) : null}
            {!approved && revealed && top ? (
              <span className="hidden text-[10.5px] text-ink-subtle md:inline">
                领先第二名 {ranked[1] ? `+${formatScore(top.stats.overall - ranked[1].stats.overall)} 分` : '—'}
              </span>
            ) : null}
          </div>
          <div className="mt-2">
            {approved ? (
              <>
                <div className="flex h-9 items-center rounded-lg border border-emerald-200 bg-approved-soft px-3 text-xs text-approved">
                  已锁定批准方案「{approval.proposalTitle}」{approval.approvedAt ? ` · ${approval.approvedAt}` : ''}；如需调整请先打回重新讨论。
                </div>
                <section className="mt-2 rounded-lg border border-line bg-white px-3 py-2.5" aria-label="决策最终结果">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11.5px] font-semibold text-ink">最终结果</span>
                      <span className={cn(
                        'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium',
                        outcome.status === 'completed'
                          ? 'border-emerald-200 bg-approved-soft text-approved'
                          : 'border-amber-200 bg-amber-50 text-amber-700',
                      )}>
                        {outcome.status === 'completed' ? '已记录' : '待补充'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={openOutcomeEditor}
                      className="rounded-md border border-line px-2 py-1 text-[10.5px] font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
                    >
                      {outcome.status === 'completed' ? '修改最终结果' : '录入最终结果'}
                    </button>
                  </div>
                  {outcome.status === 'completed' && !outcomeOpen ? (
                    <dl className="mt-2 grid grid-cols-1 gap-2 text-[11px] leading-5 md:grid-cols-2">
                      <div><dt className="text-[10px] font-medium text-ink-subtle">实际结果</dt><dd className="text-ink-muted">{outcome.actualResults || '—'}</dd></div>
                      <div><dt className="text-[10px] font-medium text-ink-subtle">教训</dt><dd className="text-ink-muted">{outcome.lessons || '—'}</dd></div>
                      <div><dt className="text-[10px] font-medium text-ink-subtle">老板评价</dt><dd className="text-ink-muted">{outcome.bossEvaluation || '—'}</dd></div>
                      <div><dt className="text-[10px] font-medium text-ink-subtle">评价时间</dt><dd className="text-ink-muted">{formatOutcomeTime(outcome.evaluatedAt)}</dd></div>
                    </dl>
                  ) : null}
                  {outcome.status !== 'completed' && !outcomeOpen ? (
                    <p className="mt-1 text-[10.5px] leading-4 text-ink-subtle">尚未记录最终结果。批准后录入实际结果、教训、老板评价与评价时间。</p>
                  ) : null}
                  {outcomeOpen ? (
                    <div className="mt-2 space-y-2">
                      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        <label className="text-[10.5px] font-medium text-ink-muted">
                          实际结果 *
                          <textarea
                            rows={2}
                            value={outcomeForm.actualResults}
                            onChange={(event) => setOutcomeForm((prev) => ({ ...prev, actualResults: event.target.value }))}
                            className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11.5px] leading-5 text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                          />
                        </label>
                        <label className="text-[10.5px] font-medium text-ink-muted">
                          教训
                          <textarea
                            rows={2}
                            value={outcomeForm.lessons}
                            onChange={(event) => setOutcomeForm((prev) => ({ ...prev, lessons: event.target.value }))}
                            className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11.5px] leading-5 text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                          />
                        </label>
                        <label className="text-[10.5px] font-medium text-ink-muted">
                          老板评价
                          <textarea
                            rows={2}
                            value={outcomeForm.bossEvaluation}
                            onChange={(event) => setOutcomeForm((prev) => ({ ...prev, bossEvaluation: event.target.value }))}
                            className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11.5px] leading-5 text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                          />
                        </label>
                        <label className="text-[10.5px] font-medium text-ink-muted">
                          评价时间
                          <input
                            type="datetime-local"
                            value={outcomeForm.evaluatedAt}
                            onChange={(event) => setOutcomeForm((prev) => ({ ...prev, evaluatedAt: event.target.value }))}
                            className="mt-1 h-8 w-full rounded-lg border border-line bg-white px-2.5 text-[11.5px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                          />
                        </label>
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="secondary" size="sm" onClick={() => setOutcomeOpen(false)}>取消</Button>
                        <Button type="button" variant="primary" size="sm" disabled={outcomeSaving} onClick={submitOutcome}>
                          {outcomeSaving ? '保存中…' : '保存最终结果'}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </section>
              </>
            ) : (
              <input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                disabled={!canApprove}
                aria-label="老板审批批注"
                placeholder={
                  !revealed
                    ? '投票全部提交并揭晓后，老板可填写审批批注…'
                    : planning
                      ? '执行计划生成完成后进入老板审批，届时可填写批注…'
                    : task.status === 'PENDING_APPROVAL'
                      ? '填写老板审批批注（可选）：如预算上限、执行前置条件…'
                      : '当前任务状态不可审批'
                }
                className={cn(
                  'h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink outline-none transition placeholder:text-ink-subtle/70 focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-ink-subtle',
                )}
              />
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            disabled={!revealed || (!approved && task.status !== 'PENDING_APPROVAL')}
            title={!revealed ? '投票揭晓后才能打回重新讨论' : '打回当前方案并开启新一轮讨论'}
            onClick={() => reopenTask(task.id, '请针对当前方案的主要风险与反对意见重新论证并收敛。')}
          >
            <RotateCcw size={13} />
            打回重新讨论
          </Button>
          <Button
            variant="outline"
            size="md"
            disabled={!canSwitch}
            title={approved ? '已批准方案已锁定' : proposals.length < 2 ? '仅有一个候选方案' : '切换到另一个候选方案'}
            onClick={handleSwitch}
          >
            选择其他候选方案
          </Button>
          <Button
            variant="primary"
            size="md"
            disabled={!approved && !canApprove}
            title={
              approved
                ? '进入执行管理查看项目、阶段、任务与验收'
                : !revealed
                  ? '投票揭晓后才能审批'
                  : task.status !== 'PENDING_APPROVAL'
                    ? '当前任务状态不可审批'
                    : '批准当前方案并锁定执行计划'
            }
            onClick={approved ? () => goToPage('execution') : handleApprove}
          >
            {approved ? <CheckCircle2 size={14} /> : !revealed ? <Lock size={14} /> : <CheckCircle2 size={14} />}
            {approved ? '进入执行管理' : '批准采纳此方案并锁定计划'}
          </Button>
        </div>
      </div>
    </div>
  )
}
