import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, CircleAlert, GitBranch, Network, Route } from 'lucide-react'
import Button from '../components/ui/Button.jsx'
import Pill from '../components/ui/Pill.jsx'
import { cn } from '../lib/cn.js'
import { apiGet, apiPost } from '../lib/remote.js'
import { useApp } from '../state/AppContext.jsx'

const VIEWS = [
  { id: 'mindmap', label: '全局思维导图', icon: Network },
  { id: 'relations', label: '关联关系图', icon: GitBranch },
  { id: 'roadmap', label: '执行路线图', icon: Route },
]

const EDGE_ORDER = [
  'contains', 'derivedFrom', 'supports', 'rebuts', 'alternative', 'depends', 'constrains', 'risks', 'validates', 'delivers',
]
const EDGE_LABELS = {
  contains: '包含',
  derivedFrom: '来源于',
  depends: '依赖',
  supports: '支持',
  rebuts: '反驳',
  constrains: '约束',
  risks: '风险',
  validates: '验证',
  delivers: '交付',
  alternative: '候选对比',
}
const STATUS_META = {
  NOT_STARTED: { label: '待开始', tone: 'neutral' },
  IN_PROGRESS: { label: '进行中', tone: 'analysis' },
  BLOCKED: { label: '阻塞', tone: 'revised' },
  COMPLETED: { label: '已完成', tone: 'approved' },
  CANCELLED: { label: '已取消', tone: 'neutral' },
}

function statusMeta(node) {
  const meta = STATUS_META[node?.status] || { label: node?.statusLabel || '待开始', tone: 'neutral' }
  return node?.statusLabel ? { ...meta, label: node.statusLabel } : meta
}

function parseCandidateKey(key) {
  const match = /^c(\d+)-(.+)$/.exec(key || '')
  return match ? { cycle: Number(match[1]), proposalId: match[2] } : {}
}

function NodeCard({ node, selected, onClick }) {
  const meta = statusMeta(node)
  return (
    <button
      type="button"
      onClick={() => onClick(node.id)}
      className={cn(
        'w-full rounded-xl border bg-white p-3 text-left shadow-sm transition-colors',
        selected ? 'border-brand ring-2 ring-brand/15' : 'border-line hover:border-line-strong',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">{node.typeLabel}</span>
        <Pill tone={meta.tone} className="shrink-0 text-[10px]">{meta.label}</Pill>
      </div>
      <div className="mt-1.5 text-[12px] font-semibold leading-5 text-ink">{node.title}</div>
      {node.description ? <p className="mt-1 line-clamp-2 text-[10.5px] leading-4 text-ink-subtle">{node.description}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-ink-subtle">
        {node.owner ? <span>负责人：{node.owner}</span> : null}
        {node.layer === 'L4' && node.type !== 'deliverable' ? <span className="tabular-nums">进度 {node.progress}%</span> : null}
        {node.downstream?.length ? <span>{node.downstream.length} 个下游节点</span> : null}
      </div>
      {node.layer === 'L4' && node.type !== 'deliverable' ? (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-brand" style={{ width: `${node.progress || 0}%` }} />
        </div>
      ) : null}
    </button>
  )
}

function MindMapView({ graph, selectedNodeId, onSelect }) {
  return (
    <div className="overflow-x-auto pb-2">
      <div className="grid min-w-[1100px] grid-cols-5 gap-4">
        {graph.layers.map((layer) => {
          const nodes = graph.nodes.filter((node) => node.layer === layer.id)
          return (
            <section key={layer.id} className="rounded-xl border border-line bg-slate-50/60 p-3">
              <div className="mb-3 border-b border-line pb-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-brand-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand">{layer.id}</span>
                  <h3 className="text-xs font-semibold text-ink">{layer.label}</h3>
                </div>
                <p className="mt-1 text-[10px] leading-4 text-ink-subtle">{layer.description}</p>
              </div>
              <div className="space-y-2.5">
                {nodes.length ? nodes.map((node) => (
                  <NodeCard key={node.id} node={node} selected={selectedNodeId === node.id} onClick={onSelect} />
                )) : (
                  <div className="rounded-lg border border-dashed border-line bg-white px-3 py-5 text-center text-[10.5px] text-ink-subtle">
                    暂无节点
                  </div>
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function RelationView({ graph, selectedNode, onSelect }) {
  const nodeById = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph.nodes])
  const visibleEdges = selectedNode
    ? graph.edges.filter((edge) => edge.from === selectedNode.id || edge.to === selectedNode.id)
    : graph.edges
  const grouped = EDGE_ORDER.map((type) => ({
    type,
    label: EDGE_LABELS[type],
    edges: visibleEdges.filter((edge) => edge.type === type),
  })).filter((group) => group.edges.length)

  if (!visibleEdges.length) {
    return <div className="rounded-xl border border-dashed border-line bg-white px-4 py-10 text-center text-xs text-ink-subtle">当前节点暂无关联关系。</div>
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white p-3">
        <span className="text-[11px] font-semibold text-ink">关系类型</span>
        {EDGE_ORDER.map((type) => (
          <Pill key={type} tone={type === 'depends' ? 'analysis' : type === 'risks' ? 'challenge' : type === 'validates' ? 'approved' : 'neutral'}>
            {EDGE_LABELS[type]} {graph.edges.filter((edge) => edge.type === type).length}
          </Pill>
        ))}
        {selectedNode ? <span className="ml-auto text-[10.5px] text-ink-subtle">当前只看「{selectedNode.title}」的上下游关系</span> : null}
      </div>
      {grouped.map((group) => (
        <section key={group.type} className="rounded-xl border border-line bg-white p-3">
          <div className="mb-2 flex items-center gap-2">
            <Pill tone={group.type === 'depends' ? 'analysis' : group.type === 'risks' ? 'challenge' : group.type === 'validates' ? 'approved' : 'neutral'}>
              {group.label}
            </Pill>
            <span className="text-[10.5px] text-ink-subtle">跨模块依赖、证据、风险与任务关系</span>
          </div>
          <div className="space-y-2">
            {group.edges.map((edge) => {
              const from = nodeById.get(edge.from)
              const to = nodeById.get(edge.to)
              if (!from || !to) return null
              return (
                <div key={edge.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-slate-50/60 px-3 py-2">
                  <button type="button" onClick={() => onSelect(from.id)} className="min-w-0 truncate text-left text-[11px] font-medium text-ink hover:text-brand">
                    {from.title}
                  </button>
                  <ArrowRight size={12} className="shrink-0 text-ink-subtle" />
                  <span className="shrink-0 rounded-full border border-line bg-white px-1.5 py-0.5 text-[9.5px] font-medium text-ink-subtle">{group.label}</span>
                  <ArrowRight size={12} className="shrink-0 text-ink-subtle" />
                  <button type="button" onClick={() => onSelect(to.id)} className="min-w-0 truncate text-left text-[11px] font-medium text-ink hover:text-brand">
                    {to.title}
                  </button>
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

function RoadmapView({ graph, onSelect }) {
  const nodeById = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph.nodes])
  const stages = graph.nodes.filter((node) => node.layer === 'L4' && node.type === 'stage')
  if (!stages.length) {
    return <div className="rounded-xl border border-dashed border-line bg-white px-4 py-10 text-center text-xs text-ink-subtle">执行计划尚未生成。</div>
  }
  return (
    <div className="space-y-3">
      {stages.map((stage) => {
        const meta = statusMeta(stage)
        const children = graph.edges
          .filter((edge) => edge.from === stage.id && edge.type === 'contains')
          .map((edge) => nodeById.get(edge.to))
          .filter(Boolean)
        const tasks = children.filter((node) => node.type === 'task')
        const deliverables = children.filter((node) => node.type === 'deliverable')
        return (
          <section key={stage.id} className="rounded-xl border border-line bg-white p-4">
            <button type="button" onClick={() => onSelect(stage.id)} className="w-full text-left">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-ink">{stage.title}</h3>
                    <Pill tone={meta.tone}>{meta.label}</Pill>
                    <span className="font-mono text-[10px] text-ink-subtle">{stage.progress || 0}%</span>
                  </div>
                  <p className="mt-1 text-[10.5px] leading-4 text-ink-subtle">
                    {stage.owner ? `负责人：${stage.owner}` : '负责人待指定'}
                    {stage.plannedStart || stage.plannedEnd ? ` · ${stage.plannedStart || '待排期'} → ${stage.plannedEnd || '待排期'}` : ''}
                  </p>
                </div>
                <span className="text-[10px] text-ink-subtle">阶段节点</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-brand" style={{ width: `${stage.progress || 0}%` }} />
              </div>
              {stage.acceptanceCriteria ? <p className="mt-2 text-[10.5px] leading-4 text-ink-subtle">验收：{stage.acceptanceCriteria}</p> : null}
              {stage.blockers?.length ? (
                <p className="mt-1 flex items-center gap-1 text-[10.5px] text-challenge"><CircleAlert size={11} />阻塞：{stage.blockers.join('；')}</p>
              ) : null}
            </button>
            <div className="mt-3 space-y-2 border-t border-line pt-3">
              {tasks.length ? tasks.map((task) => {
                const taskMeta = statusMeta(task)
                return (
                  <button key={task.id} type="button" onClick={() => onSelect(task.id)} className="flex w-full flex-wrap items-start justify-between gap-2 rounded-lg border border-line bg-slate-50/50 px-3 py-2 text-left transition-colors hover:border-line-strong">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11.5px] font-medium text-ink">{task.title}</span>
                        <Pill tone={taskMeta.tone} className="text-[10px]">{taskMeta.label}</Pill>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-ink-subtle">
                        <span>负责人：{task.owner || '待指定'}</span>
                        <span>进度：{task.progress || 0}%</span>
                        {task.plannedStart || task.plannedEnd ? <span>{task.plannedStart || '待排期'} → {task.plannedEnd || '待排期'}</span> : null}
                        {task.blockers?.length ? <span className="text-challenge">阻塞：{task.blockers.join('；')}</span> : null}
                      </div>
                      {task.acceptanceCriteria ? <p className="mt-1 text-[10px] leading-4 text-ink-subtle">验收：{task.acceptanceCriteria}</p> : null}
                    </div>
                    <span className="font-mono text-[10px] tabular-nums text-ink-subtle">{task.progress || 0}%</span>
                  </button>
                )
              }) : <div className="text-[10.5px] text-ink-subtle">尚未拆解任务。</div>}
              {deliverables.length ? (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] text-ink-subtle">交付物：</span>
                  {deliverables.map((deliverable) => (
                    <button key={deliverable.id} type="button" onClick={() => onSelect(deliverable.id)} className="rounded-full border border-line bg-white px-2 py-0.5 text-[10px] text-ink-muted hover:border-line-strong hover:text-ink">
                      {deliverable.title}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function NodeDetail({ node, graph, historicalVersion, onSelect }) {
  if (!node) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-slate-50/60 p-4">
        <div className="text-xs font-semibold text-ink">节点详情</div>
        <p className="mt-2 text-[11px] leading-5 text-ink-subtle">点击任意节点查看所属层级、来源方案、负责员工、上下游关系、状态、交付物、风险与验收标准。</p>
        <div className="mt-4 space-y-1.5 text-[10.5px] text-ink-subtle">
          {EDGE_ORDER.map((type) => <div key={type}><span className="font-medium text-ink-muted">{EDGE_LABELS[type]}</span>：{EDGE_LABELS[type]}关系</div>)}
        </div>
      </div>
    )
  }
  const meta = statusMeta(node)
  return (
    <div className="rounded-xl border border-line bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">{node.layerLabel} · {node.typeLabel}</div>
          <h3 className="mt-1 text-sm font-semibold leading-5 text-ink">{node.title}</h3>
        </div>
        <Pill tone={meta.tone}>{meta.label}</Pill>
      </div>
      {historicalVersion ? (
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] leading-4 text-amber-800">
          历史快照：v{historicalVersion.version} · {historicalVersion.reason}（不随执行中心实时更新）
        </p>
      ) : null}
      {node.description ? <p className="mt-2 text-[11px] leading-5 text-ink-muted">{node.description}</p> : null}
      <div className="mt-3 space-y-2 text-[10.5px] leading-4 text-ink-subtle">
        <div className="flex justify-between gap-3"><span>状态</span><span className="text-ink-muted">{meta.label} · 进度 {node.progress || 0}%</span></div>
        <div className="flex justify-between gap-3"><span>负责员工</span><span className="text-right text-ink-muted">{node.owner || '待指定'}</span></div>
        {node.plannedStart ? <div className="flex justify-between gap-3"><span>计划开始</span><span className="text-ink-muted">{node.plannedStart}</span></div> : null}
        {node.plannedEnd ? <div className="flex justify-between gap-3"><span>计划完成</span><span className="text-ink-muted">{node.plannedEnd}</span></div> : null}
        {node.blockers?.length ? <div><span className="text-challenge">当前阻塞：</span><span className="text-ink-muted">{node.blockers.join('；')}</span></div> : null}
        {node.acceptanceCriteria ? <div><span>验收标准：</span><span className="text-ink-muted">{node.acceptanceCriteria}</span></div> : null}
        {node.deliverables?.length ? <div><span>交付物：</span><span className="text-ink-muted">{node.deliverables.join('；')}</span></div> : null}
      </div>
      {node.type === 'result' && node.details ? (
        <div className="mt-3 space-y-1.5 rounded-lg border border-line bg-slate-50/60 p-3 text-[10.5px] leading-4 text-ink-muted">
          <div><span className="text-ink-subtle">实际结果：</span>{node.details.actualResults || '—'}</div>
          <div><span className="text-ink-subtle">教训：</span>{node.details.lessons || '—'}</div>
          <div><span className="text-ink-subtle">老板评价：</span>{node.details.bossEvaluation || '—'}</div>
          <div><span className="text-ink-subtle">评价时间：</span>{node.details.evaluatedAt || '—'}</div>
        </div>
      ) : null}
      {node.source ? (
        <div className="mt-3 rounded-lg border border-line bg-slate-50/60 p-2.5 text-[10px] leading-4 text-ink-subtle">
          <div className="font-medium text-ink-muted">来源与依据</div>
          <div className="mt-1 break-all">{JSON.stringify(node.source)}</div>
        </div>
      ) : null}
      {node.upstream?.length ? (
        <div className="mt-3">
          <div className="text-[10px] font-medium text-ink-subtle">上游关系</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {node.upstream.map((item, index) => (
              <button key={`${item.id}-${index}`} type="button" onClick={() => onSelect(item.id)} className="rounded-full border border-line bg-slate-50 px-2 py-0.5 text-[10px] text-ink-muted hover:border-line-strong hover:text-ink">
                {item.typeLabel} · {item.title}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {node.downstream?.length ? (
        <div className="mt-3">
          <div className="text-[10px] font-medium text-ink-subtle">下游关系</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {node.downstream.map((item, index) => (
              <button key={`${item.id}-${index}`} type="button" onClick={() => onSelect(item.id)} className="rounded-full border border-line bg-slate-50 px-2 py-0.5 text-[10px] text-ink-muted hover:border-line-strong hover:text-ink">
                {item.typeLabel} · {item.title}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export default function DecisionMapPage() {
  const { activeTask, activeTaskId, remote, showToast } = useApp()
  const [graph, setGraph] = useState(null)
  const [candidates, setCandidates] = useState([])
  const [versions, setVersions] = useState([])
  const [selectedCandidateKey, setSelectedCandidateKey] = useState('')
  const [selectedVersionId, setSelectedVersionId] = useState('')
  const [versionGraph, setVersionGraph] = useState(null)
  const [selectedNodeId, setSelectedNodeId] = useState('')
  const [view, setView] = useState('mindmap')
  const [loading, setLoading] = useState(false)
  const [savingVersion, setSavingVersion] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    setSelectedCandidateKey('')
    setSelectedVersionId('')
    setVersionGraph(null)
    setSelectedNodeId('')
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
        if (nextVersion?.nodes?.length) setSelectedNodeId(nextVersion.nodes[0].id)
      })
      .catch((requestError) => {
        if (!cancelled) {
          setVersionGraph(null)
          showToast(`加载历史版本失败：${requestError.message}`, 'error')
        }
      })
    return () => { cancelled = true }
  }, [remote, activeTaskId, selectedVersionId, showToast, graph?.layers])

  const activeGraph = versionGraph || graph
  const nodeById = useMemo(() => new Map((activeGraph?.nodes || []).map((node) => [node.id, node])), [activeGraph?.nodes])
  const selectedNode = selectedNodeId ? nodeById.get(selectedNodeId) : null
  const historicalVersion = selectedVersionId ? versions.find((version) => version.id === selectedVersionId) || versionGraph : null
  const activeCandidateKey = graph?.candidateKey || selectedCandidateKey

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

  if (!activeTask) {
    return <div className="p-6 text-sm text-ink-subtle">暂无任务，请先在决策工作台创建客户需求。</div>
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5 px-6 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">决策关系图</h1>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            目标 → 战略 → 方案模块 → 执行任务 → 实际结果；与执行中心共用数据，节点状态实时同步。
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
          当前任务尚未形成候选方案，方案冻结后可查看候选方案决策图。
        </div>
      ) : null}

      {remote && graph ? (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white p-3">
            <span className="text-[11px] font-semibold text-ink">候选方案</span>
            <select
              value={activeCandidateKey}
              onChange={(event) => {
                setSelectedCandidateKey(event.target.value)
                setSelectedVersionId('')
                setVersionGraph(null)
                setSelectedNodeId('')
              }}
              aria-label="选择候选方案"
              className="h-8 min-w-[260px] max-w-full flex-1 rounded-lg border border-line bg-white px-2.5 text-[11px] text-ink outline-none focus:border-brand"
            >
              {candidates.map((candidate) => (
                <option key={candidate.key} value={candidate.key}>
                  {candidate.approved ? '★ ' : ''}{candidate.title} · 第 {candidate.cycle} 轮{candidate.rank ? ` · #${candidate.rank}` : ''}{candidate.hasPlan ? '' : ' · 计划待生成'}
                </option>
              ))}
            </select>
            <Pill tone={graph.approved ? 'approved' : 'neutral'}>{graph.approved ? '已批准正式图' : '候选方案图'}</Pill>
            {graph.executionStatusLabel ? <Pill tone={statusMeta({ status: graph.executionStatus, statusLabel: graph.executionStatusLabel }).tone}>执行：{graph.executionStatusLabel}</Pill> : null}
            {graph.executionProgress != null ? <span className="font-mono text-[10px] text-ink-subtle">执行进度 {graph.executionProgress}%</span> : null}
            <span className="ml-auto text-[10px] text-ink-subtle">当前任务：{activeTask.title}</span>
          </div>

          {candidates.length > 1 ? (
            <section className="rounded-xl border border-line bg-white p-3" aria-label="候选方案对比">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-ink">候选方案对比</div>
                <span className="text-[10px] text-ink-subtle">点击卡片切换关系图，保留所有候选方案与决策依据</span>
              </div>
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 md:grid-cols-3">
                {candidates.map((candidate) => {
                  const selected = candidate.key === activeCandidateKey
                  return (
                    <button
                      key={candidate.key}
                      type="button"
                      onClick={() => {
                        setSelectedCandidateKey(candidate.key)
                        setSelectedVersionId('')
                        setVersionGraph(null)
                        setSelectedNodeId('')
                      }}
                      className={cn(
                        'rounded-xl border p-3 text-left transition-colors',
                        selected
                          ? 'border-brand/40 bg-brand-soft/60'
                          : 'border-line bg-slate-50/50 hover:border-line-strong',
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Pill tone={candidate.approved ? 'approved' : 'neutral'} className="text-[10px]">
                          {candidate.approved ? '已批准' : '候选方案'}
                        </Pill>
                        {candidate.rank ? <span className="font-mono text-[10px] text-ink-subtle">#{candidate.rank}</span> : null}
                        {candidate.score != null ? <span className="font-mono text-[10px] text-ink-subtle">{candidate.score} 分</span> : null}
                      </div>
                      <div className="mt-1.5 text-[11.5px] font-semibold leading-5 text-ink">{candidate.title}</div>
                      {candidate.summary ? <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-ink-subtle">{candidate.summary}</p> : null}
                      <div className="mt-1.5 text-[10px] text-ink-subtle">
                        第 {candidate.cycle} 轮 · {candidate.hasPlan ? '执行计划已生成' : '执行计划待生成'}
                      </div>
                    </button>
                  )
                })}
              </div>
            </section>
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

          <div className={cn('grid grid-cols-1 gap-4', view === 'mindmap' ? '' : 'lg:grid-cols-[minmax(0,1fr)_360px]')}>
            {view === 'mindmap' ? (
              <div className="space-y-4">
                <MindMapView graph={activeGraph} selectedNodeId={selectedNodeId} onSelect={setSelectedNodeId} />
                <NodeDetail node={selectedNode} graph={activeGraph} historicalVersion={historicalVersion} onSelect={setSelectedNodeId} />
              </div>
            ) : null}
            {view === 'relations' ? (
              <>
                <RelationView graph={activeGraph} selectedNode={selectedNode} onSelect={setSelectedNodeId} />
                <NodeDetail node={selectedNode} graph={activeGraph} historicalVersion={historicalVersion} onSelect={setSelectedNodeId} />
              </>
            ) : null}
            {view === 'roadmap' ? (
              <>
                <RoadmapView graph={activeGraph} onSelect={setSelectedNodeId} />
                <NodeDetail node={selectedNode} graph={activeGraph} historicalVersion={historicalVersion} onSelect={setSelectedNodeId} />
              </>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  )
}
