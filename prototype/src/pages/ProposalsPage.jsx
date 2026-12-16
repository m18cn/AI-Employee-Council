import { ArrowRight, Lock, Vote } from 'lucide-react'
import BallotCard from '../components/proposals/BallotCard.jsx'
import BossDecisionFooter from '../components/proposals/BossDecisionFooter.jsx'
import PodiumCard from '../components/proposals/PodiumCard.jsx'
import ProposalDetails from '../components/proposals/ProposalDetails.jsx'
import VotingMatrix from '../components/proposals/VotingMatrix.jsx'
import Avatar from '../components/ui/Avatar.jsx'
import Button from '../components/ui/Button.jsx'
import Pill from '../components/ui/Pill.jsx'
import { STATUS_META } from '../components/ui/StatusBadge.jsx'
import { computeProposalStats, rankProposals } from '../lib/scoring.js'
import { cn } from '../lib/cn.js'
import { useApp } from '../state/AppContext.jsx'

function PreVotingState({ task, employees, goToPage }) {
  const label = STATUS_META[task.status]?.label || task.status
  const participants = task.employeeIds.map((id) => employees.find((employee) => employee.id === id)).filter(Boolean)
  return (
    <div className="flex min-h-full flex-col">
      <div className="mx-auto w-full max-w-[1500px] flex-1 space-y-5 px-6 py-6">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">方案与投票</h1>
          <p className="mt-1 text-xs leading-5 text-ink-muted">多维加权评分 · 独立密封投票 · 老板最终审批</p>
        </div>
        <div className="flex flex-col items-center rounded-xl border border-line bg-white px-6 py-12 text-center shadow-card">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-blue-200 bg-brand-soft text-brand">
            <Vote size={22} />
          </span>
          <h2 className="mt-4 text-base font-semibold text-ink">方案尚未冻结 · 当前处于「{label}」阶段</h2>
          <p className="mt-2 max-w-xl text-xs leading-6 text-ink-muted">
            圆桌讨论结束后，系统将冻结多个有实质差异的候选方案并进入独立密封投票；全部选票提交后统一揭晓，再由老板最终审批。
          </p>
          {task.status === 'PAUSED' ? (
            <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-[11.5px] text-slate-700">
              <Lock size={12} />
              任务已暂停，请在顶部状态栏点击「继续讨论」后恢复流程。
            </div>
          ) : null}
          {task.proposals?.length ? (
            <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-revised-soft/70 px-3 py-2 text-[11.5px] text-amber-800">
              上一轮候选方案与投票记录已归档保留，不会被本轮讨论覆盖；待本轮讨论结束后重新冻结方案。
            </div>
          ) : null}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button variant="primary" size="md" onClick={() => goToPage('roundtable')}>
              前往圆桌会议室
              <ArrowRight size={14} />
            </Button>
            <Button variant="secondary" size="md" onClick={() => goToPage('dashboard')}>返回决策工作台</Button>
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 rounded-xl border border-line bg-slate-50/70 px-4 py-3 text-[11px] text-ink-subtle">
            <div className="flex items-center">
              <div className="flex -space-x-2">
                {participants.slice(0, 6).map((employee) => (
                  <div key={employee.id} className="rounded-full ring-2 ring-white">
                    <Avatar employee={employee} size="sm" />
                  </div>
                ))}
              </div>
              <span className="ml-2 text-ink-muted">{participants.length} 名参与员工</span>
            </div>
            <span>·</span>
            <span className="font-mono tabular-nums">Round {task.currentRound || 0}/{task.maxRounds}</span>
            <span>·</span>
            <span>{task.messages?.length || 0} 条讨论消息</span>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function ProposalsPage() {
  const {
    activeTask, employees, selectedProposal, setSelectedProposalId, goToPage,
  } = useApp()

  if (!activeTask) {
    return <div className="p-6 text-sm text-ink-subtle">暂无任务，请先在决策工作台创建客户需求。</div>
  }
  const proposals = activeTask.proposals || []
  const stageAllowsProposals = ['VOTING', 'PLANNING', 'PENDING_APPROVAL', 'APPROVED', 'IN_EXECUTION', 'COMPLETED'].includes(activeTask.status)
  if (!proposals.length || !stageAllowsProposals) {
    return <PreVotingState task={activeTask} employees={employees} goToPage={goToPage} />
  }

  const revealed = Boolean(activeTask.voteStatus?.revealed)
  const ordered = revealed
    ? rankProposals(proposals, activeTask.employeeIds)
    : proposals.map((proposal) => ({ ...proposal, stats: computeProposalStats(proposal, activeTask.employeeIds) }))
  const margin = revealed && ordered.length >= 2 ? ordered[0].stats.overall - ordered[1].stats.overall : null
  const selectedEntry = ordered.find((proposal) => proposal.id === selectedProposal?.id) || ordered[0]
  const selectedRank = revealed ? ordered.findIndex((proposal) => proposal.id === selectedEntry.id) + 1 : null
  const approvedId = activeTask.approval?.status === 'approved' ? activeTask.approval.proposalId : null
  const submitted = activeTask.voteStatus?.submitted?.length || 0
  const total = activeTask.employeeIds.length

  return (
    <div className="flex min-h-full flex-col">
      <div className="mx-auto w-full max-w-[1500px] flex-1 space-y-5 px-6 py-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-ink">方案与投票</h1>
            <p className="mt-1 text-xs leading-5 text-ink-muted">
              多维加权评分矩阵 · 独立密封投票 · 老板最终审批 · 当前任务：{activeTask.title}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={revealed ? 'approved' : 'neutral'}>
              <Lock size={11} />
              {revealed ? `投票已揭晓 · ${submitted}/${total}` : `密封投票中 · ${submitted}/${total}`}
            </Pill>
            <Pill tone="neutral">上下文隔离已开启</Pill>
          </div>
        </div>

        <section aria-label="候选方案排行榜">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">候选方案排行榜</h2>
              <p className="mt-0.5 text-[11px] leading-5 text-ink-subtle">
                {revealed
                  ? '投票已全部提交并揭晓 · 按加权总分排序 · 点击任意方案卡片切换下方详情与评分剖析'
                  : `独立密封投票中 · ${submitted}/${total} 已密封提交，全部提交后统一揭晓`}
              </p>
            </div>
            {!revealed ? (
              <span className="inline-flex items-center gap-1.5 text-[10.5px] text-ink-subtle">
                <Lock size={11} />
                杜绝从众偏差
              </span>
            ) : null}
          </div>
          <div
            className={cn(
              'grid grid-cols-1 gap-4',
              ordered.length >= 3 ? 'md:grid-cols-3' : ordered.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-1',
            )}
          >
            {ordered.map((proposal, index) => (
              <PodiumCard
                key={proposal.id}
                proposal={proposal}
                stat={proposal.stats}
                rank={revealed ? index + 1 : null}
                revealed={revealed}
                selected={selectedEntry?.id === proposal.id}
                approved={approvedId === proposal.id}
                margin={margin}
                employees={employees}
                employeeIds={activeTask.employeeIds}
                onSelect={() => setSelectedProposalId(proposal.id)}
              />
            ))}
          </div>
        </section>

        <VotingMatrix proposal={selectedEntry} task={activeTask} employees={employees} />

        <section className="rounded-xl border border-line bg-white p-4 shadow-card" aria-label="员工投票理由与少数派异议">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">员工投票理由与少数派异议</h2>
              <p className="mt-1 text-[11px] leading-5 text-ink-subtle">
                {revealed ? '逐条可审计 · 每位员工的投票理由与保留反对意见并排展示' : '密封中 · 全部提交后统一展示投票理由与反对意见'}
              </p>
            </div>
            <Pill tone={revealed ? 'neutral' : 'neutral'}>
              {revealed ? `${total}/${total} 已揭晓` : `${submitted}/${total} 已提交`}
            </Pill>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
            {activeTask.employeeIds.map((employeeId) => {
              const employee = employees.find((item) => item.id === employeeId)
              if (!employee) return null
              const ballot = (activeTask.ballots || []).find((item) => item.employeeId === employeeId)
              return (
                <BallotCard
                  key={employeeId}
                  employee={employee}
                  ballot={ballot}
                  proposals={proposals}
                  task={activeTask}
                />
              )
            })}
          </div>
        </section>

        <ProposalDetails
          proposal={selectedEntry}
          task={activeTask}
          rank={selectedRank}
          overall={selectedEntry.stats.overall}
          revealed={revealed}
          approved={approvedId === selectedEntry.id}
        />
      </div>

      <BossDecisionFooter
        task={activeTask}
        proposal={selectedEntry}
        revealed={revealed}
        approved={Boolean(approvedId)}
        rank={selectedRank}
        overall={selectedEntry.stats.overall}
      />
    </div>
  )
}
