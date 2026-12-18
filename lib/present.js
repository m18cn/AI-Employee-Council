/**
 * author ：m18cn
 * 更改时间：2026-12-16 12:40:00
 * 更新·新增：新建；任务脱敏展示与摘要
 * return：presentTask / taskSummary
 */
import { DIMENSIONS, STATUS_LABELS, STAGE_FLOW } from './constants.js'

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

export function presentTask(task) {
  // 先剔除体量最大的原始模型输出，再深拷贝，避免每次轮询都复制大字符串。
  const { decisionMap: _decisionMap, ...taskWithoutDecisionMap } = task
  const trimmed = {
    ...taskWithoutDecisionMap,
    ...(Array.isArray(task.agentRuns)
      ? { agentRuns: task.agentRuns.map(({ output: _output, ...rest }) => rest) }
      : {}),
  }
  const copy = clone(trimmed)
  if (Array.isArray(copy.cycles)) {
    for (const cycle of copy.cycles) {
      // 投票未全部提交前，选票保持密封：只暴露「谁已提交」，不暴露评分与理由。
      if (!cycle.voteResult && cycle.ballots && typeof cycle.ballots === 'object') {
        for (const [employeeId, ballot] of Object.entries(cycle.ballots)) {
          if (!ballot || ballot.revealed) continue
          cycle.ballots[employeeId] = {
            id: ballot.id,
            employeeId: ballot.employeeId || employeeId,
            employeeName: ballot.employeeName,
            employeeRole: ballot.employeeRole,
            cycle: ballot.cycle,
            sealed: true,
            revealed: false,
            submitted: true,
            submittedAt: ballot.submittedAt,
          }
        }
      }
    }
  }
  copy.statusLabel = STATUS_LABELS[copy.status] || copy.status
  copy.flow = [...STAGE_FLOW]
  copy.dimensions = DIMENSIONS.map((dim) => ({ ...dim }))
  return copy
}

export function taskSummary(task) {
  const latest = Array.isArray(task.cycles) && task.cycles.length ? task.cycles[task.cycles.length - 1] : null
  const proposals = latest?.proposals || []
  const ballots = latest?.ballots ? Object.values(latest.ballots) : []
  const ranking = latest?.voteResult?.ranking || []
  const top = ranking[0] || null
  const activeRuns = task.activeRuns ? Object.values(task.activeRuns) : []
  return {
    id: task.id,
    title: task.title,
    parentTaskId: task.parentTaskId || null,
    status: task.status,
    statusLabel: STATUS_LABELS[task.status] || task.status,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    employeeCount: Array.isArray(task.team) ? task.team.length : 0,
    currentRound: task.currentRound || 0,
    maxRounds: task.maxRounds,
    messageCount: Array.isArray(task.messages) ? task.messages.length : 0,
    proposalCount: proposals.length,
    planCount: latest?.plans ? Object.keys(latest.plans).length : 0,
    ballotCount: ballots.length,
    revealed: Boolean(latest?.voteResult),
    top: top ? { proposalId: top.proposalId, title: top.title, total: top.total, rank: top.rank } : null,
    margin: latest?.voteResult?.margin ?? null,
    allAbstain: Boolean(latest?.voteResult?.allAbstain),
    active: activeRuns.length > 0,
    activeRuns,
    failure: task.failure ? { stage: task.failure.stage, message: task.failure.message, at: task.failure.at } : null,
    decision: task.decision ? {
      proposalId: task.decision.proposalId, proposalTitle: task.decision.proposalTitle,
      note: task.decision.note, approvedAt: task.decision.approvedAt,
    } : null,
    unresolvedCount: Array.isArray(task.unresolvedQuestions) ? task.unresolvedQuestions.length : 0,
    approvalPending: task.status === 'PENDING_APPROVAL',
    archived: Boolean(task.archivedAt),
    archivedAt: task.archivedAt || null,
    archivedBy: task.archivedBy || null,
  }
}
