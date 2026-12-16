import { Lock, ShieldCheck } from 'lucide-react'
import { DIMENSIONS } from '../../data/constants.js'
import { computeProposalStats, formatScore } from '../../lib/scoring.js'
import { useApp } from '../../state/AppContext.jsx'
import Avatar from '../ui/Avatar.jsx'
import Button from '../ui/Button.jsx'
import Pill from '../ui/Pill.jsx'

export default function VotingMatrix({ proposal, task, employees }) {
  const { revealVoting, remote } = useApp()
  const revealed = Boolean(task.voteStatus?.revealed)
  const submitted = task.voteStatus?.submitted?.length || 0
  const total = task.employeeIds.length
  const stats = computeProposalStats(proposal, task.employeeIds)
  const orderedEmployees = task.employeeIds
    .map((id) => employees.find((employee) => employee.id === id))
    .filter(Boolean)

  return (
    <section className="rounded-xl border border-line bg-white p-4 shadow-card" aria-label="多维加权投票矩阵">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">多维加权独立投票矩阵</h2>
          <p className="mt-1 text-[11px] leading-5 text-ink-subtle">
            当前查看：<span className="font-medium text-ink-muted">{proposal.title}</span> · 透明可审计，展示每位员工的 1–10 原始打分与维度加权均分
          </p>
        </div>
        {revealed ? (
          <Pill tone="approved">
            <ShieldCheck size={11} />
            投票已全部提交并揭晓 · 结果已锁定
          </Pill>
        ) : (
          <Pill tone="neutral">
            <Lock size={11} />
            密封投票中 · {submitted}/{total} 已提交
          </Pill>
        )}
      </div>

      {!revealed ? (
        <div className="mt-4">
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line bg-slate-50/70 px-4 py-6 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500">
              <Lock size={16} />
            </span>
            <div className="text-xs font-semibold text-ink">
              选票密封中 · {submitted}/{total} 已密封提交
            </div>
            <p className="max-w-lg text-[11px] leading-5 text-ink-subtle">
              每名员工在看不到他人评分与理由的独立会话中提交选票；全部提交后统一揭晓，杜绝从众偏差。已提交 {submitted} 张，尚缺 {Math.max(0, total - submitted)} 张。
            </p>
            <div className="mt-1 h-1.5 w-64 max-w-full overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${total ? (submitted / total) * 100 : 0}%` }} />
            </div>
            {!remote && task.status === 'VOTING' ? (
              <div className="mt-2 flex flex-col items-center gap-1">
                <Button size="sm" variant="outline" onClick={() => revealVoting(task.id)}>
                  模拟最后一位员工提交并揭晓
                </Button>
                <span className="text-[10px] text-ink-subtle">Mock 演示：第 {total} 位员工提交选票后统一揭晓结果</span>
              </div>
            ) : null}
            {remote ? (
              <span className="mt-2 text-[10px] text-ink-subtle">真实任务：全部员工独立提交后自动统一揭晓</span>
            ) : null}
            <div className="mt-3 flex flex-wrap justify-center gap-1.5 text-[10px] text-ink-subtle">
              {DIMENSIONS.map((dim) => (
                <span key={dim.key} className="rounded-full border border-line bg-white px-2 py-0.5">
                  {dim.label} {Math.round(dim.weight * 100)}%
                </span>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[680px] border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-[10.5px] text-ink-subtle">
                  <th className="border-b border-line px-3 py-2.5 text-left font-medium">评估维度与权重</th>
                  {orderedEmployees.map((employee) => (
                    <th key={employee.id} className="border-b border-line px-3 py-2.5 text-center font-medium">
                      <span className="inline-flex flex-col items-center gap-1">
                        <span className="flex items-center gap-1.5">
                          <Avatar employee={employee} size="xs" />
                          <span className="text-[11px] font-semibold text-ink">{employee.name}</span>
                        </span>
                        <span className="text-[10px] font-normal text-ink-subtle">{employee.role}</span>
                      </span>
                    </th>
                  ))}
                  <th className="border-b border-line bg-brand-soft/40 px-3 py-2.5 text-center font-medium text-brand">维度均分</th>
                </tr>
              </thead>
              <tbody>
                {DIMENSIONS.map((dim) => (
                  <tr key={dim.key} className="transition-colors hover:bg-slate-50/60">
                    <th scope="row" className="border-b border-line/70 px-3 py-2.5 text-left font-medium text-ink" title={dim.guide}>
                      <span className="flex items-center gap-2">
                        {dim.label}
                        <span className="rounded-full border border-blue-200 bg-brand-soft px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-brand">
                          {Math.round(dim.weight * 100)}%
                        </span>
                      </span>
                    </th>
                    {orderedEmployees.map((employee) => (
                      <td key={employee.id} className="border-b border-line/70 px-3 py-2.5 text-center font-mono text-[12px] tabular-nums text-ink">
                        {proposal.rawScores?.[employee.id]?.[dim.key] != null ? proposal.rawScores[employee.id][dim.key].toFixed(1) : '—'}
                      </td>
                    ))}
                    <td className="border-b border-line/70 bg-brand-soft/25 px-3 py-2.5 text-center font-mono text-[12px] font-semibold tabular-nums text-brand">
                      {formatScore(stats.dimensionAverages[dim.key])}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-brand-soft/50">
                  <th scope="row" className="px-3 py-3 text-left text-[11px] font-semibold text-ink">
                    个人加权分 / 综合得分
                  </th>
                  {orderedEmployees.map((employee) => (
                    <td key={employee.id} className="px-3 py-3 text-center font-mono text-[13px] font-semibold tabular-nums text-ink">
                      {stats.employeeTotals?.[employee.id] != null ? formatScore(stats.employeeTotals[employee.id]) : '—'}
                    </td>
                  ))}
                  <td className="px-3 py-3 text-center">
                    <span className="font-mono text-[18px] font-semibold tabular-nums text-brand">{formatScore(stats.overall)}</span>
                    <span className="ml-1 text-[10px] text-ink-subtle">/ 10</span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] leading-5 text-ink-subtle">
            <span>总分 S = Σ 权重 × 维度平均分（1–10 分）；弃权票不计入平均分，但保留记录。</span>
            <span className="font-mono tabular-nums">有效选票 {task.voteStatus?.submitted?.length || 0}/{total}</span>
          </div>
        </>
      )}
    </section>
  )
}
