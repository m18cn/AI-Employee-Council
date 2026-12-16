import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown, Crosshair, Eye, Maximize2, Minus, Plus, Search, X,
} from 'lucide-react'
import Button from '../ui/Button.jsx'
import Pill from '../ui/Pill.jsx'
import { STATUS_META as TASK_STATUS_META } from '../ui/StatusBadge.jsx'
import { cn } from '../../lib/cn.js'

const EXECUTION_STATUS_META = {
  NOT_STARTED: { label: '待开始', tone: 'neutral' },
  IN_PROGRESS: { label: '进行中', tone: 'analysis' },
  BLOCKED: { label: '已阻塞', tone: 'revised' },
  COMPLETED: { label: '已完成', tone: 'approved' },
  CANCELLED: { label: '已取消', tone: 'neutral' },
}

const EDGE_ORDER = [
  'contains', 'derivedFrom', 'supports', 'rebuts', 'alternative', 'depends', 'constrains', 'risks', 'validates', 'delivers',
]
const EDGE_LABELS = {
  contains: '包含',
  derivedFrom: '来源于',
  supports: '支持',
  rebuts: '反驳',
  alternative: '候选对比',
  depends: '依赖',
  constrains: '约束',
  risks: '风险',
  validates: '验证',
  delivers: '交付',
}
const EDGE_COLORS = {
  contains: '#94A3B8',
  derivedFrom: '#6366F1',
  supports: '#059669',
  rebuts: '#E11D48',
  alternative: '#A855F7',
  depends: '#0284C7',
  constrains: '#D97706',
  risks: '#E11D48',
  validates: '#059669',
  delivers: '#2563EB',
}
const NODE_TYPE_COLORS = {
  goal: { fill: '#EFF6FF', stroke: '#2563EB', text: '#1D4ED8' },
  decision: { fill: '#EEF2FF', stroke: '#4F46E5', text: '#3730A3' },
  proposal: { fill: '#F5F3FF', stroke: '#7C3AED', text: '#5B21B6' },
  analysis: { fill: '#F0F9FF', stroke: '#0284C7', text: '#075985' },
  assumption: { fill: '#F0F9FF', stroke: '#0EA5E9', text: '#075985' },
  evidence: { fill: '#ECFEFF', stroke: '#0891B2', text: '#155E75' },
  objection: { fill: '#FFF1F2', stroke: '#E11D48', text: '#9F1239' },
  controversy: { fill: '#FFF1F2', stroke: '#FB7185', text: '#9F1239' },
  risk: { fill: '#FFF7ED', stroke: '#EA580C', text: '#9A3412' },
  constraint: { fill: '#FFFBEB', stroke: '#D97706', text: '#92400E' },
  module: { fill: '#F0FDF4', stroke: '#059669', text: '#065F46' },
  feature: { fill: '#ECFDF5', stroke: '#10B981', text: '#065F46' },
  subfeature: { fill: '#F0FDFA', stroke: '#14B8A6', text: '#115E59' },
  stage: { fill: '#FFFFFF', stroke: '#94A3B8', text: '#334155' },
  task: { fill: '#FFFFFF', stroke: '#94A3B8', text: '#334155' },
  deliverable: { fill: '#F8FAFC', stroke: '#CBD5E1', text: '#475569' },
  vote: { fill: '#FEFCE8', stroke: '#CA8A04', text: '#854D0E' },
  approval: { fill: '#ECFDF5', stroke: '#059669', text: '#065F46' },
  result: { fill: '#FFFBEB', stroke: '#D97706', text: '#92400E' },
  experience: { fill: '#FEF3C7', stroke: '#B45309', text: '#78350F' },
  improvement: { fill: '#FEF9C3', stroke: '#A16207', text: '#713F12' },
  default: { fill: '#FFFFFF', stroke: '#CBD5E1', text: '#334155' },
}
const STRUCTURAL_TYPES = new Set([
  'goal', 'constraint', 'decision', 'module', 'feature', 'subfeature',
  'stage', 'task', 'deliverable', 'result', 'experience', 'improvement',
])
const EXECUTION_NODE_TYPES = new Set(['module', 'feature', 'subfeature', 'stage', 'task', 'deliverable'])

function nodeColors(type) {
  return NODE_TYPE_COLORS[type] || NODE_TYPE_COLORS.default
}

function statusMetaFor(node, graph, activeTask) {
  if (!graph?.executionId) return { label: '规划中', tone: 'neutral' }
  if (activeTask?.status === 'CANCELLED'
    && ['stage', 'task', 'deliverable'].includes(node?.type)
    && ['NOT_STARTED', 'IN_PROGRESS', 'BLOCKED'].includes(node?.status)) {
    return { label: '已取消', tone: 'neutral' }
  }
  const meta = EXECUTION_STATUS_META[node?.status] || { label: node?.statusLabel || '待开始', tone: 'neutral' }
  return node?.statusLabel ? { ...meta, label: node.statusLabel } : meta
}

function taskStatusMeta(status) {
  const meta = TASK_STATUS_META[status] || { label: status || '未知', tone: 'neutral' }
  return { label: meta.label, tone: meta.tone }
}

function edgeLabel(type, graph) {
  return graph?.edgeTypes?.[type] || EDGE_LABELS[type] || type
}

function nodeTypeLabel(type, graph) {
  return graph?.nodeTypes?.[type] || type
}

function truncate(value, max = 24) {
  const text = String(value || '')
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function useCanvasViewport(canvasRef, width, height, fitKey) {
  const [transform, setTransform] = useState({ scale: 1, x: 0, y: 0 })
  const dragRef = useRef(null)

  const fit = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || !width || !height) return
    const cw = canvas.clientWidth
    const ch = canvas.clientHeight
    const scale = clamp(Math.min((cw - 56) / width, (ch - 56) / height), 0.35, 1.2)
    setTransform({
      scale,
      x: (cw - width * scale) / 2,
      y: (ch - height * scale) / 2,
    })
  }, [canvasRef, width, height])

  useEffect(() => {
    fit()
  }, [fit, fitKey, width, height])

  const zoomBy = useCallback((delta) => {
    setTransform((prev) => {
      const canvas = canvasRef.current
      const cw = canvas?.clientWidth || 0
      const ch = canvas?.clientHeight || 0
      const nextScale = clamp(prev.scale + delta, 0.35, 2.5)
      const ratio = nextScale / prev.scale
      return {
        scale: nextScale,
        x: cw / 2 - (cw / 2 - prev.x) * ratio,
        y: ch / 2 - (ch / 2 - prev.y) * ratio,
      }
    })
  }, [canvasRef])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const handler = (event) => {
      event.preventDefault()
      zoomBy(event.deltaY > 0 ? -0.08 : 0.08)
    }
    canvas.addEventListener('wheel', handler, { passive: false })
    return () => canvas.removeEventListener('wheel', handler)
  }, [canvasRef, zoomBy])

  const centerOn = useCallback((x, y) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const cw = canvas.clientWidth
    const ch = canvas.clientHeight
    setTransform((prev) => ({
      ...prev,
      x: cw / 2 - x * prev.scale,
      y: ch / 2 - y * prev.scale,
    }))
  }, [canvasRef])

  const panHandlers = {
    onPointerDown: (event) => {
      if (event.button !== 0) return
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: transform.x,
        originY: transform.y,
      }
      event.currentTarget.setPointerCapture?.(event.pointerId)
    },
    onPointerMove: (event) => {
      const drag = dragRef.current
      if (!drag || drag.pointerId !== event.pointerId) return
      setTransform((prev) => ({
        ...prev,
        x: drag.originX + event.clientX - drag.startX,
        y: drag.originY + event.clientY - drag.startY,
      }))
    },
    onPointerUp: (event) => {
      if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null
    },
    onPointerCancel: () => { dragRef.current = null },
  }

  return { transform, zoomBy, fit, centerOn, panHandlers }
}

function ToolButton({ children, onClick, title, active = false, disabled = false }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center justify-center gap-1 rounded-lg border px-2 text-[10.5px] font-medium transition-colors',
        active
          ? 'border-brand/35 bg-brand-soft text-brand'
          : 'border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink',
        disabled && 'cursor-not-allowed opacity-40',
      )}
    >
      {children}
    </button>
  )
}

function SearchBox({ value, onChange, onSubmit, placeholder = '搜索节点' }) {
  return (
    <div className="relative flex h-8 items-center">
      <Search size={13} className="pointer-events-none absolute left-2.5 text-ink-subtle" />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onSubmit?.()
        }}
        placeholder={placeholder}
        className="h-8 w-[170px] rounded-lg border border-line bg-white pl-7 pr-2 text-[10.5px] text-ink outline-none placeholder:text-ink-subtle focus:border-brand"
      />
    </div>
  )
}

function FilterMenu({ label, items, selected, onChange }) {
  const selectedCount = items.filter((item) => selected.has(item.id)).length
  return (
    <details className="relative">
      <summary className="flex h-8 cursor-pointer list-none items-center gap-1 rounded-lg border border-line bg-white px-2.5 text-[10.5px] font-medium text-ink-muted hover:border-line-strong hover:text-ink">
        {label}
        <span className="font-mono text-[9.5px] text-ink-subtle">{selectedCount}/{items.length}</span>
        <ChevronDown size={11} />
      </summary>
      <div className="absolute right-0 z-30 mt-1 w-[210px] rounded-lg border border-line bg-white p-2 shadow-soft">
        <div className="max-h-[240px] space-y-1 overflow-y-auto">
          {items.map((item) => {
            const checked = selected.has(item.id)
            return (
              <label key={item.id} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-[10.5px] text-ink-muted hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) => {
                    const next = new Set(selected)
                    if (event.target.checked) next.add(item.id)
                    else next.delete(item.id)
                    onChange(next)
                  }}
                  className="h-3 w-3 accent-brand"
                />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <span className="font-mono text-[9px] text-ink-subtle">{item.count}</span>
              </label>
            )
          })}
        </div>
      </div>
    </details>
  )
}

function Legend({ nodeTypes, edgeTypes, showEdges = false, inline = false }) {
  return (
    <div className={cn(
      'max-w-[520px] rounded-xl border border-line bg-white/95 p-2.5 shadow-card backdrop-blur',
      inline ? '' : 'absolute bottom-3 left-3 z-10',
    )}>
      <div className="text-[10px] font-semibold text-ink-muted">图例</div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {nodeTypes.map(({ type, label }) => {
          const colors = nodeColors(type)
          return (
            <span key={type} className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-1.5 py-0.5 text-[9.5px] text-ink-subtle">
              <span className="h-2 w-2 rounded-sm border" style={{ background: colors.fill, borderColor: colors.stroke }} />
              {label || type}
            </span>
          )
        })}
      </div>
      {showEdges && edgeTypes?.length ? (
        <div className="mt-1.5 flex flex-wrap gap-1.5 border-t border-line pt-1.5">
          {edgeTypes.map((type) => (
            <span key={type} className="inline-flex items-center gap-1 text-[9.5px] text-ink-subtle">
              <span className="h-0.5 w-4 rounded-full" style={{ background: EDGE_COLORS[type] || '#94A3B8' }} />
              {EDGE_LABELS[type] || type}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Mind map                                                                   */
/* -------------------------------------------------------------------------- */

function buildMindTree(graph) {
  const nodes = graph?.nodes || []
  const edges = graph?.edges || []
  const nodeById = new Map(nodes.map((node) => [node.id, node]))
  const rootId = nodes.find((node) => node.type === 'goal')?.id || nodes[0]?.id || ''
  const structural = nodes.filter((node) => STRUCTURAL_TYPES.has(node.type))
  const structuralById = new Map(structural.map((node) => [node.id, node]))
  const parentOf = new Map()
  const childrenOf = new Map(structural.map((node) => [node.id, []]))
  const preference = {
    decision: ['goal'],
    constraint: ['goal'],
    module: ['decision', 'goal'],
    feature: ['module'],
    subfeature: ['feature'],
    stage: ['module', 'decision', 'goal'],
    task: ['stage', 'feature', 'module', 'decision'],
    deliverable: ['stage'],
    result: ['goal'],
    experience: ['result'],
    improvement: ['result'],
  }
  for (const node of structural) {
    if (node.id === rootId) continue
    let parentId = ''
    if (node.type === 'constraint') {
      if (edges.some((edge) => edge.from === node.id && edge.to === rootId && edge.type === 'constrains')) parentId = rootId
    } else if (['result', 'experience', 'improvement'].includes(node.type)) {
      const edge = edges.find((item) => item.from === node.id && item.type === 'derivedFrom')
      if (edge && structuralById.has(edge.to)) parentId = edge.to
    }
    if (!parentId) {
      const incoming = edges
        .filter((edge) => edge.type === 'contains' && edge.to === node.id)
        .map((edge) => structuralById.get(edge.from))
        .filter(Boolean)
      for (const wanted of preference[node.type] || []) {
        const found = incoming.find((candidate) => candidate.type === wanted)
        if (found) { parentId = found.id; break }
      }
      if (!parentId && incoming.length) parentId = incoming[0].id
    }
    if (!parentId) parentId = rootId
    if (parentId && parentId !== node.id && childrenOf.has(parentId)) {
      childrenOf.get(parentId).push(node.id)
      parentOf.set(node.id, parentId)
    }
  }
  return { rootId, childrenOf, parentOf, nodeById, structuralById }
}

function MindMapView({ graph, selectedNodeId, onSelectNode, onOpenNode, activeTask }) {
  const tree = useMemo(() => buildMindTree(graph), [graph])
  const rootId = tree.rootId
  const [expanded, setExpanded] = useState(() => new Set(rootId ? [rootId] : []))
  const [search, setSearch] = useState('')
  const [searchMessage, setSearchMessage] = useState('')
  const [focusNodeId, setFocusNodeId] = useState('')
  const [showLegend, setShowLegend] = useState(false)
  const canvasRef = useRef(null)

  useEffect(() => {
    setExpanded(new Set(rootId ? [rootId] : []))
    setSearch('')
    setSearchMessage('')
    setFocusNodeId('')
  }, [graph?.candidateKey, rootId])

  const visible = useMemo(() => {
    const set = new Set()
    const walk = (id) => {
      if (!id || set.has(id)) return
      set.add(id)
      if (!expanded.has(id)) return
      for (const childId of tree.childrenOf.get(id) || []) walk(childId)
    }
    walk(rootId)
    return set
  }, [tree, expanded, rootId])

  const layout = useMemo(() => {
    const CARD_W = 222
    const CARD_H = 64
    const GAP_X = 76
    const GAP_Y = 18
    const PAD = 42
    const positions = new Map()
    let leafCursor = PAD
    const visit = (id, depth) => {
      const children = (tree.childrenOf.get(id) || []).filter((childId) => visible.has(childId))
      const x = PAD + depth * (CARD_W + GAP_X)
      if (!children.length) {
        const y = leafCursor
        leafCursor += CARD_H + GAP_Y
        positions.set(id, { x, y })
        return { top: y, bottom: y + CARD_H }
      }
      const spans = children.map((childId) => visit(childId, depth + 1))
      const top = Math.min(...spans.map((span) => span.top))
      const bottom = Math.max(...spans.map((span) => span.bottom))
      const y = (top + bottom) / 2 - CARD_H / 2
      positions.set(id, { x, y })
      return { top: Math.min(top, y), bottom: Math.max(bottom, y + CARD_H) }
    }
    if (rootId) visit(rootId, 0)
    let maxX = PAD
    let maxY = PAD
    for (const point of positions.values()) {
      maxX = Math.max(maxX, point.x + CARD_W)
      maxY = Math.max(maxY, point.y + CARD_H)
    }
    const links = []
    const collectLinks = (id) => {
      const parent = positions.get(id)
      if (!parent) return
      for (const childId of tree.childrenOf.get(id) || []) {
        if (!visible.has(childId)) continue
        const child = positions.get(childId)
        if (child) links.push({ id: `${id}-${childId}`, from: parent, to: child, fromId: id, toId: childId })
        collectLinks(childId)
      }
    }
    if (rootId) collectLinks(rootId)
    return { positions, links, width: maxX + PAD, height: maxY + PAD, cardWidth: CARD_W, cardHeight: CARD_H }
  }, [tree, visible, rootId])

  const viewport = useCanvasViewport(canvasRef, layout.width, layout.height, graph?.candidateKey || graph?.proposalId || '')

  useEffect(() => {
    if (!focusNodeId) return
    const point = layout.positions.get(focusNodeId)
    if (point) viewport.centerOn(point.x + layout.cardWidth / 2, point.y + layout.cardHeight / 2)
  }, [focusNodeId, layout, viewport.centerOn])

  const toggleNode = (id) => {
    const hasChildren = (tree.childrenOf.get(id) || []).length > 0
    if (!hasChildren) return
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const ancestorsOf = (id) => {
    const list = []
    let cursor = id
    while (tree.parentOf.has(cursor)) {
      cursor = tree.parentOf.get(cursor)
      list.push(cursor)
    }
    return list
  }

  const runSearch = () => {
    const query = search.trim().toLowerCase()
    if (!query) return
    const match = [...tree.structuralById.values()].find((node) => (
      `${node.title || ''} ${node.description || ''}`.toLowerCase().includes(query)
    ))
    if (!match) {
      setSearchMessage('未找到匹配节点')
      return
    }
    setSearchMessage('')
    setExpanded((prev) => new Set([...prev, ...ancestorsOf(match.id)]))
    setFocusNodeId(match.id)
    onSelectNode?.(match.id)
  }

  const expandAll = () => setExpanded(new Set([...tree.childrenOf.entries()].filter(([, kids]) => kids.length).map(([id]) => id)))
  const collapseAll = () => setExpanded(new Set(rootId ? [rootId] : []))
  const expandBranch = () => {
    const target = tree.structuralById.has(selectedNodeId) ? selectedNodeId : rootId
    const ids = new Set([...(tree.childrenOf.get(target) || [])])
    const queue = [...ids]
    while (queue.length) {
      const current = queue.shift()
      for (const childId of tree.childrenOf.get(current) || []) {
        if (!ids.has(childId)) { ids.add(childId); queue.push(childId) }
      }
    }
    setExpanded((prev) => new Set([...prev, ...ancestorsOf(target), ...(target ? [target] : []), ...ids]))
  }

  const centerSelected = () => {
    const target = layout.positions.has(selectedNodeId) ? selectedNodeId : rootId
    const point = layout.positions.get(target)
    if (point) viewport.centerOn(point.x + layout.cardWidth / 2, point.y + layout.cardHeight / 2)
  }

  const matches = search.trim() ? [...tree.structuralById.values()].filter((node) => (
    `${node.title || ''} ${node.description || ''}`.toLowerCase().includes(search.trim().toLowerCase())
  )) : []
  const presentTypes = [...new Set([...tree.structuralById.values()].map((node) => node.type))]

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-white px-3 py-2">
        <SearchBox value={search} onChange={setSearch} onSubmit={runSearch} placeholder="搜索节点，回车定位" />
        {searchMessage ? <span className="text-[10px] text-challenge">{searchMessage}</span> : null}
        <span className="mx-1 h-5 w-px bg-line" />
        <ToolButton onClick={expandAll} title="展开全部">展开全部</ToolButton>
        <ToolButton onClick={collapseAll} title="折叠全部">折叠全部</ToolButton>
        <ToolButton onClick={expandBranch} title="展开当前分支">展开当前分支</ToolButton>
        <span className="mx-1 h-5 w-px bg-line" />
        <ToolButton onClick={() => viewport.zoomBy(-0.12)} title="缩小"><Minus size={12} /></ToolButton>
        <span className="w-10 text-center font-mono text-[10px] text-ink-subtle">{Math.round(viewport.transform.scale * 100)}%</span>
        <ToolButton onClick={() => viewport.zoomBy(0.12)} title="放大"><Plus size={12} /></ToolButton>
        <ToolButton onClick={viewport.fit} title="适应画布"><Maximize2 size={12} />适应</ToolButton>
        <ToolButton onClick={centerSelected} title="居中当前节点"><Crosshair size={12} />居中</ToolButton>
        <ToolButton onClick={() => setShowLegend((value) => !value)} title="图例" active={showLegend}><Eye size={12} /></ToolButton>
        <span className="ml-auto text-[10px] text-ink-subtle">点击节点展开/折叠并查看详情</span>
      </div>
      <div
        ref={canvasRef}
        className="relative h-[clamp(600px,68vh,800px)] cursor-grab touch-none overflow-hidden bg-[radial-gradient(#E2E8F0_1px,transparent_1px)] [background-size:18px_18px] active:cursor-grabbing"
        {...viewport.panHandlers}
      >
        {!graph?.nodes?.length ? (
          <div className="flex h-full items-center justify-center text-xs text-ink-subtle">暂无决策节点</div>
        ) : (
          <svg width="100%" height="100%" className="select-none">
            <g transform={`translate(${viewport.transform.x} ${viewport.transform.y}) scale(${viewport.transform.scale})`}>
              {layout.links.map((link) => {
                const x1 = link.from.x + layout.cardWidth
                const y1 = link.from.y + layout.cardHeight / 2
                const x2 = link.to.x
                const y2 = link.to.y + layout.cardHeight / 2
                const mid = (x1 + x2) / 2
                return (
                  <path
                    key={link.id}
                    d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke="#CBD5E1"
                    strokeWidth="1.5"
                  />
                )
              })}
              {[...visible].map((id) => {
                const node = tree.structuralById.get(id)
                const point = layout.positions.get(id)
                if (!node || !point) return null
                const children = tree.childrenOf.get(id) || []
                const hasChildren = children.length > 0
                const isExpanded = expanded.has(id)
                const isRoot = id === rootId
                const isSelected = id === selectedNodeId
                const isMatched = matches.some((match) => match.id === id)
                const meta = statusMetaFor(node, graph, activeTask)
                const colors = nodeColors(node.type)
                return (
                  <g
                    key={id}
                    transform={`translate(${point.x} ${point.y})`}
                    className="cursor-pointer"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation()
                      toggleNode(id)
                      onOpenNode?.(id)
                    }}
                  >
                    <title>{`${node.title}\n${node.typeLabel} · ${meta.label}${hasChildren ? ` · ${children.length} 个子节点` : ''}`}</title>
                    <rect
                      width={layout.cardWidth}
                      height={layout.cardHeight}
                      rx="12"
                      fill={isRoot ? 'var(--color-brand-soft)' : colors.fill}
                      stroke={isSelected ? 'var(--color-brand)' : colors.stroke}
                      strokeWidth={isSelected ? 2.2 : 1.2}
                      filter={isRoot ? 'drop-shadow(0 4px 8px rgba(37,99,235,0.10))' : undefined}
                    />
                    {isRoot ? <rect x="0" y="0" width="5" height={layout.cardHeight} rx="2.5" fill="var(--color-brand)" /> : null}
                    {isMatched ? (
                      <rect x="-3" y="-3" width={layout.cardWidth + 6} height={layout.cardHeight + 6} rx="14" fill="none" stroke="var(--color-revised)" strokeWidth="1.5" strokeDasharray="4 3" />
                    ) : null}
                    <text x="14" y={isRoot ? 27 : 25} fontSize={isRoot ? 12.5 : 11} fontWeight={isRoot ? 700 : 600} fill={colors.text}>
                      {truncate(node.title, 26)}
                    </text>
                    <text x="14" y="46" fontSize="9.5" fill="#64748B">
                      {node.typeLabel} · {meta.label}{hasChildren ? ` · ${children.length} 个子节点` : ''}
                    </text>
                    {hasChildren ? (
                      <g transform={`translate(${layout.cardWidth - 22} 10)`}>
                        <circle cx="6" cy="6" r="8" fill="#FFFFFF" stroke="#CBD5E1" />
                        <text x="6" y="9.5" textAnchor="middle" fontSize="12" fontWeight="600" fill="#64748B">{isExpanded ? '−' : '+'}</text>
                      </g>
                    ) : null}
                  </g>
                )
              })}
            </g>
          </svg>
        )}
        {showLegend ? <Legend nodeTypes={presentTypes.map((type) => ({ type, label: nodeTypeLabel(type, graph) }))} /> : null}
        <div className="pointer-events-none absolute bottom-3 right-3 rounded-md border border-line bg-white/90 px-2 py-1 text-[9.5px] text-ink-subtle">
          根节点 → 模块 → 功能 / 阶段 → 任务 / 子功能 → 交付物 → 结果与经验
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Relation network                                                           */
/* -------------------------------------------------------------------------- */

function layoutNetwork(nodes, edges, pinnedId) {
  const positions = new Map()
  const WIDTH = 170
  const HEIGHT = 54
  const list = nodes
  list.forEach((node, index) => {
    if (node.id === pinnedId) {
      positions.set(node.id, { x: 0, y: 0 })
      return
    }
    const angle = index * 2.399963229728653
    const radius = 180 + (index % 5) * 42
    positions.set(node.id, { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius })
  })
  const links = edges.filter((edge) => positions.has(edge.from) && positions.has(edge.to))
  for (let iteration = 0; iteration < 90; iteration += 1) {
    const force = new Map(list.map((node) => [node.id, { x: 0, y: 0 }]))
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = positions.get(list[i].id)
        const b = positions.get(list[j].id)
        let dx = b.x - a.x
        let dy = b.y - a.y
        const dist = Math.max(45, Math.hypot(dx, dy))
        if (Math.abs(dx) + Math.abs(dy) < 0.01) { dx = (i + 1) * 0.1; dy = (j + 1) * 0.1 }
        const push = 82000 / (dist * dist)
        const ux = dx / dist
        const uy = dy / dist
        force.get(list[i].id).x -= ux * push
        force.get(list[i].id).y -= uy * push
        force.get(list[j].id).x += ux * push
        force.get(list[j].id).y += uy * push
      }
    }
    for (const edge of links) {
      const a = positions.get(edge.from)
      const b = positions.get(edge.to)
      let dx = b.x - a.x
      let dy = b.y - a.y
      const dist = Math.max(1, Math.hypot(dx, dy))
      const pull = (dist - 210) * 0.018
      const ux = dx / dist
      const uy = dy / dist
      force.get(edge.from).x += ux * pull
      force.get(edge.from).y += uy * pull
      force.get(edge.to).x -= ux * pull
      force.get(edge.to).y -= uy * pull
    }
    for (const node of list) {
      if (node.id === pinnedId) continue
      const p = positions.get(node.id)
      const f = force.get(node.id)
      p.x = p.x * 0.995 + f.x
      p.y = p.y * 0.995 + f.y
      p.x = clamp(p.x, -1200, 1200)
      p.y = clamp(p.y, -900, 900)
    }
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const point of positions.values()) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  if (!positions.size) return { positions, width: 800, height: 600, nodeWidth: WIDTH, nodeHeight: HEIGHT }
  const pad = 90
  const shiftX = pad - minX
  const shiftY = pad - minY
  for (const point of positions.values()) {
    point.x += shiftX
    point.y += shiftY
  }
  return {
    positions,
    width: maxX - minX + WIDTH + pad * 2,
    height: maxY - minY + HEIGHT + pad * 2,
    nodeWidth: WIDTH,
    nodeHeight: HEIGHT,
  }
}

function RelationView({ graph, selectedNodeId, onSelectNode, onOpenNode, selectedEdgeId, onSelectEdge, activeTask }) {
  const nodeById = useMemo(() => new Map((graph?.nodes || []).map((node) => [node.id, node])), [graph?.nodes])
  const nodeTypes = useMemo(() => ([...new Set((graph?.nodes || []).map((node) => node.type))]), [graph?.nodes])
  const edgeTypes = useMemo(() => {
    const present = new Set((graph?.edges || []).map((edge) => edge.type))
    return EDGE_ORDER.filter((type) => present.has(type))
  }, [graph?.edges])
  const [edgeEnabled, setEdgeEnabled] = useState(() => new Set(edgeTypes))
  const [nodeTypeEnabled, setNodeTypeEnabled] = useState(() => new Set(nodeTypes))
  const [showAll, setShowAll] = useState(false)
  const [expanded, setExpanded] = useState(new Set())
  const [search, setSearch] = useState('')
  const [searchMessage, setSearchMessage] = useState('')
  const [showLegend, setShowLegend] = useState(false)
  const canvasRef = useRef(null)

  useEffect(() => {
    setEdgeEnabled(new Set(edgeTypes))
    setNodeTypeEnabled(new Set(nodeTypes))
    setExpanded(new Set())
    setShowAll(false)
    setSearch('')
    setSearchMessage('')
  }, [graph?.candidateKey, graph?.proposalId, edgeTypes, nodeTypes])

  const focusId = selectedNodeId && nodeById.has(selectedNodeId)
    ? selectedNodeId
    : (graph?.nodes?.find((node) => node.type === 'goal')?.id || graph?.nodes?.[0]?.id || '')

  const visible = useMemo(() => {
    const base = new Set()
    if (showAll) {
      for (const node of graph?.nodes || []) base.add(node.id)
    } else {
      base.add(focusId)
      const sources = [focusId, ...expanded]
      for (const source of sources) {
        for (const edge of graph?.edges || []) {
          if (edge.from === source) base.add(edge.to)
          if (edge.to === source) base.add(edge.from)
        }
      }
    }
    const nodes = (graph?.nodes || []).filter((node) => base.has(node.id) && (nodeTypeEnabled.has(node.type) || node.id === focusId))
    const visibleSet = new Set(nodes.map((node) => node.id))
    const edges = (graph?.edges || []).filter((edge) => (
      visibleSet.has(edge.from) && visibleSet.has(edge.to) && edgeEnabled.has(edge.type)
    ))
    return { nodes, edges }
  }, [graph?.nodes, graph?.edges, focusId, expanded, showAll, edgeEnabled, nodeTypeEnabled])

  const layout = useMemo(
    () => layoutNetwork(visible.nodes, visible.edges, focusId),
    [visible.nodes, visible.edges, focusId],
  )
  const viewport = useCanvasViewport(canvasRef, layout.width, layout.height, `${graph?.candidateKey || graph?.proposalId || ''}:${focusId}:${showAll}`)

  const runSearch = () => {
    const query = search.trim().toLowerCase()
    if (!query) return
    const match = (graph?.nodes || []).find((node) => (
      `${node.title || ''} ${node.description || ''}`.toLowerCase().includes(query)
    ))
    if (!match) {
      setSearchMessage('未找到匹配节点')
      return
    }
    setSearchMessage('')
    setShowAll(false)
    setExpanded(new Set())
    onSelectNode?.(match.id)
  }

  const toggleExpanded = (id) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const matches = search.trim() ? (graph?.nodes || []).filter((node) => (
    `${node.title || ''} ${node.description || ''}`.toLowerCase().includes(search.trim().toLowerCase())
  )) : []

  const edgeOptions = edgeTypes.map((type) => ({
    id: type,
    label: edgeLabel(type, graph),
    count: (graph?.edges || []).filter((edge) => edge.type === type).length,
  }))
  const nodeOptions = nodeTypes.map((type) => ({
    id: type,
    label: nodeTypeLabel(type, graph),
    count: (graph?.nodes || []).filter((node) => node.type === type).length,
  }))
  const connectedIds = new Set([focusId])
  for (const edge of visible.edges) {
    if (edge.from === focusId || edge.to === focusId) {
      connectedIds.add(edge.from)
      connectedIds.add(edge.to)
    }
  }
  const presentNodeTypes = [...new Set(visible.nodes.map((node) => node.type))]

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-white px-3 py-2">
        <SearchBox value={search} onChange={setSearch} onSubmit={runSearch} placeholder="搜索并定位节点" />
        {searchMessage ? <span className="text-[10px] text-challenge">{searchMessage}</span> : null}
        <span className="mx-1 h-5 w-px bg-line" />
        <div className="flex rounded-lg border border-line p-0.5">
          <button
            type="button"
            onClick={() => setShowAll(false)}
            className={cn('rounded-md px-2 py-1 text-[10.5px]', !showAll ? 'bg-brand-soft font-medium text-brand' : 'text-ink-subtle')}
          >
            当前节点
          </button>
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className={cn('rounded-md px-2 py-1 text-[10.5px]', showAll ? 'bg-brand-soft font-medium text-brand' : 'text-ink-subtle')}
          >
            完整网络
          </button>
        </div>
        <FilterMenu label="关系筛选" items={edgeOptions} selected={edgeEnabled} onChange={setEdgeEnabled} />
        <FilterMenu label="节点筛选" items={nodeOptions} selected={nodeTypeEnabled} onChange={setNodeTypeEnabled} />
        <span className="mx-1 h-5 w-px bg-line" />
        <ToolButton onClick={() => viewport.zoomBy(-0.12)} title="缩小"><Minus size={12} /></ToolButton>
        <span className="w-10 text-center font-mono text-[10px] text-ink-subtle">{Math.round(viewport.transform.scale * 100)}%</span>
        <ToolButton onClick={() => viewport.zoomBy(0.12)} title="放大"><Plus size={12} /></ToolButton>
        <ToolButton onClick={viewport.fit} title="适应画布"><Maximize2 size={12} />适应</ToolButton>
        <ToolButton onClick={() => {
          const point = layout.positions.get(focusId)
          if (point) viewport.centerOn(point.x + layout.nodeWidth / 2, point.y + layout.nodeHeight / 2)
        }} title="居中当前节点"><Crosshair size={12} />居中</ToolButton>
        <ToolButton onClick={() => setShowLegend((value) => !value)} title="图例" active={showLegend}><Eye size={12} /></ToolButton>
        <span className="ml-auto text-[10px] text-ink-subtle">点击节点高亮关联，双击节点展开下一层</span>
      </div>
      <div
        ref={canvasRef}
        className="relative h-[clamp(600px,68vh,800px)] cursor-grab touch-none overflow-hidden bg-[radial-gradient(#E2E8F0_1px,transparent_1px)] [background-size:18px_18px] active:cursor-grabbing"
        {...viewport.panHandlers}
      >
        {!visible.edges.length ? (
          <div className="flex h-full items-center justify-center text-xs text-ink-subtle">
            {graph?.edges?.length ? '当前筛选下没有关系，请调整筛选条件。' : '当前节点暂无关联关系。'}
          </div>
        ) : (
          <svg width="100%" height="100%" className="select-none">
            <defs>
              {edgeTypes.map((type) => (
                <marker
                  key={type}
                  id={`relation-arrow-${type}`}
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill={EDGE_COLORS[type] || '#94A3B8'} />
                </marker>
              ))}
            </defs>
            <g transform={`translate(${viewport.transform.x} ${viewport.transform.y}) scale(${viewport.transform.scale})`}>
              {visible.edges.map((edge, index) => {
                const from = layout.positions.get(edge.from)
                const to = layout.positions.get(edge.to)
                if (!from || !to) return null
                const x1 = from.x + layout.nodeWidth / 2
                const y1 = from.y + layout.nodeHeight / 2
                const x2 = to.x + layout.nodeWidth / 2
                const y2 = to.y + layout.nodeHeight / 2
                let dx = x2 - x1
                let dy = y2 - y1
                const dist = Math.max(1, Math.hypot(dx, dy))
                const trim = (layout.nodeWidth / 2) + 6
                const startX = x1 + (dx / dist) * Math.min(trim, dist / 2)
                const startY = y1 + (dy / dist) * Math.min(trim, dist / 2)
                const endX = x2 - (dx / dist) * Math.min(trim, dist / 2)
                const endY = y2 - (dy / dist) * Math.min(trim, dist / 2)
                const bend = ((index % 5) - 2) * 14
                const nx = -dy / dist
                const ny = dx / dist
                const cx = (startX + endX) / 2 + nx * bend
                const cy = (startY + endY) / 2 + ny * bend
                const midX = 0.25 * startX + 0.5 * cx + 0.25 * endX
                const midY = 0.25 * startY + 0.5 * cy + 0.25 * endY
                const color = EDGE_COLORS[edge.type] || '#94A3B8'
                const selected = edge.id === selectedEdgeId
                const related = edge.from === focusId || edge.to === focusId
                return (
                  <g key={edge.id} className="cursor-pointer" onClick={(event) => { event.stopPropagation(); onSelectEdge?.(edge) }}>
                    <path d={`M ${startX} ${startY} Q ${cx} ${cy} ${endX} ${endY}`} fill="none" stroke="transparent" strokeWidth="14" />
                    <path
                      d={`M ${startX} ${startY} Q ${cx} ${cy} ${endX} ${endY}`}
                      fill="none"
                      stroke={color}
                      strokeWidth={selected ? 2.6 : related ? 1.8 : 1.2}
                      opacity={selected || related ? 0.95 : 0.45}
                      markerEnd={`url(#relation-arrow-${edge.type})`}
                    />
                    <text
                      x={midX}
                      y={midY - 4}
                      textAnchor="middle"
                      fontSize="9"
                      fill={selected ? color : '#64748B'}
                      stroke="#FFFFFF"
                      strokeWidth="3"
                      paintOrder="stroke"
                    >
                      {edgeLabel(edge.type, graph)}
                    </text>
                  </g>
                )
              })}
              {visible.nodes.map((node) => {
                const point = layout.positions.get(node.id)
                if (!point) return null
                const colors = nodeColors(node.type)
                const meta = statusMetaFor(node, graph, activeTask)
                const isFocus = node.id === focusId
                const isSelected = node.id === selectedNodeId
                const isMatched = matches.some((match) => match.id === node.id)
                const isConnected = showAll || connectedIds.has(node.id)
                return (
                  <g
                    key={node.id}
                    transform={`translate(${point.x} ${point.y})`}
                    className="cursor-pointer"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => { event.stopPropagation(); onOpenNode?.(node.id) }}
                    onDoubleClick={(event) => { event.stopPropagation(); toggleExpanded(node.id) }}
                  >
                    <title>{`${node.title}\n${node.typeLabel} · ${meta.label}\n单击查看详情，双击展开下一层`}</title>
                    <rect
                      width={layout.nodeWidth}
                      height={layout.nodeHeight}
                      rx="10"
                      fill={colors.fill}
                      stroke={isSelected || isFocus ? 'var(--color-brand)' : colors.stroke}
                      strokeWidth={isSelected || isFocus ? 2.2 : 1.2}
                      opacity={isConnected ? 1 : 0.42}
                    />
                    {isMatched ? (
                      <rect x="-3" y="-3" width={layout.nodeWidth + 6} height={layout.nodeHeight + 6} rx="12" fill="none" stroke="var(--color-revised)" strokeWidth="1.5" strokeDasharray="4 3" />
                    ) : null}
                    <text x="10" y="20" fontSize="10.5" fontWeight="600" fill={colors.text} opacity={isConnected ? 1 : 0.55}>
                      {truncate(node.title, 19)}
                    </text>
                    <text x="10" y="38" fontSize="9" fill="#64748B" opacity={isConnected ? 1 : 0.5}>
                      {node.typeLabel} · {meta.label}
                    </text>
                    <circle cx={layout.nodeWidth - 12} cy="12" r="3" fill={colors.stroke} opacity={isConnected ? 1 : 0.4} />
                  </g>
                )
              })}
            </g>
          </svg>
        )}
        {showLegend ? (
          <Legend
            nodeTypes={presentNodeTypes.map((type) => ({ type, label: nodeTypeLabel(type, graph) }))}
            edgeTypes={edgeTypes}
            showEdges
          />
        ) : null}
        <div className="pointer-events-none absolute bottom-3 right-3 rounded-md border border-line bg-white/90 px-2 py-1 text-[9.5px] text-ink-subtle">
          当前焦点：{nodeById.get(focusId)?.title || '未选择节点'}
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Roadmap                                                                    */
/* -------------------------------------------------------------------------- */

function parseDate(value) {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isNaN(time) ? null : time
}

function daysBetween(start, end) {
  return Math.round((end - start) / 86400000)
}

function formatShortDate(time) {
  if (!time) return ''
  const date = new Date(time)
  return `${date.getMonth() + 1}/${date.getDate()}`
}

function buildRoadmapRows(graph) {
  const nodes = graph?.nodes || []
  const edges = graph?.edges || []
  const nodeById = new Map(nodes.map((node) => [node.id, node]))
  const stages = nodes.filter((node) => node.type === 'stage')
  const taskByStage = new Map(stages.map((stage) => [stage.id, []]))
  const groupedTasks = new Set()
  for (const edge of edges) {
    if (edge.type !== 'contains') continue
    const from = nodeById.get(edge.from)
    const to = nodeById.get(edge.to)
    if (from?.type === 'stage' && to?.type === 'task') {
      taskByStage.get(from.id)?.push(to)
      groupedTasks.add(to.id)
    }
  }
  const rows = []
  for (const stage of stages) {
    rows.push({ kind: 'stage', node: stage })
    for (const task of taskByStage.get(stage.id) || []) rows.push({ kind: 'task', node: task, stageId: stage.id })
  }
  const looseTasks = nodes.filter((node) => node.type === 'task' && !groupedTasks.has(node.id))
  if (looseTasks.length) {
    rows.push({ kind: 'stage', node: { id: 'ungrouped-stage', title: '未分组任务', type: 'stage', typeLabel: '阶段' } })
    for (const task of looseTasks) rows.push({ kind: 'task', node: task, stageId: 'ungrouped-stage' })
  }
  return { rows, stages, taskByStage, nodeById }
}

function RoadmapView({ graph, selectedNodeId, onSelectNode, onOpenNode, activeTask, executionDetail }) {
  const { rows } = useMemo(() => buildRoadmapRows(graph), [graph])
  const nodeById = useMemo(() => new Map((graph?.nodes || []).map((node) => [node.id, node])), [graph?.nodes])
  const stages = useMemo(() => (graph?.nodes || []).filter((node) => node.type === 'stage'), [graph?.nodes])
  const [search, setSearch] = useState('')
  const [searchMessage, setSearchMessage] = useState('')
  const [highlightId, setHighlightId] = useState('')
  const [showLegend, setShowLegend] = useState(false)
  const [dayWidth, setDayWidth] = useState(32)
  const timelineScrollRef = useRef(null)
  const rowRefs = useRef(new Map())
  const isPlanning = !graph?.executionId
  const cancelled = activeTask?.status === 'CANCELLED'

  useEffect(() => {
    setSearch('')
    setSearchMessage('')
    setHighlightId('')
    setDayWidth(32)
  }, [graph?.candidateKey, graph?.proposalId])

  const taskRows = rows.filter((row) => row.kind === 'task')
  const taskSpans = new Map()
  for (const row of taskRows) {
    const start = parseDate(row.node.plannedStart)
    const end = parseDate(row.node.plannedEnd)
    if (start != null && end != null && end >= start) {
      taskSpans.set(row.node.id, { start, end })
    }
  }
  const stageSpans = new Map()
  for (const stage of stages) {
    const childIds = rows.filter((row) => row.kind === 'task' && row.stageId === stage.id).map((row) => row.node.id)
    const spans = childIds.map((id) => taskSpans.get(id)).filter(Boolean)
    const ownStart = parseDate(stage.plannedStart)
    const ownEnd = parseDate(stage.plannedEnd)
    if (ownStart != null && ownEnd != null && ownEnd >= ownStart) spans.push({ start: ownStart, end: ownEnd })
    if (spans.length) {
      stageSpans.set(stage.id, {
        start: Math.min(...spans.map((span) => span.start)),
        end: Math.max(...spans.map((span) => span.end)),
      })
    }
  }

  const allSpans = [...taskSpans.values(), ...stageSpans.values()]
  const hasTimeline = allSpans.length > 0
  const minDate = hasTimeline ? Math.min(...allSpans.map((span) => span.start)) : null
  const maxDate = hasTimeline ? Math.max(...allSpans.map((span) => span.end)) : null
  const rangeDays = hasTimeline ? Math.max(1, daysBetween(minDate, maxDate) + 1) : 0
  const timelineWidth = hasTimeline ? rangeDays * dayWidth + 32 : 0
  const rowHeight = 48
  const headerHeight = 36

  const barPosition = (span) => {
    if (!span) return null
    const offset = daysBetween(minDate, span.start)
    const days = Math.max(1, daysBetween(span.start, span.end) + 1)
    return { x: 16 + offset * dayWidth, width: Math.max(10, days * dayWidth) }
  }
  const barMap = new Map()
  rows.forEach((row, index) => {
    const span = row.kind === 'stage' ? stageSpans.get(row.node.id) : taskSpans.get(row.node.id)
    const position = barPosition(span)
    if (position) barMap.set(row.node.id, { ...position, y: index * rowHeight + 13, height: 22, row })
  })

  const dependencies = (graph?.edges || []).filter((edge) => edge.type === 'depends' && barMap.has(edge.from) && barMap.has(edge.to))

  const runSearch = () => {
    const query = search.trim().toLowerCase()
    if (!query) return
    const match = rows.map((row) => row.node).find((node) => (
      `${node.title || ''} ${node.description || ''}`.toLowerCase().includes(query)
    ))
    if (!match) {
      setSearchMessage('未找到匹配任务')
      return
    }
    setSearchMessage('')
    setHighlightId(match.id)
    onSelectNode?.(match.id)
    rowRefs.current.get(match.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const bar = barMap.get(match.id)
    if (bar && timelineScrollRef.current) {
      timelineScrollRef.current.scrollTo({ left: Math.max(0, bar.x - 100), behavior: 'smooth' })
    }
  }

  const focusSelected = () => {
    const targetId = barMap.has(selectedNodeId) ? selectedNodeId : rowRefs.current.keys().next().value
    const bar = barMap.get(targetId)
    if (bar && timelineScrollRef.current) {
      timelineScrollRef.current.scrollTo({ left: Math.max(0, bar.x - 100), behavior: 'smooth' })
    } else {
      rowRefs.current.get(targetId)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
  }

  const fitTimeline = () => {
    if (!hasTimeline) return
    const width = timelineScrollRef.current?.clientWidth || 900
    setDayWidth(clamp((width - 48) / rangeDays, 12, 80))
  }

  const matches = search.trim() ? rows.filter((row) => (
    `${row.node.title || ''} ${row.node.description || ''}`.toLowerCase().includes(search.trim().toLowerCase())
  )) : []
  const presentTypes = [...new Set(rows.map((row) => row.node.type))]

  if (!rows.length) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-white p-10 text-center text-xs text-ink-subtle">
        执行计划尚未生成，暂无阶段和任务。
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-white px-3 py-2">
        <SearchBox value={search} onChange={setSearch} onSubmit={runSearch} placeholder="搜索阶段或任务" />
        {searchMessage ? <span className="text-[10px] text-challenge">{searchMessage}</span> : null}
        <span className="mx-1 h-5 w-px bg-line" />
        {hasTimeline ? (
          <>
            <ToolButton onClick={() => setDayWidth((value) => clamp(value - 6, 12, 80))} title="缩小时间轴"><Minus size={12} /></ToolButton>
            <span className="w-14 text-center font-mono text-[10px] text-ink-subtle">{dayWidth}px/天</span>
            <ToolButton onClick={() => setDayWidth((value) => clamp(value + 6, 12, 80))} title="放大时间轴"><Plus size={12} /></ToolButton>
            <ToolButton onClick={fitTimeline} title="适应画布"><Maximize2 size={12} />适应</ToolButton>
            <ToolButton onClick={focusSelected} title="定位当前任务"><Crosshair size={12} />居中</ToolButton>
          </>
        ) : null}
        <ToolButton onClick={() => setShowLegend((value) => !value)} title="图例" active={showLegend}><Eye size={12} /></ToolButton>
        <span className="ml-auto text-[10px] text-ink-subtle">
          {hasTimeline ? '甘特时间轴 · 依赖关系来自真实任务' : '无计划时间，按阶段顺序展示'}
        </span>
      </div>

      {isPlanning || cancelled ? (
        <div className={cn(
          'border-b px-4 py-2.5 text-[11px] leading-5',
          cancelled ? 'border-slate-200 bg-slate-50 text-slate-600' : 'border-amber-200 bg-amber-50 text-amber-800',
        )}>
          {cancelled
            ? '任务已取消：以下为历史决策与规划记录，不代表正在执行的路线图。'
            : graph?.approved
              ? '方案已批准，但 Host 尚未生成执行实体：当前仅展示规划阶段，不代表实际执行状态。'
              : '候选方案尚未经过老板审批：当前仅展示规划路线，不代表真实执行。'}
        </div>
      ) : null}

      {hasTimeline ? (
        <div className="flex min-h-[600px]">
          <div className="w-[380px] shrink-0 border-r border-line bg-white">
            <div className="flex h-9 items-center border-b border-line px-3 text-[10px] font-semibold text-ink-subtle">
              阶段 / 任务 / 负责人 / 状态
            </div>
          <div>
              {rows.map((row) => {
                const node = row.node
                const meta = statusMetaFor(node, graph, activeTask)
                const isStage = row.kind === 'stage'
                const isSelected = node.id === selectedNodeId
                const isMatch = matches.some((item) => item.node.id === node.id)
                return (
                  <button
                    key={`${row.kind}-${node.id}`}
                    ref={(element) => {
                      if (element) rowRefs.current.set(node.id, element)
                    }}
                    type="button"
                    onClick={() => { if (nodeById.has(node.id)) onOpenNode?.(node.id) }}
                    className={cn(
                      'flex h-12 w-full items-center gap-2 border-b border-line px-3 text-left transition-colors',
                      isStage ? 'bg-slate-50/70' : 'bg-white hover:bg-slate-50/60',
                      isSelected && 'bg-brand-soft/60',
                      isMatch && 'ring-1 ring-inset ring-revised/40',
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className={cn('truncate text-[11px]', isStage ? 'font-semibold text-ink' : 'font-medium text-ink-muted')}>
                        {isStage ? node.title : truncate(node.title, 28)}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[9.5px] text-ink-subtle">
                        {isStage ? (
                          <span>{node.owner || '负责人待定'}{node.progress != null ? ` · ${node.progress}%` : ''}</span>
                        ) : (
                          <>
                            <span>{node.owner || '待指定'}</span>
                            <span>·</span>
                            <span>{node.progress || 0}%</span>
                            {node.plannedStart && node.plannedEnd ? <span>· {formatShortDate(parseDate(node.plannedStart))}→{formatShortDate(parseDate(node.plannedEnd))}</span> : null}
                          </>
                        )}
                      </div>
                    </div>
                    <Pill tone={meta.tone} className="shrink-0 text-[9.5px]">{meta.label}</Pill>
                  </button>
                )
              })}
            </div>
          </div>
          <div ref={timelineScrollRef} className="min-w-0 flex-1 overflow-x-auto">
            <div style={{ width: timelineWidth }} className="min-w-full">
              <div className="relative border-b border-line bg-slate-50/40" style={{ height: headerHeight }}>
                {Array.from({ length: Math.ceil(rangeDays / Math.max(1, Math.ceil(rangeDays / 12))) }).map((_, index) => {
                  const step = Math.max(1, Math.ceil(rangeDays / 12))
                  const dayOffset = index * step
                  if (dayOffset >= rangeDays) return null
                  const x = 16 + dayOffset * dayWidth
                  return (
                    <div key={dayOffset} className="absolute top-0 h-full border-l border-line/70" style={{ left: x }}>
                      <span className="absolute left-1 top-2 whitespace-nowrap font-mono text-[9px] text-ink-subtle">
                        {formatShortDate(minDate + dayOffset * 86400000)}
                      </span>
                    </div>
                  )
                })}
              </div>
              <div className="relative" style={{ height: rows.length * rowHeight }}>
                <svg width={timelineWidth} height={rows.length * rowHeight} className="block">
                  {Array.from({ length: Math.ceil(rangeDays / Math.max(1, Math.ceil(rangeDays / 12))) }).map((_, index) => {
                    const dayOffset = index * Math.max(1, Math.ceil(rangeDays / 12))
                    if (dayOffset >= rangeDays) return null
                    return (
                      <line
                        key={dayOffset}
                        x1={16 + dayOffset * dayWidth}
                        x2={16 + dayOffset * dayWidth}
                        y1="0"
                        y2={rows.length * rowHeight}
                        stroke="#F1F5F9"
                      />
                    )
                  })}
                  {rows.map((row, index) => (
                    <line
                      key={`row-${row.kind}-${row.node.id}`}
                      x1="0"
                      x2={timelineWidth}
                      y1={(index + 1) * rowHeight}
                      y2={(index + 1) * rowHeight}
                      stroke="#F1F5F9"
                    />
                  ))}
                  {dependencies.map((edge) => {
                    const from = barMap.get(edge.from)
                    const to = barMap.get(edge.to)
                    if (!from || !to) return null
                    const x1 = from.x + from.width
                    const y1 = from.y + from.height / 2
                    const x2 = to.x
                    const y2 = to.y + to.height / 2
                    const midX = x1 + 14
                    return (
                      <path
                        key={edge.id}
                        d={`M ${x1} ${y1} C ${midX} ${y1}, ${x2 - 20} ${y2}, ${x2} ${y2}`}
                        fill="none"
                        stroke="#0284C7"
                        strokeWidth="1.2"
                        markerEnd="url(#roadmap-dependency-arrow)"
                        opacity="0.75"
                      />
                    )
                  })}
                  <defs>
                    <marker id="roadmap-dependency-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                      <path d="M 0 0 L 10 5 L 0 10 z" fill="#0284C7" />
                    </marker>
                  </defs>
                  {rows.map((row) => {
                    const bar = barMap.get(row.node.id)
                    if (!bar) return null
                    const node = row.node
                    const meta = statusMetaFor(node, graph, activeTask)
                    const isStage = row.kind === 'stage'
                    const isPlanningBar = !graph?.executionId
                    const colors = isStage
                      ? { base: '#E0E7FF', strong: '#4F46E5' }
                      : (EXECUTION_STATUS_META[node.status]?.tone === 'approved'
                        ? { base: '#D1FAE5', strong: '#059669' }
                        : EXECUTION_STATUS_META[node.status]?.tone === 'analysis'
                          ? { base: '#DBEAFE', strong: '#2563EB' }
                          : EXECUTION_STATUS_META[node.status]?.tone === 'revised'
                            ? { base: '#FEF3C7', strong: '#D97706' }
                            : EXECUTION_STATUS_META[node.status]?.tone === 'challenge'
                              ? { base: '#FEE2E2', strong: '#E11D48' }
                              : { base: '#E2E8F0', strong: '#64748B' })
                    const progress = isStage ? 100 : clamp(Number(node.progress) || 0, 0, 100)
                    const selected = node.id === selectedNodeId
                    return (
                      <g
                        key={`bar-${row.kind}-${node.id}`}
                        className="cursor-pointer"
                        onClick={(event) => { event.stopPropagation(); onOpenNode?.(node.id) }}
                      >
                        <title>{`${node.title}\n${meta.label}${isStage ? '' : ` · ${progress}%`}`}</title>
                        <rect
                          x={bar.x}
                          y={bar.y}
                          width={bar.width}
                          height={bar.height}
                          rx="5"
                          fill={colors.base}
                          stroke={selected ? 'var(--color-brand)' : isStage ? '#C7D2FE' : colors.strong}
                          strokeWidth={selected ? 2 : 1}
                          strokeDasharray={isPlanningBar ? '4 3' : undefined}
                        />
                        {!isStage ? (
                          <rect
                            x={bar.x}
                            y={bar.y}
                            width={bar.width * progress / 100}
                            height={bar.height}
                            rx="5"
                            fill={colors.strong}
                            opacity="0.55"
                          />
                        ) : null}
                      </g>
                    )
                  })}
                </svg>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="max-h-[calc(68vh-80px)] overflow-y-auto p-4">
          <div className="space-y-4">
            {rows.filter((row) => row.kind === 'stage').map((row, stageIndex) => {
              const stage = row.node
              const stageMeta = statusMetaFor(stage, graph, activeTask)
              const childTasks = rows.filter((entry) => entry.kind === 'task' && entry.stageId === stage.id).map((entry) => entry.node)
              return (
                <section key={stage.id} className="rounded-xl border border-line bg-slate-50/40 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <button type="button" onClick={() => { if (nodeById.has(stage.id)) onOpenNode?.(stage.id) }} className="min-w-0 text-left">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft font-mono text-[10px] font-semibold text-brand">{stageIndex + 1}</span>
                        <h3 className="text-sm font-semibold text-ink">{stage.title}</h3>
                        <Pill tone={stageMeta.tone}>{stageMeta.label}</Pill>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-ink-subtle">
                        <span>负责人：{stage.owner || '待指定'}</span>
                        <span>进度：{stage.progress || 0}%</span>
                        {stage.plannedStart || stage.plannedEnd ? <span>{stage.plannedStart || '待排期'} → {stage.plannedEnd || '待排期'}</span> : null}
                      </div>
                      {stage.acceptanceCriteria ? <p className="mt-1 text-[10px] leading-4 text-ink-subtle">验收：{stage.acceptanceCriteria}</p> : null}
                      {stage.blockers?.length ? <p className="mt-1 text-[10px] text-challenge">阻塞：{stage.blockers.join('；')}</p> : null}
                    </button>
                  </div>
                  <div className="mt-3 space-y-2 border-l-2 border-line pl-3">
                    {childTasks.length ? childTasks.map((task) => {
                      const meta = statusMetaFor(task, graph, activeTask)
                      const deps = (graph?.edges || [])
                        .filter((edge) => edge.type === 'depends' && (edge.from === task.id || edge.to === task.id))
                        .map((edge) => nodeById.get(edge.from === task.id ? edge.to : edge.from))
                        .filter(Boolean)
                      const isMatch = matches.some((item) => item.node.id === task.id)
                      return (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => onOpenNode?.(task.id)}
                          className={cn(
                            'flex w-full items-start justify-between gap-3 rounded-lg border border-line bg-white px-3 py-2 text-left transition-colors hover:border-line-strong',
                            task.id === selectedNodeId && 'border-brand/40 bg-brand-soft/30',
                            isMatch && 'ring-1 ring-revised/40',
                          )}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-medium text-ink">{task.title}</span>
                              <Pill tone={meta.tone} className="text-[9.5px]">{meta.label}</Pill>
                            </div>
                            {task.description ? <p className="mt-0.5 line-clamp-1 text-[10px] text-ink-subtle">{task.description}</p> : null}
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-ink-subtle">
                              <span>负责人：{task.owner || '待指定'}</span>
                              <span>进度：{task.progress || 0}%</span>
                              {task.plannedStart || task.plannedEnd ? <span>{task.plannedStart || '待排期'} → {task.plannedEnd || '待排期'}</span> : null}
                            </div>
                            {deps.length ? <div className="mt-1 truncate text-[10px] text-analysis">依赖：{deps.map((dep) => dep.title).join('、')}</div> : null}
                            {task.acceptanceCriteria ? <p className="mt-1 text-[10px] leading-4 text-ink-subtle">验收：{task.acceptanceCriteria}</p> : null}
                          </div>
                          <span className="shrink-0 font-mono text-[10px] tabular-nums text-ink-subtle">{task.progress || 0}%</span>
                        </button>
                      )
                    }) : <div className="text-[10.5px] text-ink-subtle">尚未拆解任务。</div>}
                  </div>
                </section>
              )
            })}
          </div>
        </div>
      )}

      {showLegend ? (
        <div className="border-t border-line bg-white px-3 py-2">
          <Legend
            inline
            nodeTypes={presentTypes.map((type) => ({ type, label: nodeTypeLabel(type, graph) }))}
          />
        </div>
      ) : null}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Drawer                                                                     */
/* -------------------------------------------------------------------------- */

function neighborNodes(node, graph) {
  const nodeById = new Map((graph?.nodes || []).map((item) => [item.id, item]))
  const entries = []
  for (const edge of graph?.edges || []) {
    if (edge.from === node.id || edge.to === node.id) {
      const otherId = edge.from === node.id ? edge.to : edge.from
      const other = nodeById.get(otherId)
      if (other) entries.push({ node: other, edge })
    }
  }
  return entries
}

function parentChildren(node, graph) {
  const nodeById = new Map((graph?.nodes || []).map((item) => [item.id, item]))
  const parents = []
  const children = []
  const seenParents = new Set()
  const seenChildren = new Set()
  for (const edge of graph?.edges || []) {
    if (edge.type === 'contains') {
      if (edge.to === node.id) {
        const parent = nodeById.get(edge.from)
        if (parent && !seenParents.has(parent.id)) { seenParents.add(parent.id); parents.push({ node: parent, edge }) }
      }
      if (edge.from === node.id) {
        const child = nodeById.get(edge.to)
        if (child && !seenChildren.has(child.id)) { seenChildren.add(child.id); children.push({ node: child, edge }) }
      }
    }
    if (edge.type === 'derivedFrom') {
      if (edge.from === node.id) {
        const parent = nodeById.get(edge.to)
        if (parent && !seenParents.has(parent.id)) { seenParents.add(parent.id); parents.push({ node: parent, edge }) }
      }
      if (edge.to === node.id) {
        const child = nodeById.get(edge.from)
        if (child && !seenChildren.has(child.id)) { seenChildren.add(child.id); children.push({ node: child, edge }) }
      }
    }
  }
  return { parents, children }
}

function sourceEntries(source) {
  if (!source || typeof source !== 'object') return []
  return Object.entries(source)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => [key, typeof value === 'string' ? value : JSON.stringify(value)])
}

function DrawerChip({ node, onClick }) {
  return (
    <button
      type="button"
      onClick={() => onClick?.()}
      className="inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-slate-50 px-2 py-0.5 text-[10px] text-ink-muted hover:border-line-strong hover:text-ink"
    >
      <span className="truncate">{node.title}</span>
    </button>
  )
}

function Section({ title, children }) {
  if (!children) return null
  return (
    <section className="border-t border-line pt-3">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">{title}</div>
      <div className="mt-1.5">{children}</div>
    </section>
  )
}

function NodeDetailDrawer({
  open, node, edge, graph, activeTask, historicalVersion, executionDetail,
  onClose, onSelectNode, onJumpProposal, onJumpExecution,
}) {
  if (!open) return null
  const nodeById = new Map((graph?.nodes || []).map((item) => [item.id, item]))
  const title = edge ? '关系详情' : '节点详情'
  return (
    <aside className="aec-decision-drawer fixed inset-y-0 right-0 z-50 flex w-[410px] max-w-[94vw] flex-col border-l border-line bg-white shadow-soft">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <div className="text-sm font-semibold text-ink">{title}</div>
          <div className="mt-0.5 text-[10px] text-ink-subtle">
            {node ? `${node.layerLabel} · ${node.typeLabel}` : edge ? `${edgeLabel(edge.type, graph)}关系` : ''}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭详情抽屉"
          className="rounded-lg p-1.5 text-ink-subtle hover:bg-slate-100 hover:text-ink"
        >
          <X size={16} />
        </button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {historicalVersion ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] leading-4 text-amber-800">
            历史快照：v{historicalVersion.version} · {historicalVersion.reason}（不随执行中心实时更新）
          </p>
        ) : null}

        {edge ? (() => {
          const from = nodeById.get(edge.from)
          const to = nodeById.get(edge.to)
          return (
            <>
              <div className="flex items-center gap-2 text-[11px]">
                <button type="button" onClick={() => from && onSelectNode?.(from.id)} className="min-w-0 truncate text-left font-medium text-ink hover:text-brand">{from?.title || edge.from}</button>
                <span className="shrink-0 rounded-full border border-line bg-slate-50 px-2 py-0.5 text-[9.5px] text-ink-subtle">{edgeLabel(edge.type, graph)}</span>
                <button type="button" onClick={() => to && onSelectNode?.(to.id)} className="min-w-0 truncate text-left font-medium text-ink hover:text-brand">{to?.title || edge.to}</button>
              </div>
              <div className="rounded-lg border border-line bg-slate-50/60 p-3 text-[10.5px] leading-5 text-ink-muted">
                <div className="font-medium text-ink">关系来源</div>
                <div>关系 ID：{edge.id}</div>
                <div>所属方案：第 {graph?.cycle ?? '—'} 轮 · {graph?.proposalTitle || '—'}</div>
                <div className="mt-1">起点：{from?.title || '—'}（{from?.typeLabel || '未知'}）</div>
                <div>终点：{to?.title || '—'}（{to?.typeLabel || '未知'}）</div>
                {from?.source ? <div className="mt-1 break-all">起点来源：{JSON.stringify(from.source)}</div> : null}
                {to?.source ? <div className="break-all">终点来源：{JSON.stringify(to.source)}</div> : null}
              </div>
            </>
          )
        })() : null}

        {node && !edge ? (
          <>
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-sm font-semibold leading-5 text-ink">{node.title}</h3>
              <Pill tone={statusMetaFor(node, graph, activeTask).tone}>{statusMetaFor(node, graph, activeTask).label}</Pill>
            </div>
            {node.description ? <p className="text-[11px] leading-5 text-ink-muted">{node.description}</p> : null}
            {historicalVersion ? null : (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={onJumpProposal}>查看方案详情</Button>
                {graph?.executionId ? <Button type="button" variant="secondary" size="sm" onClick={onJumpExecution}>打开执行管理</Button> : null}
              </div>
            )}

            <Section title="基本状态">
              <div className="space-y-1.5 text-[10.5px] leading-4 text-ink-subtle">
                <div className="flex justify-between gap-3"><span>状态</span><span className="text-right text-ink-muted">{statusMetaFor(node, graph, activeTask).label} · 进度 {node.progress || 0}%</span></div>
                <div className="flex justify-between gap-3"><span>负责人</span><span className="text-right text-ink-muted">{node.owner || '待指定'}</span></div>
                {node.plannedStart ? <div className="flex justify-between gap-3"><span>计划开始</span><span className="text-ink-muted">{node.plannedStart}</span></div> : null}
                {node.plannedEnd ? <div className="flex justify-between gap-3"><span>计划完成</span><span className="text-ink-muted">{node.plannedEnd}</span></div> : null}
                {node.blockers?.length ? <div><span className="text-challenge">当前阻塞：</span><span className="text-ink-muted">{node.blockers.join('；')}</span></div> : null}
                {node.acceptanceCriteria ? <div><span>验收标准：</span><span className="text-ink-muted">{node.acceptanceCriteria}</span></div> : null}
                {node.deliverables?.length ? <div><span>交付物：</span><span className="text-ink-muted">{node.deliverables.join('；')}</span></div> : null}
                {node.details?.moduleName ? <div><span>所属模块：</span><span className="text-ink-muted">{node.details.moduleName}</span></div> : null}
                {node.details?.featureName ? <div><span>所属功能：</span><span className="text-ink-muted">{node.details.featureName}</span></div> : null}
                {node.details?.technicalDesign ? <div><span>技术设计：</span><span className="text-ink-muted">{node.details.technicalDesign}</span></div> : null}
                {node.details?.testTasks?.length ? <div><span>测试任务：</span><span className="text-ink-muted">{node.details.testTasks.join('；')}</span></div> : null}
              </div>
            </Section>

            {(() => {
              const { parents, children } = parentChildren(node, graph)
              return (
                <>
                  <Section title="上级节点">
                    {parents.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {parents.map(({ node: parent, edge: relation }) => (
                          <DrawerChip key={`${parent.id}-${relation.id}`} node={{ ...parent, title: `${parent.title} · ${edgeLabel(relation.type, graph)}` }} onClick={() => onSelectNode?.(parent.id)} />
                        ))}
                      </div>
                    ) : <div className="text-[10.5px] text-ink-subtle">根节点</div>}
                  </Section>
                  <Section title="子节点">
                    {children.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {children.map(({ node: child }) => (
                          <DrawerChip key={child.id} node={child} onClick={() => onSelectNode?.(child.id)} />
                        ))}
                      </div>
                    ) : <div className="text-[10.5px] text-ink-subtle">无子节点</div>}
                  </Section>
                </>
              )
            })()}

            {(() => {
              const neighbors = neighborNodes(node, graph)
              const evidence = neighbors.filter(({ node: other, edge: relation }) => (
                ['analysis', 'evidence', 'assumption', 'objection', 'controversy', 'risk', 'constraint'].includes(other.type)
                || ['supports', 'rebuts', 'risks', 'validates', 'constrains'].includes(relation.type)
              ))
              const tasks = neighbors.filter(({ node: other }) => ['stage', 'task', 'deliverable'].includes(other.type))
              const results = neighbors.filter(({ node: other }) => ['result', 'experience', 'improvement'].includes(other.type))
              const data = [
                { title: '关联证据与论证', items: evidence },
                { title: '关联任务', items: tasks },
                { title: '关联结果与经验', items: results },
              ].filter((group) => group.items.length)
              return data.map((group) => (
                <Section key={group.title} title={group.title}>
                  <div className="flex flex-wrap gap-1.5">
                    {group.items.slice(0, 16).map(({ node: other, edge: relation }) => (
                      <DrawerChip key={`${other.id}-${relation.id}`} node={{ ...other, title: `${other.title} · ${edgeLabel(relation.type, graph)}` }} onClick={() => onSelectNode?.(other.id)} />
                    ))}
                  </div>
                </Section>
              ))
            })()}

            {node.type === 'result' && node.details ? (
              <Section title="结果与复盘">
                <div className="space-y-1.5 rounded-lg border border-line bg-slate-50/60 p-3 text-[10.5px] leading-4 text-ink-muted">
                  <div><span className="text-ink-subtle">实际结果：</span>{node.details.actualResults || '—'}</div>
                  <div><span className="text-ink-subtle">教训：</span>{node.details.lessons || '—'}</div>
                  <div><span className="text-ink-subtle">老板评价：</span>{node.details.bossEvaluation || '—'}</div>
                  <div><span className="text-ink-subtle">评价时间：</span>{node.details.evaluatedAt || '—'}</div>
                </div>
              </Section>
            ) : null}

            {node.type === 'experience' && node.details ? (
              <Section title="经验记录">
                <div className="space-y-1.5 rounded-lg border border-line bg-slate-50/60 p-3 text-[10.5px] leading-4 text-ink-muted">
                  <div><span className="text-ink-subtle">适用范围：</span>{node.details.scope || '—'}</div>
                  <div><span className="text-ink-subtle">版本：</span>v{node.details.version || 1}</div>
                  <div><span className="text-ink-subtle">当时假设：</span>{node.details.assumptions || '—'}</div>
                  <div><span className="text-ink-subtle">证据：</span>{node.details.evidence || '—'}</div>
                  <div><span className="text-ink-subtle">实际结果：</span>{node.details.actualResults || '—'}</div>
                  <div><span className="text-ink-subtle">偏差：</span>{node.details.deviation || '—'}</div>
                </div>
              </Section>
            ) : null}

            {node.source ? (
              <Section title="来源与依据">
                <div className="rounded-lg border border-line bg-slate-50/60 p-2.5">
                  <dl className="space-y-1">
                    {sourceEntries(node.source).map(([key, value]) => (
                      <div key={key} className="flex gap-2 text-[10px] leading-4">
                        <dt className="shrink-0 font-medium text-ink-subtle">{key}</dt>
                        <dd className="min-w-0 break-all text-ink-muted">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </Section>
            ) : null}

            {(() => {
              const changes = (executionDetail?.changeLog || []).filter((entry) => (
                entry.targetId && node.source?.id && entry.targetId === node.source.id
              )).slice(-5).reverse()
              if (!changes.length) return null
              return (
                <Section title="任务变更记录">
                  <div className="space-y-2">
                    {changes.map((entry) => (
                      <div key={entry.id} className="rounded-lg border border-line bg-slate-50/60 p-2.5 text-[10px] leading-4 text-ink-muted">
                        <div className="flex justify-between gap-2">
                          <span className="font-medium text-ink">{entry.actor || '老板'}</span>
                          <span className="text-ink-subtle">{entry.at || ''}</span>
                        </div>
                        <div>{entry.changes?.map((change) => `${change.field}: ${change.before ?? '—'} → ${change.after ?? '—'}`).join('；')}</div>
                        {entry.reason ? <div className="text-ink-subtle">原因：{entry.reason}</div> : null}
                      </div>
                    ))}
                  </div>
                </Section>
              )
            })()}

            {node.upstream?.length || node.downstream?.length ? (
              <Section title="上下游关系">
                <div className="flex flex-wrap gap-1.5">
                  {[...(node.upstream || []), ...(node.downstream || [])].map((item, index) => (
                    <DrawerChip key={`${item.id}-${index}`} node={{ ...item, title: `${item.typeLabel} · ${item.title}` }} onClick={() => onSelectNode?.(item.id)} />
                  ))}
                </div>
              </Section>
            ) : null}
          </>
        ) : null}
      </div>
    </aside>
  )
}

export { MindMapView, NodeDetailDrawer, RelationView, RoadmapView, statusMetaFor, taskStatusMeta }
