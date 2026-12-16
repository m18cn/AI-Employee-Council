import { useEffect, useMemo, useRef, useState } from 'react'
import { Lock, Megaphone, MessagesSquare, RefreshCw, ShieldCheck, X, Zap } from 'lucide-react'
import BossBar from '../components/roundtable/BossBar.jsx'
import ConsensusPanel from '../components/roundtable/ConsensusPanel.jsx'
import SeatCard from '../components/roundtable/SeatCard.jsx'
import TerminalLog from '../components/roundtable/TerminalLog.jsx'
import TimelineGroup from '../components/roundtable/TimelineGroup.jsx'
import Pill from '../components/ui/Pill.jsx'
import { promptTemplatesFor } from '../data/promptTemplates.js'
import { useApp } from '../state/AppContext.jsx'

export default function RoundtablePage() {
  const { activeTask, employees } = useApp()
  const [seatFilter, setSeatFilter] = useState(null)
  const [highlightId, setHighlightId] = useState(null)
  const timerRef = useRef(null)

  useEffect(() => {
    setSeatFilter(null)
    setHighlightId(null)
  }, [activeTask?.id])

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current)
  }, [])

  const messages = activeTask?.messages || []
  const msgById = useMemo(() => new Map(messages.map((message) => [message.id, message])), [messages])

  if (!activeTask) {
    return <div className="p-6 text-sm text-ink-subtle">暂无任务，请先在决策工作台创建客户需求。</div>
  }

  const participants = (activeTask.employeeIds || [])
    .map((id) => employees.find((employee) => employee.id === id))
    .filter(Boolean)
  const seatStatus = activeTask.seatStatus || {}
  const directions = promptTemplatesFor(activeTask.promptTemplateIds)
  const preparing = ['CREATED', 'TEAM_BUILDING'].includes(activeTask.status)
  const waitingAnalysis = activeTask.status === 'ANALYZING' || preparing
  const filterEmployee = seatFilter ? employees.find((employee) => employee.id === seatFilter) : null

  const matchesFilter = (message) => {
    if (!seatFilter) return true
    if (message.employeeId === seatFilter || message.targetEmployeeId === seatFilter) return true
    if (message.refId && msgById.get(message.refId)?.employeeId === seatFilter) return true
    return false
  }
  const visibleMessages = messages.filter(matchesFilter)
  const analysisMessages = visibleMessages.filter((message) => message.stage === 'analysis')
  const openingMessages = visibleMessages.filter((message) => message.stage === 'opening')
  const debateMessages = visibleMessages.filter((message) => message.stage === 'debate')
  const debateRounds = [...new Set(debateMessages.map((message) => message.round))].sort((a, b) => a - b)

  const groups = []
  if (analysisMessages.length) {
    groups.push({
      id: 'analysis',
      title: '阶段一 · 独立分析',
      tag: '互不可见',
      subtitle: '各员工在隔离上下文中完成分析，未读取其他员工结论',
      tone: 'analysis',
      icon: Lock,
      messages: analysisMessages,
    })
  }
  if (openingMessages.length) {
    groups.push({
      id: 'opening',
      title: '阶段二 · 初始观点公开',
      tag: '首次公开',
      subtitle: '独立分析结果首次公开，形成圆桌讨论初始材料',
      tone: 'brand',
      icon: Megaphone,
      messages: openingMessages,
    })
  }
  for (const round of debateRounds) {
    groups.push({
      id: `round-${round}`,
      title: `阶段三 & 四 · 交叉质疑与观点修正 · 第 ${round} 轮`,
      tag: `Round ${round}`,
      subtitle: round === 1
        ? '真实成员间消息通信：引用对方实际发言并直接回应'
        : '回应质疑、补充证据并记录观点修正',
      tone: round === 1 ? 'challenge' : 'revised',
      icon: round === 1 ? Zap : RefreshCw,
      messages: debateMessages.filter((message) => message.round === round),
    })
  }

  const locate = (refId) => {
    if (!refId) return
    setHighlightId(refId)
    const node = document.getElementById(`message-${refId}`)
    node?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setHighlightId(null), 2200)
  }

  const toggleSeat = (employeeId) => {
    setSeatFilter((current) => (current === employeeId ? null : employeeId))
  }

  return (
    <div className="flex min-h-full flex-col">
      <div className="mx-auto w-full max-w-[1500px] flex-1 space-y-5 px-6 py-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-ink">圆桌会议室</h1>
            <p className="mt-1 line-clamp-1 text-xs leading-5 text-ink-muted" title={activeTask.requirement}>
              会议议题：{activeTask.requirement}
            </p>
            {directions.length ? (
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] text-ink-subtle">讨论方向：</span>
                {directions.map((template) => (
                  <span
                    key={template.id}
                    title={template.body}
                    className="rounded-full border border-blue-200 bg-brand-soft px-2 py-0.5 text-[10.5px] font-medium text-brand"
                  >
                    {template.name}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="analysis">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
              Host 中继消息已启用
            </Pill>
            <Pill tone="neutral">
              <ShieldCheck size={11} />
              独立上下文隔离
            </Pill>
          </div>
        </div>

        <section className="rounded-xl border border-line bg-white p-4 shadow-card" aria-label="圆桌席位">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <MessagesSquare size={15} className="text-brand" />
                圆桌席位
              </h2>
              <p className="mt-1 text-[11px] leading-5 text-ink-subtle">
                {participants.length} 名参与员工 · 每个 Agent 拥有独立会话与模型 · 点击席位筛选其发言与往来消息
              </p>
            </div>
            {filterEmployee ? (
              <button
                type="button"
                onClick={() => setSeatFilter(null)}
                className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-brand-soft px-2.5 py-1 text-[10.5px] font-medium text-brand transition-colors hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
              >
                仅看 {filterEmployee.name} 的发言与往来
                <X size={11} />
              </button>
            ) : (
              <span className="text-[10.5px] text-ink-subtle">点击席位卡片可筛选</span>
            )}
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {participants.map((employee) => (
              <SeatCard
                key={employee.id}
                employee={employee}
                seat={seatStatus[employee.id]}
                selected={seatFilter === employee.id}
                paused={activeTask.status === 'PAUSED'}
                onToggle={() => toggleSeat(employee.id)}
              />
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,7.5fr)_minmax(300px,2.5fr)]">
          <section className="min-w-0 rounded-xl border border-line bg-white p-4 shadow-card" aria-label="讨论时间轴">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-ink">真实多 Agent 交互讨论流</h2>
                <p className="mt-1 text-[11px] leading-5 text-ink-subtle">消息来自各员工独立会话；点击引用块可定位原消息并高亮</p>
              </div>
              {filterEmployee ? (
                <span className="font-mono text-[10.5px] tabular-nums text-ink-subtle">
                  筛选后 {visibleMessages.length} / {messages.length} 条
                </span>
              ) : (
                <span className="font-mono text-[10.5px] tabular-nums text-ink-subtle">{messages.length} 条消息</span>
              )}
            </div>

            {waitingAnalysis && !groups.length ? (
              <div className="mt-4 flex items-start gap-3 rounded-xl border border-sky-200 bg-analysis-soft/70 px-4 py-4">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sky-200 bg-white text-analysis breathe">
                  <Lock size={14} />
                </span>
                <div>
                  <div className="text-xs font-semibold text-ink">{preparing ? '正在准备圆桌任务' : '独立分析进行中'}</div>
                  <p className="mt-1 text-[11.5px] leading-5 text-ink-muted">
                    {preparing
                      ? '团队正在组建并加载各员工的独立会话与 Skills；准备完成后自动开始独立分析。'
                      : '各员工正在彼此隔离的上下文中分析需求，分析完成前互不可见；完成后将自动公开初始观点并进入交叉讨论。'}
                  </p>
                </div>
              </div>
            ) : null}

            {activeTask.status === 'PAUSED' ? (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2.5 text-[11.5px] leading-5 text-slate-700">
                讨论已暂停：当前轮次、消息与各员工立场均已保留，可在顶部状态栏点击「继续讨论」恢复。
              </div>
            ) : null}

            {activeTask.status === 'FAILED' ? (
              <div className="mt-4 rounded-lg border border-rose-200 bg-challenge-soft px-3 py-2.5 text-[11.5px] leading-5 text-challenge">
                任务执行失败：{activeTask.failure?.message || '未知错误'}。请在顶部点击「从断点重试」恢复；已有检查点与消息均已保留。
              </div>
            ) : null}

            {groups.length ? (
              <div className="mt-4 space-y-3">
                {groups.map((group) => (
                  <TimelineGroup
                    key={group.id}
                    group={group}
                    employees={employees}
                    msgById={msgById}
                    highlightedId={highlightId}
                    onLocate={locate}
                  />
                ))}
              </div>
            ) : !waitingAnalysis && activeTask.status !== 'FAILED' ? (
              <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-line px-4 py-10 text-center">
                <div className="text-xs font-medium text-ink">暂无讨论消息</div>
                <p className="mt-1 text-[11px] text-ink-subtle">在下方老板控制台追加补充要求，即可开启新一轮圆桌讨论。</p>
              </div>
            ) : null}
          </section>

          <aside className="min-w-0 space-y-4">
            <ConsensusPanel task={activeTask} employees={employees} />
            <TerminalLog logs={activeTask.logs} />
          </aside>
        </div>
      </div>

      <BossBar task={activeTask} />
    </div>
  )
}
