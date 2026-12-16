import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Flag,
  Layers,
  Lock,
  ShieldCheck,
  Target,
  XCircle,
} from 'lucide-react'
import { formatScore } from '../../lib/scoring.js'
import { useApp } from '../../state/AppContext.jsx'
import Pill from '../ui/Pill.jsx'

const TABS = [
  { id: 'overview', label: '方案概览与优劣势' },
  { id: 'roadmap', label: '分阶段执行计划 (Roadmap)' },
  { id: 'tech', label: '技术架构与选型' },
  { id: 'budget', label: '资源预算与成功标准' },
]

function SectionTitle({ icon: Icon, children }) {
  return (
    <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
      <Icon size={12} />
      {children}
    </h4>
  )
}

function Overview({ proposal }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="rounded-lg border border-blue-100 bg-brand-soft/50 p-3">
          <SectionTitle icon={Layers}>核心思路</SectionTitle>
          <p className="mt-1.5 text-[13px] leading-6 text-ink">{proposal.coreIdea}</p>
        </div>
        <div>
          <SectionTitle icon={CheckCircle2}>优势分析</SectionTitle>
          <ul className="mt-2 space-y-1.5">
            {(proposal.advantages || []).map((item, index) => (
              <li key={index} className="flex items-start gap-2 text-xs leading-5 text-ink-muted">
                <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-approved" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-line bg-slate-50/60 p-3">
          <SectionTitle icon={Target}>目标用户</SectionTitle>
          <p className="mt-1.5 text-xs leading-5 text-ink-muted">{proposal.targetUser}</p>
        </div>
      </div>
      <div className="space-y-4">
        <div>
          <SectionTitle icon={XCircle}>劣势分析</SectionTitle>
          <ul className="mt-2 space-y-1.5">
            {(proposal.disadvantages || []).map((item, index) => (
              <li key={index} className="flex items-start gap-2 text-xs leading-5 text-ink-muted">
                <XCircle size={13} className="mt-0.5 shrink-0 text-challenge" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <SectionTitle icon={AlertTriangle}>关键假设</SectionTitle>
          <ul className="mt-2 space-y-1.5">
            {(proposal.assumptions || []).map((item, index) => (
              <li key={index} className="flex items-start gap-2 text-xs leading-5 text-ink-muted">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-revised" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-amber-200 bg-revised-soft/60 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-revised">关键短板</div>
          <p className="mt-1 text-xs leading-5 text-ink">{proposal.keyWeakness}</p>
        </div>
      </div>
    </div>
  )
}

function Roadmap({ proposal }) {
  const phases = proposal.roadmap || []
  return (
    <div className="space-y-3">
      {phases.map((phase, index) => (
        <div key={index} className="flex gap-3 rounded-xl border border-line bg-slate-50/40 p-3.5">
          <div className="flex flex-col items-center gap-1.5">
            <span className="flex h-8 min-w-[56px] items-center justify-center rounded-lg border border-blue-200 bg-brand-soft px-2 font-mono text-[10.5px] font-semibold text-brand">
              {phase.phase}
            </span>
            {index < phases.length - 1 ? <span className="w-px flex-1 bg-line" aria-hidden="true" /> : null}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[13px] font-semibold text-ink">{phase.title}</h4>
              <Pill tone="neutral" className="font-mono">{phase.duration}</Pill>
            </div>
            <div className="mt-1 text-[11px] text-ink-subtle">责任角色：{phase.ownerRole}</div>
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <SectionTitle icon={CheckCircle2}>交付物</SectionTitle>
                <ul className="mt-1.5 space-y-1">
                  {(phase.deliverables || []).map((item, itemIndex) => (
                    <li key={itemIndex} className="flex items-start gap-1.5 text-xs leading-5 text-ink-muted">
                      <Check size={12} className="mt-1 shrink-0 text-approved" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <SectionTitle icon={Flag}>里程碑与验收</SectionTitle>
                <ul className="mt-1.5 space-y-1">
                  {(phase.milestones || []).map((item, itemIndex) => (
                    <li key={itemIndex} className="flex items-start gap-1.5 text-xs leading-5 text-ink-muted">
                      <Flag size={11} className="mt-1 shrink-0 text-brand" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="mt-2.5 rounded-lg border border-line bg-white px-2.5 py-2 text-[11px] leading-5 text-ink-muted">
              <span className="font-medium text-ink">验收标准：</span>
              {phase.acceptance}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

function Tech({ proposal }) {
  const tech = proposal.technical || {}
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="rounded-lg border border-line bg-slate-50/60 p-3">
          <SectionTitle icon={Layers}>技术架构</SectionTitle>
          <p className="mt-1.5 text-xs leading-5 text-ink-muted">{tech.architecture || '—'}</p>
        </div>
        <div>
          <SectionTitle icon={Check}>技术栈与选型</SectionTitle>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(tech.stack || []).map((item, index) => (
              <span key={index} className="rounded-lg border border-line bg-white px-2 py-1 font-mono text-[10.5px] text-ink-muted">
                {item}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="space-y-4">
        <div>
          <SectionTitle icon={Flag}>数据 / 业务流转</SectionTitle>
          <ol className="mt-2 space-y-1.5">
            {(tech.dataFlow || []).map((item, index) => (
              <li key={index} className="flex items-start gap-2 text-xs leading-5 text-ink-muted">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-brand-soft font-mono text-[9px] font-semibold text-brand">
                  {index + 1}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="rounded-lg border border-rose-200 bg-challenge-soft/60 p-3">
          <SectionTitle icon={AlertTriangle}>技术风险与缓解</SectionTitle>
          <ul className="mt-2 space-y-1.5">
            {(tech.risks || []).map((item, index) => (
              <li key={index} className="flex items-start gap-2 text-xs leading-5 text-ink-muted">
                <AlertTriangle size={12} className="mt-0.5 shrink-0 text-challenge" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

function Budget({ proposal }) {
  const budget = proposal.budget || {}
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        {[
          ['一次性投入', budget.oneTime],
          ['月度持续成本', budget.monthly],
          ['定价与权益', budget.pricing],
          ['单位经济模型', budget.unitEconomics],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-line bg-slate-50/60 px-3 py-2.5">
            <SectionTitle icon={Target}>{label}</SectionTitle>
            <p className="mt-1.5 text-xs leading-5 text-ink-muted">{value || '—'}</p>
          </div>
        ))}
      </div>
      <div className="space-y-4">
        <div>
          <SectionTitle icon={CheckCircle2}>关键成功指标</SectionTitle>
          <ul className="mt-2 space-y-1.5">
            {(budget.successMetrics || []).map((item, index) => (
              <li key={index} className="flex items-start gap-2 text-xs leading-5 text-ink-muted">
                <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-approved" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-blue-100 bg-brand-soft/50 p-3 text-[11px] leading-5 text-ink-muted">
          <span className="font-semibold text-brand">预算口径说明：</span>
          以上金额与指标为假设区间；方案通过审批前不会产生任何实际支出或对外承诺。
        </div>
      </div>
    </div>
  )
}

export default function ProposalDetails({ proposal, task, rank, overall, revealed, approved }) {
  const { proposalTab, setProposalTab } = useApp()
  const tab = TABS.some((item) => item.id === proposalTab) ? proposalTab : 'overview'

  return (
    <section className="rounded-xl border border-line bg-white p-4 shadow-card" aria-label="方案详情与执行计划">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">方案详情与执行计划</h2>
            {revealed && rank ? (
              <Pill tone={rank === 1 ? 'brand' : 'neutral'} className="font-mono">RANK {String(rank).padStart(2, '0')}</Pill>
            ) : (
              <Pill tone="neutral">
                <Lock size={11} />
                投票揭晓后显示排名
              </Pill>
            )}
            {approved ? <Pill tone="approved">老板已批准并锁定</Pill> : null}
          </div>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            {proposal.title} · {proposal.tagline}
          </p>
        </div>
        {revealed ? (
          <div className="flex items-baseline gap-1">
            <span className="font-mono text-[24px] font-semibold leading-none tabular-nums text-brand">{formatScore(overall)}</span>
            <span className="text-[10px] text-ink-subtle">/ 10</span>
          </div>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-1 border-b border-line" role="tablist" aria-label="方案详情页签">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setProposalTab(item.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 ${
              tab === item.id ? 'border-brand font-semibold text-brand' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {tab === 'overview' ? <Overview proposal={proposal} /> : null}
        {tab === 'roadmap' ? <Roadmap proposal={proposal} /> : null}
        {tab === 'tech' ? <Tech proposal={proposal} /> : null}
        {tab === 'budget' ? <Budget proposal={proposal} /> : null}
      </div>

      <div
        className={`mt-4 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[11px] leading-5 ${
          approved
            ? 'border-emerald-200 bg-approved-soft text-approved'
            : 'border-amber-200 bg-revised-soft/70 text-amber-800'
        }`}
      >
        {approved ? <ShieldCheck size={14} className="mt-0.5 shrink-0" /> : <Lock size={14} className="mt-0.5 shrink-0" />}
        <span>
          {approved
            ? '老板已批准并锁定执行计划；后续由执行团队按阶段推进（AI 团队不执行真实动作）。'
            : '执行已锁定：老板批准前不会启动任何资源投入、外部调用或执行动作；AI 团队只负责分析与规划。'}
        </span>
      </div>
    </section>
  )
}
