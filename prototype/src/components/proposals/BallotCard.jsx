import { CheckCircle2, Lock, Quote, ShieldAlert } from 'lucide-react'
import Avatar from '../ui/Avatar.jsx'
import Pill from '../ui/Pill.jsx'

export default function BallotCard({ employee, ballot, proposals, task }) {
  const revealed = Boolean(task.voteStatus?.revealed)
  const submitted = (task.voteStatus?.submitted || []).includes(employee.id)
  const preferred = proposals.find((proposal) => proposal.id === ballot?.preferredProposalId)

  if (!revealed) {
    return (
      <div className="rounded-xl border border-line bg-white p-3.5 shadow-card">
        <div className="flex items-center gap-2.5">
          <Avatar employee={employee} size="sm" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink">{employee.name}</div>
            <div className="text-[10.5px] text-ink-subtle">{employee.role}</div>
          </div>
          <Pill tone={submitted ? 'neutral' : 'revised'} className="ml-auto">
            {submitted ? <Lock size={11} /> : null}
            {submitted ? '已密封提交' : '尚未提交'}
          </Pill>
        </div>
        <div className="mt-3 rounded-lg border border-dashed border-line bg-slate-50/70 px-3 py-3 text-[11px] leading-5 text-ink-subtle">
          {submitted
            ? '选票已密封提交：评分、首选方案与理由将在全部员工提交后统一揭晓。'
            : '等待该员工在独立上下文中完成评分；未提交不会计入有效选票。'}
        </div>
      </div>
    )
  }

  if (!ballot) {
    return (
      <div className="rounded-xl border border-line bg-white p-3.5 shadow-card">
        <div className="flex items-center gap-2.5">
          <Avatar employee={employee} size="sm" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink">{employee.name}</div>
            <div className="text-[10.5px] text-ink-subtle">{employee.role}</div>
          </div>
          <Pill tone="challenge" className="ml-auto">未提交</Pill>
        </div>
        <p className="mt-2 text-[11px] text-ink-subtle">该员工没有提交有效选票，不计入统计。</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-white p-3.5 shadow-card">
      <div className="flex items-center gap-2.5">
        <Avatar employee={employee} size="sm" />
        <div className="min-w-0">
          <div className="text-xs font-semibold text-ink">{employee.name}</div>
          <div className="text-[10.5px] text-ink-subtle">{employee.role}</div>
        </div>
        <Pill tone="brand" className="ml-auto">
          <CheckCircle2 size={11} />
          首选：{preferred?.title || ballot.preferredProposalId}
        </Pill>
      </div>
      <div className="rounded-lg border border-line bg-slate-50/70 px-3 py-2.5">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
          <Quote size={11} />
          投票理由 · Justification
        </div>
        <p className="mt-1.5 text-xs leading-5 text-ink">{ballot.rationale}</p>
      </div>
      {ballot.opposition ? (
        <div className="rounded-lg border border-rose-200 bg-challenge-soft px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-challenge">
            <ShieldAlert size={11} />
            保留反对意见 / 风险提示
          </div>
          <p className="mt-1.5 text-xs leading-5 text-ink">{ballot.opposition}</p>
        </div>
      ) : (
        <div className="px-1 text-[10.5px] text-ink-subtle">无保留反对意见</div>
      )}
    </div>
  )
}
