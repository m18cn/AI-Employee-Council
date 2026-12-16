import { useEffect, useMemo, useState } from 'react'
import { GitBranch, Network, Route } from 'lucide-react'
import Button from '../components/ui/Button.jsx'
import Pill from '../components/ui/Pill.jsx'
import StatusBadge from '../components/ui/StatusBadge.jsx'
import {
  MindMapView, NodeDetailDrawer, RelationView, RoadmapView, taskStatusMeta,
} from '../components/decision-map/views.jsx'
import { cn } from '../lib/cn.js'
import { apiGet, apiPost } from '../lib/remote.js'
import { useApp } from '../state/AppContext.jsx'

const VIEWS = [
  { id: 'mindmap', label: '全局思维导图', icon: Network, hint: '看项目由什么组成' },
  { id: 'relations', label: '关联关系图', icon: GitBranch, hint: '看对象之间为什么关联' },
  { id: 'roadmap', label: '执行路线图', icon: Route, hint: '看顺序、依赖与交付' },
]

function parseCandidateKey(key) {
  const match = /^c(\d+)-(.+)$/.exec(key || '')
  return match ? { cycle: Number(match[1]), proposalId: match[2] } : {}
}

export default function DecisionMapPage() {
  const { activeTask, activeTaskId, remote, showToast, openTask } = useApp()
  const [graph, setGraph] = useState(null)
  const [candidates, setCandidates] = useState([])
  const [versions, setVersions] = useState([])
  const [selectedCandidateKey, setSelectedCandidateKey] = useState('')
  const [selectedVersionId, setSelectedVersionId] = useState('')
  const [versionGraph, setVersionGraph] = useState(null)
  const [selectedNodeId, setSelectedNodeId] = useState('')
  const [selectedEdgeId, setSelectedEdgeId] = useState('')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [view, setView] = useState('mindmap')
  const [loading, setLoading] = useState(false)
  const [savingVersion, setSavingVersion] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [error, setError] = useState('')
  const [executionDetail, setExecutionDetail] = useState(null)

  useEffect(() => {
    setSelectedCandidateKey('')
    setSelectedVersionId('')
    setVersionGraph(null)
    setSelectedNodeId('')
    setSelectedEdgeId('')
    setDrawerOpen(false)
    setExecutionDetail(null)
  }, [activeTaskId])

  useEffect(() => {
    if (!remote || !activeTaskId) {
      setGraph(null)
      setCandidates([])
      setVersions([])
      return undefined
    }
    let cancelled = false
    const params = new URLSearchParams({ taskId: activeTaskId })
    const candidate = parseCandidateKey(selectedCandidateKey)
    if (candidate.cycle) params.set('cycle', String(candidate.cycle))
    if (candidate.proposalId) params.set('proposalId', candidate.proposalId)
    setLoading(true)
    setError('')
    apiGet(`/decision-map?${params.toString()}`)
      .then((response) => {
        if (cancelled) return
        const nextGraph = response.graph || null
        setGraph(nextGraph)
        setCandidates(Array.isArray(response.candidates) ? response.candidates : [])
        setVersions(Array.isArray(response.versions) ? response.versions : [])
        if (!selectedNodeId || !nextGraph?.nodes?.some((node) => node.id === selectedNodeId)) {
          setSelectedNodeId(nextGraph?.nodes?.[0]?.id || '')
        }
      })
      .catch((requestError) => {
        if (!cancelled) {
          setGraph(null)
          setError(requestError.message)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [remote, activeTaskId, selectedCandidateKey, activeTask?._hostUpdatedAt, activeTask?.updatedAt, reloadKey])

  useEffect(() => {
    if (!remote || !activeTaskId || !selectedVersionId) {
      setVersionGraph(null)
      return undefined
    }
    let cancelled = false
    const params = new URLSearchParams({ taskId: activeTaskId, versionId: selectedVersionId })
    apiGet(`/decision-map/version?${params.toString()}`)
      .then((response) => {
        if (cancelled) return
        const nextVersion = response.version || null
        setVersionGraph(nextVersion ? { ...nextVersion, layers: graph?.layers || [], candidates: [] } : null)
        if (nextVersion?.nodes?.length) {
          setSelectedNodeId(nextVersion.nodes[0].id)
          setSelectedEdgeId('')
          setDrawerOpen(false)
        }
      })
      .catch((requestError) => {
        if (!cancelled) {
          setVersionGraph(null)
          showToast(`加载历史版本失败：${requestError.message}`, 'error')
        }
      })
    return () => { cancelled = true }
  }, [remote, activeTaskId, selectedVersionId, showToast, graph?.layers])

  useEffect(() => {
    if (!remote || !activeTaskId || !graph?.executionId) {
      setExecutionDetail(null)
      return undefined
    }
    let cancelled = false
    apiGet(`/execution?taskId=${encodeURIComponent(activeTaskId)}`)
      .then((response) => {
        if (!cancelled) setExecutionDetail(response.execution || null)
      })
      .catch(() => {
        if (!cancelled) setExecutionDetail(null)
      })
    return () => { cancelled = true }
  }, [remote, activeTaskId, graph?.executionId, activeTask?._hostUpdatedAt, activeTask?.updatedAt, reloadKey])

  const activeGraph = versionGraph || graph
  const nodeById = useMemo(() => new Map((activeGraph?.nodes || []).map((node) => [node.id, node])), [activeGraph?.nodes])
  const selectedNode = selectedNodeId ? nodeById.get(selectedNodeId) : null
  const selectedEdge = selectedEdgeId ? (activeGraph?.edges || []).find((edge) => edge.id === selectedEdgeId) || null : null
  const historicalVersion = selectedVersionId ? versions.find((version) => version.id === selectedVersionId) || versionGraph : null
  const activeCandidateKey = graph?.candidateKey || selectedCandidateKey
  const activeCandidate = candidates.find((candidate) => candidate.key === activeCandidateKey) || null
  const taskMeta = activeTask ? taskStatusMeta(activeTask.status) : { label: '', tone: 'neutral' }
  const isPlanning = Boolean(graph && !graph.executionId)
  const isCancelled = activeTask?.status === 'CANCELLED'

  const saveVersion = async () => {
    if (!activeTaskId || !graph?.approved) return
    setSavingVersion(true)
    try {
      const response = await apiPost('/decision-map/snapshot', {
        taskId: activeTaskId,
        reason: '老板确认当前决策关系图版本',
      })
      setReloadKey((value) => value + 1)
      showToast(`已保存决策关系图版本 v${response.version?.version || ''}`, 'success')
    } catch (requestError) {
      showToast(`保存版本失败：${requestError.message}`, 'error')
    } finally {
      setSavingVersion(false)
    }
  }

  const selectCandidate = (key) => {
    setSelectedCandidateKey(key)
    setSelectedVersionId('')
    setVersionGraph(null)
    setSelectedNodeId('')
    setSelectedEdgeId('')
    setDrawerOpen(false)
  }

  const selectNode = (id) => {
    setSelectedNodeId(id)
    setSelectedEdgeId('')
  }

  const openNode = (id) => {
    setSelectedNodeId(id)
    setSelectedEdgeId('')
    setDrawerOpen(true)
  }

  const openEdge = (edge) => {
    setSelectedEdgeId(edge.id)
    setDrawerOpen(true)
  }

  const closeDrawer = () => {
    setDrawerOpen(false)
    setSelectedEdgeId('')
  }

  const jumpProposal = () => {
    const proposalId = graph?.candidateKey || activeGraph?.candidateKey || graph?.proposalId || activeGraph?.proposalId
    if (proposalId) openTask(activeTaskId, 'proposals', { proposalId })
  }

  const jumpExecution = () => {
    openTask(activeTaskId, 'execution')
  }

  if (!activeTask) {
    return <div className="p-6 text-sm text-ink-subtle">暂无任务，请先在决策工作台创建客户需求。</div>
  }

  const bannerText = isCancelled
    ? '任务已取消：保留历史决策与规划记录，不展示为正常待执行的执行路线。'
    : activeTask.archived
      ? '任务已归档：保留历史状态与决策记录，后续操作不会改变已归档数据。'
      : graph && !graph.executionId
        ? graph.approved
          ? '方案已批准，但 Host 尚未生成执行实体：当前展示规划视图，不代表实际执行状态。'
          : '候选方案尚未经过老板审批：当前展示规划视图，不代表真实执行。'
        : ''

  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-3 px-4 py-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">决策关系图</h1>
          <p className="mt-1 text-[11px] leading-5 text-ink-subtle">
            三种视图共用同一份真实 Host 数据：看结构、查关联、看执行。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {versions.length ? (
            <select
              value={selectedVersionId}
              onChange={(event) => { setSelectedVersionId(event.target.value); setVersionGraph(null) }}
              aria-label="选择决策关系图版本"
              className="h-9 rounded-lg border border-line bg-white px-2.5 text-[11px] text-ink outline-none focus:border-brand"
            >
              <option value="">实时视图</option>
              {versions.map((version) => (
                <option key={version.id} value={version.id}>v{version.version} · {version.reason}</option>
              ))}
            </select>
          ) : null}
          {graph?.approved ? (
            <Button type="button" variant="secondary" size="sm" disabled={savingVersion} onClick={saveVersion}>
              {savingVersion ? '保存中…' : '保存当前版本'}
            </Button>
          ) : null}
        </div>
      </div>

      {!remote ? (
        <div className="rounded-xl border border-dashed border-line bg-white p-8 text-center text-xs text-ink-subtle">
          Decision Map 使用真实任务、方案与执行数据；请在 DSH 插件环境中查看。
        </div>
      ) : null}

      {remote && error ? (
        <div className="rounded-xl border border-rose-200 bg-challenge-soft px-4 py-3 text-xs text-challenge" role="alert">{error}</div>
      ) : null}

      {remote && !error && !loading && !graph ? (
        <div className="rounded-xl border border-dashed border-line bg-white p-8 text-center text-xs text-ink-subtle">
          当前任务尚未形成候选方案，方案冻结后可查看决策关系图。
        </div>
      ) : null}

      {remote && graph ? (
        <>
          <div className="rounded-xl border border-line bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10.5px] text-ink-subtle">当前任务</span>
              <span className="text-[12px] font-semibold text-ink">{activeTask.title}</span>
              <StatusBadge status={activeTask.status} />
              {activeTask.archived ? <Pill tone="neutral">已归档</Pill> : null}
              {candidates.length ? (
                <select
                  value={activeCandidateKey}
                  onChange={(event) => selectCandidate(event.target.value)}
                  aria-label="选择候选方案"
                  className="ml-auto h-8 min-w-[260px] max-w-full rounded-lg border border-line bg-white px-2.5 text-[11px] text-ink outline-none focus:border-brand"
                >
                  {candidates.map((candidate) => (
                    <option key={candidate.key} value={candidate.key}>
                      {candidate.approved ? '★ ' : ''}{candidate.title} · 第 {candidate.cycle} 轮{candidate.rank ? ` · #${candidate.rank}` : ''}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-2">
              <span className="text-[10.5px] text-ink-subtle">当前选中方案</span>
              <span className="text-[12px] font-semibold text-ink">{activeCandidate?.title || graph.proposalTitle || '未命名方案'}</span>
              {activeCandidate?.rank ? <span className="font-mono text-[10px] text-ink-subtle">排名 #{activeCandidate.rank}</span> : null}
              {activeCandidate?.score != null ? <span className="font-mono text-[10px] text-ink-subtle">{activeCandidate.score} 分</span> : null}
              <Pill tone={graph.approved ? 'approved' : 'neutral'}>{graph.approved ? '老板已批准' : '候选方案'}</Pill>
              <Pill tone={graph.executionId ? 'analysis' : 'neutral'}>
                {graph.executionId ? `执行：${graph.executionStatusLabel || '进行中'}` : (graph.approved ? '执行实体待生成' : '规划中')}
              </Pill>
              {graph.executionProgress != null ? <span className="font-mono text-[10px] text-ink-subtle">执行进度 {graph.executionProgress}%</span> : null}
            </div>
          </div>

          {bannerText ? (
            <div className={cn(
              'rounded-xl border px-4 py-2.5 text-[11px] leading-5',
              isCancelled || activeTask.archived
                ? 'border-slate-200 bg-slate-50 text-slate-600'
                : 'border-amber-200 bg-amber-50 text-amber-800',
            )}>
              {bannerText}
            </div>
          ) : null}

          {historicalVersion ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[11px] leading-5 text-amber-800">
              正在查看历史快照 v{historicalVersion.version} · {historicalVersion.reason || ''}；图结构与执行状态不随当前任务实时更新。
            </div>
          ) : null}

          {candidates.length ? (
            <details className="rounded-xl border border-line bg-white">
              <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-[11px] font-medium text-ink-muted hover:text-ink">
                <span>候选方案对比（{candidates.length}）</span>
                <span className="text-[10px] font-normal text-ink-subtle">展开查看排名、得分与批准状态</span>
              </summary>
              <div className="grid grid-cols-1 gap-2 border-t border-line p-3 md:grid-cols-3 xl:grid-cols-4">
                {candidates.map((candidate) => {
                  const selected = candidate.key === activeCandidateKey
                  return (
                    <button
                      key={candidate.key}
                      type="button"
                      onClick={() => selectCandidate(candidate.key)}
                      className={cn(
                        'rounded-lg border p-2.5 text-left transition-colors',
                        selected ? 'border-brand/40 bg-brand-soft/50' : 'border-line bg-white hover:border-line-strong',
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Pill tone={candidate.approved ? 'approved' : 'neutral'} className="text-[9.5px]">
                          {candidate.approved ? '已批准' : '候选'}
                        </Pill>
                        {candidate.rank ? <span className="font-mono text-[9.5px] text-ink-subtle">#{candidate.rank}</span> : null}
                        {candidate.score != null ? <span className="font-mono text-[9.5px] text-ink-subtle">{candidate.score} 分</span> : null}
                      </div>
                      <div className="mt-1 truncate text-[11px] font-semibold text-ink">{candidate.title}</div>
                      <div className="mt-1 text-[9.5px] text-ink-subtle">第 {candidate.cycle} 轮 · {candidate.hasPlan ? '计划已生成' : '计划待生成'}</div>
                    </button>
                  )
                })}
              </div>
            </details>
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="决策关系图视图">
            {VIEWS.map((item) => {
              const Icon = item.icon
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={view === item.id}
                  title={item.hint}
                  onClick={() => setView(item.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11.5px] font-medium transition-colors',
                    view === item.id
                      ? 'border-brand/35 bg-brand-soft text-brand'
                      : 'border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink',
                  )}
                >
                  <Icon size={13} />
                  {item.label}
                </button>
              )
            })}
            {loading ? <span className="ml-2 text-[10.5px] text-ink-subtle">正在同步…</span> : null}
          </div>

          {view === 'mindmap' ? (
            <MindMapView
              graph={activeGraph}
              selectedNodeId={selectedNodeId}
              onSelectNode={selectNode}
              onOpenNode={openNode}
              activeTask={activeTask}
            />
          ) : null}
          {view === 'relations' ? (
            <RelationView
              graph={activeGraph}
              selectedNodeId={selectedNodeId}
              onSelectNode={selectNode}
              onOpenNode={openNode}
              selectedEdgeId={selectedEdgeId}
              onSelectEdge={openEdge}
              activeTask={activeTask}
            />
          ) : null}
          {view === 'roadmap' ? (
            <RoadmapView
              graph={activeGraph}
              selectedNodeId={selectedNodeId}
              onSelectNode={selectNode}
              onOpenNode={openNode}
              activeTask={activeTask}
              executionDetail={historicalVersion ? null : executionDetail}
            />
          ) : null}

          <NodeDetailDrawer
            open={drawerOpen}
            node={selectedNode}
            edge={selectedEdge}
            graph={activeGraph}
            activeTask={activeTask}
            historicalVersion={historicalVersion}
            executionDetail={historicalVersion ? null : executionDetail}
            onClose={closeDrawer}
            onSelectNode={selectNode}
            onJumpProposal={jumpProposal}
            onJumpExecution={jumpExecution}
          />
        </>
      ) : null}
    </div>
  )
}
