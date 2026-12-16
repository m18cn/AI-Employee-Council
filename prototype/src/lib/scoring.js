import { DIMENSIONS } from '../data/constants.js'

export const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100

export function weightedScore(raw) {
  if (!raw) return 0
  return DIMENSIONS.reduce((sum, dim) => sum + dim.weight * Number(raw[dim.key] ?? 0), 0)
}

export function computeProposalStats(proposal, employeeIds) {
  const raw = proposal?.rawScores || {}
  const ids = employeeIds && employeeIds.length ? employeeIds : Object.keys(raw)
  const employeeTotals = {}
  for (const id of ids) {
    if (raw[id]) employeeTotals[id] = round2(weightedScore(raw[id]))
  }
  const dimensionAverages = {}
  for (const dim of DIMENSIONS) {
    const values = ids.map((id) => raw[id]?.[dim.key]).filter((value) => typeof value === 'number')
    dimensionAverages[dim.key] = values.length
      ? round2(values.reduce((sum, value) => sum + value, 0) / values.length)
      : 0
  }
  const overall = round2(
    DIMENSIONS.reduce((sum, dim) => sum + dim.weight * dimensionAverages[dim.key], 0),
  )
  return { employeeTotals, dimensionAverages, overall }
}

export function rankProposals(proposals, employeeIds) {
  return (proposals || [])
    .map((proposal) => ({ ...proposal, stats: computeProposalStats(proposal, employeeIds) }))
    .sort((a, b) => b.stats.overall - a.stats.overall)
}

export function formatScore(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number.toFixed(1) : '—'
}

export function bestProposalId(task) {
  if (!task?.proposals?.length) return null
  const ranked = rankProposals(task.proposals, task.employeeIds)
  if (task.voteStatus?.revealed) return ranked[0].id
  return task.proposals[0].id
}
