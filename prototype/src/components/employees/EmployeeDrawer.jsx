import { useEffect, useState } from 'react'
import { Check, FileText, Sparkles, X } from 'lucide-react'
import {
  DEFAULT_SPEAKING_RULE,
  MODEL_OPTIONS,
  ROLE_CATEGORIES,
  SKILLS,
} from '../../data/constants.js'
import { cn } from '../../lib/cn.js'
import { useApp } from '../../state/AppContext.jsx'
import Button from '../ui/Button.jsx'
import Switch from '../ui/Switch.jsx'

const inputClass =
  'h-9 w-full rounded-lg border border-line bg-white px-3 text-[13px] text-ink outline-none transition placeholder:text-ink-subtle/70 focus:border-brand focus:ring-2 focus:ring-brand/15'

const textareaClass =
  'w-full rounded-lg border border-line bg-white px-3 py-2 text-[13px] leading-6 text-ink outline-none transition placeholder:text-ink-subtle/70 focus:border-brand focus:ring-2 focus:ring-brand/15'

function Field({ label, htmlFor, hint, children }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="text-xs font-medium text-ink-muted">{label}</label>
      {hint ? <span className="ml-2 text-[10.5px] text-ink-subtle">{hint}</span> : null}
      <div className="mt-1.5">{children}</div>
    </div>
  )
}

function defaultAgents(name) {
  return `# ${name || '新员工'} 的个人行为规范

## 个人特征
- 决策偏好：
- 风险偏好：
- 分析习惯：
- 表达方式：
- 特别关注：`
}

export default function EmployeeDrawer({ employee, onClose, onSave }) {
  const isNew = !employee?.id
  const {
    listEmployeeExperiences, reviewEmployeeExperience, updateEmployeeExperience, expireEmployeeExperience,
    openTask, companyRules,
  } = useApp()
  const [roleTemplateText, setRoleTemplateText] = useState(
    () => employee?.roleTemplate || employee?.roleTemplateEffective || '',
  )
  const [roleTemplateCustom, setRoleTemplateCustom] = useState(() => Boolean(employee?.roleTemplate))
  const [form, setForm] = useState(() => ({
    id: employee?.id || '',
    name: employee?.name || '',
    role: employee?.role || '',
    roleCategory: employee?.roleCategory || ROLE_CATEGORIES[0],
    model: employee?.model || MODEL_OPTIONS[0],
    skills: [...(employee?.skills || [])],
    enabled: employee?.enabled ?? true,
    persona: employee?.persona || '',
    expertise: employee?.expertise || '',
    thinkingStyle: employee?.thinkingStyle || '',
    decisionBias: employee?.decisionBias || '',
    speakingRule: employee?.speakingRule || DEFAULT_SPEAKING_RULE,
    agentsMd: employee?.agentsMd || defaultAgents(employee?.name || ''),
    history: employee?.history || [],
  }))
  const [error, setError] = useState('')
  const [experiences, setExperiences] = useState([])
  const [experienceLoading, setExperienceLoading] = useState(Boolean(employee?.id))
  const [experienceError, setExperienceError] = useState('')
  const [reviewingId, setReviewingId] = useState('')
  const [experienceFilter, setExperienceFilter] = useState('all')
  const [editingExperienceId, setEditingExperienceId] = useState('')
  const [experienceDraft, setExperienceDraft] = useState({
    assumptions: '', evidence: '', actualResults: '', deviation: '', scope: '',
  })

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (!employee?.id) return undefined
    let cancelled = false
    setExperienceLoading(true)
    setExperienceError('')
    listEmployeeExperiences(employee.id)
      .then((items) => {
        if (!cancelled) setExperiences(items)
      })
      .catch(() => {
        if (!cancelled) setExperienceError('经验记录加载失败')
      })
      .finally(() => {
        if (!cancelled) setExperienceLoading(false)
      })
    return () => { cancelled = true }
  }, [employee?.id, listEmployeeExperiences])

  const set = (key, value) => {
    setError('')
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const modelOptions = Array.from(new Set([...MODEL_OPTIONS, form.model].filter(Boolean)))

  const toggleSkill = (skillId) => {
    setForm((prev) => ({
      ...prev,
      skills: prev.skills.includes(skillId)
        ? prev.skills.filter((id) => id !== skillId)
        : [...prev.skills, skillId],
    }))
  }

  const reviewExperience = async (experienceId, confirmed) => {
    setReviewingId(experienceId)
    try {
      const updated = await reviewEmployeeExperience(experienceId, confirmed)
      if (updated) {
        setExperiences((prev) => prev.map((item) => (item.id === experienceId ? updated : item)))
      }
    } finally {
      setReviewingId('')
    }
  }

  const startExperienceEdit = (item) => {
    setEditingExperienceId(item.id)
    setExperienceDraft({
      assumptions: item.assumptions || '',
      evidence: item.evidence || '',
      actualResults: item.actualResults || '',
      deviation: item.deviation || '',
      scope: item.scope || '',
    })
  }

  const saveExperienceEdit = async (experienceId, confirmAfter) => {
    setReviewingId(experienceId)
    try {
      let updated = await updateEmployeeExperience(experienceId, experienceDraft)
      if (!updated) return
      if (confirmAfter) updated = await reviewEmployeeExperience(experienceId, true) || updated
      setExperiences((prev) => prev.map((item) => (item.id === experienceId ? updated : item)))
      setEditingExperienceId('')
    } finally {
      setReviewingId('')
    }
  }

  const openSourceTask = (taskId) => {
    if (!taskId) return
    onClose()
    openTask(taskId, 'roundtable')
  }

  const expireExperience = async (experienceId) => {
    setReviewingId(experienceId)
    try {
      const updated = await expireEmployeeExperience(experienceId)
      if (updated) {
        setExperiences((prev) => prev.map((item) => (item.id === experienceId ? updated : item)))
      }
    } finally {
      setReviewingId('')
    }
  }

  const submit = (event) => {
    event.preventDefault()
    if (!form.name.trim()) {
      setError('请填写员工姓名')
      return
    }
    if (!form.role.trim()) {
      setError('请填写岗位名称')
      return
    }
    onSave({
      ...form,
      name: form.name.trim(),
      role: form.role.trim(),
      id: form.id || undefined,
      roleTemplate: roleTemplateCustom ? roleTemplateText : '',
    })
  }

  return (
    <div
      className="aec-employee-drawer-overlay fixed inset-0 z-40 flex justify-end bg-slate-900/35 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      role="presentation"
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-label={isNew ? '招聘新 AI 员工' : `编辑 ${form.name} 的档案`}
        className="toast-in flex h-full w-full max-w-[620px] flex-col border-l border-line bg-surface shadow-soft"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">{isNew ? '招聘新 AI 员工' : `编辑 AI 员工 · ${employee?.name}`}</h2>
            <p className="mt-1 text-[11px] leading-5 text-ink-subtle">
              配置角色档案与 Skills；行为规范按「公司通用规范 + 岗位模板 + 个人规范 + 已确认经验」在 Host 运行时组合。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭抽屉"
            className="rounded-lg p-1 text-ink-subtle transition-colors hover:bg-slate-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error ? (
            <div className="rounded-lg border border-rose-200 bg-challenge-soft px-3 py-2 text-[11.5px] text-challenge" role="alert">
              {error}
            </div>
          ) : null}

          <div className="rounded-xl border border-line bg-slate-50/50 p-3.5">
            <div className="mb-3 text-xs font-semibold text-ink">基本信息</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="姓名 *" htmlFor="employee-name">
                <input
                  id="employee-name"
                  value={form.name}
                  onChange={(event) => set('name', event.target.value)}
                  placeholder="例如 Emma"
                  className={inputClass}
                  autoFocus
                />
              </Field>
              <Field label="岗位名称 *" htmlFor="employee-role">
                <input
                  id="employee-role"
                  value={form.role}
                  onChange={(event) => set('role', event.target.value)}
                  placeholder="例如 技术总监"
                  className={inputClass}
                />
              </Field>
              <Field label="岗位类别" htmlFor="employee-category">
                <select
                  id="employee-category"
                  value={form.roleCategory}
                  onChange={(event) => set('roleCategory', event.target.value)}
                  className={inputClass}
                >
                  {ROLE_CATEGORIES.map((category) => (
                    <option key={category} value={category}>{category}</option>
                  ))}
                </select>
              </Field>
              <Field label="独立模型" htmlFor="employee-model">
                <select
                  id="employee-model"
                  value={form.model}
                  onChange={(event) => set('model', event.target.value)}
                  className={cn(inputClass, 'font-mono text-xs')}
                >
                  {modelOptions.map((model) => (
                    <option key={model} value={model}>{model}</option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-line bg-white px-3 py-2">
              <div>
                <div className="text-xs font-medium text-ink">启用该员工</div>
                <div className="text-[10.5px] text-ink-subtle">停用后不能参与新任务，历史会议记录保留</div>
              </div>
              <Switch checked={form.enabled} onChange={(value) => set('enabled', value)} label="启用该员工" />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-line bg-slate-50/50 p-3.5">
            <div className="text-xs font-semibold text-ink">核心属性</div>
            <Field label="人设性格" htmlFor="employee-persona">
              <textarea
                id="employee-persona"
                rows={2}
                value={form.persona}
                onChange={(event) => set('persona', event.target.value)}
                placeholder="性格、立场与表达方式…"
                className={textareaClass}
              />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="专业领域" htmlFor="employee-expertise">
                <textarea
                  id="employee-expertise"
                  rows={2}
                  value={form.expertise}
                  onChange={(event) => set('expertise', event.target.value)}
                  placeholder="负责的知识领域…"
                  className={textareaClass}
                />
              </Field>
              <Field label="思考风格" htmlFor="employee-thinking">
                <textarea
                  id="employee-thinking"
                  rows={2}
                  value={form.thinkingStyle}
                  onChange={(event) => set('thinkingStyle', event.target.value)}
                  placeholder="独立分析的方法…"
                  className={textareaClass}
                />
              </Field>
            </div>
            <Field label="决策倾向" htmlFor="employee-bias">
              <textarea
                id="employee-bias"
                rows={2}
                value={form.decisionBias}
                onChange={(event) => set('decisionBias', event.target.value)}
                placeholder="更看重哪些因素…"
                className={textareaClass}
              />
            </Field>
            <Field label="发言规则（禁止盲从）" htmlFor="employee-speaking">
              <textarea
                id="employee-speaking"
                rows={2}
                value={form.speakingRule}
                onChange={(event) => set('speakingRule', event.target.value)}
                className={textareaClass}
              />
            </Field>
          </div>

          <div className="rounded-xl border border-line bg-slate-50/50 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-ink">Skills 挂载</div>
              <span className="font-mono text-[10px] text-ink-subtle">已选 {form.skills.length}</span>
            </div>
            <p className="mt-1 text-[10.5px] leading-4 text-ink-subtle">选中的专业技能会在该员工参与任务时加载到系统提示中。</p>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SKILLS.map((skill) => {
                const checked = form.skills.includes(skill.id)
                return (
                  <button
                    key={skill.id}
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => toggleSkill(skill.id)}
                    className={cn(
                      'flex items-start gap-2 rounded-lg border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
                      checked
                        ? 'border-brand/40 bg-brand-soft/70 text-ink'
                        : 'border-line bg-white text-ink-muted hover:border-line-strong hover:bg-slate-50',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border',
                        checked ? 'border-brand bg-brand text-white' : 'border-line-strong bg-white',
                      )}
                    >
                      {checked ? <Check size={9} strokeWidth={3} /> : null}
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 text-[11.5px] font-semibold">
                        <Sparkles size={10} className="text-brand" />
                        {skill.label}
                      </span>
                      <span className="mt-0.5 block text-[10px] leading-4 text-ink-subtle">{skill.description}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="rounded-xl border border-line bg-slate-50/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <FileText size={12} className="text-brand" />
                公司通用行为规范
              </label>
              <span className="font-mono text-[10px] text-ink-subtle">系统继承</span>
            </div>
            <p className="mt-1 text-[10.5px] leading-4 text-ink-subtle">
              由 Host 统一维护，所有员工共享；修改公司规范后只影响之后创建的任务。
            </p>
            <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border border-line bg-white p-3 font-sans text-[11px] leading-5 text-ink-muted">
              {companyRules?.content || '公司通用规范由 Host 统一维护，连接真实环境后显示。'}
            </pre>
          </div>

          <div className="rounded-xl border border-line bg-slate-50/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="employee-role-template" className="text-xs font-semibold text-ink">岗位专属行为规范</label>
              <span className="font-mono text-[10px] text-ink-subtle">
                {employee?.roleTemplateTitle || '岗位模板'} · {employee?.roleTemplateSource === 'employee-override' ? '自定义覆盖' : '内置模板'}
              </span>
            </div>
            <p className="mt-1 text-[10.5px] leading-4 text-ink-subtle">
              根据岗位自动生成，允许老板覆盖；留空或恢复默认后由 Host 运行时按岗位模板生成，不复制到员工档案。
            </p>
            <textarea
              id="employee-role-template"
              rows={7}
              value={roleTemplateText}
              onChange={(event) => {
                setRoleTemplateText(event.target.value)
                setRoleTemplateCustom(true)
              }}
              placeholder="保存后按岗位自动生成；如需覆盖可在此填写岗位行为规范。"
              className="mt-2 w-full resize-y rounded-lg border border-line bg-white p-3 font-mono text-[11px] leading-5 text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
            />
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[9.5px] text-ink-subtle">
                {roleTemplateCustom ? '当前保存为员工级岗位覆盖' : '当前使用岗位模板（不复制到员工档案）'}
              </span>
              {roleTemplateCustom ? (
                <button
                  type="button"
                  onClick={() => {
                    setRoleTemplateText(employee?.roleTemplateEffective || '')
                    setRoleTemplateCustom(false)
                  }}
                  className="rounded-md border border-line bg-white px-2 py-1 text-[10px] font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
                >
                  恢复默认模板
                </button>
              ) : null}
            </div>
          </div>

          <div className="rounded-xl border border-line bg-slate-50/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="employee-agents" className="text-xs font-semibold text-ink">员工个人行为规范</label>
              <span className="font-mono text-[10px] text-ink-subtle">独立配置</span>
            </div>
            <p className="mt-1 text-[10.5px] leading-4 text-ink-subtle">
              只配置个人决策偏好、风险偏好、分析习惯、表达方式与特别关注；公司与岗位规范由 Host 运行时组合。
            </p>
            <textarea
              id="employee-agents"
              rows={7}
              value={form.agentsMd}
              onChange={(event) => set('agentsMd', event.target.value)}
              spellCheck={false}
              className="mt-2 w-full resize-y rounded-lg border border-line bg-white p-3 font-mono text-[11px] leading-5 text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
            />
          </div>

          {!isNew ? (
            <div className="rounded-xl border border-line bg-slate-50/50 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-ink">员工经验</div>
                <span className="font-mono text-[10px] text-ink-subtle">
                  已确认 {experiences.filter((item) => item.reviewStatus === 'confirmed' && !item.expiredAt).length} ·
                  待确认 {experiences.filter((item) => item.reviewStatus !== 'confirmed' || item.expiredAt).length} ·
                  已过期 {experiences.filter((item) => item.expiredAt).length}
                </span>
              </div>
              <p className="mt-1 text-[10.5px] leading-4 text-ink-subtle">
                仅经老板复盘确认的经验会进入该员工后续任务的系统提示；未确认结论不会作为可复用经验注入。
              </p>
              {experiences.length ? (
                <div className="mt-1 text-[10px] text-ink-subtle">
                  最近更新：{experiences.reduce((latest, item) => {
                    const value = item.updatedAt || item.createdAt || ''
                    return value > latest ? value : latest
                  }, '') || '—'} · 覆盖任务 {new Set(experiences.map((item) => item.taskId).filter(Boolean)).size} 个
                </div>
              ) : null}
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="经验筛选">
                {[
                  { id: 'all', label: '全部' },
                  { id: 'confirmed', label: '已确认' },
                  { id: 'pending', label: '待确认' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={experienceFilter === item.id}
                    onClick={() => setExperienceFilter(item.id)}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[10px] font-medium transition-colors',
                      experienceFilter === item.id
                        ? 'border-brand/30 bg-brand-soft text-brand'
                        : 'border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink',
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {experienceError ? (
                <div className="mt-2 rounded-lg border border-rose-200 bg-challenge-soft px-3 py-2 text-[11px] text-challenge" role="alert">
                  {experienceError}
                </div>
              ) : null}
              {experienceLoading ? (
                <div className="mt-3 text-[11px] text-ink-subtle">正在加载经验记录…</div>
              ) : null}
              {!experienceLoading && !experiences.length ? (
                <div className="mt-3 rounded-lg border border-dashed border-line bg-white px-3 py-5 text-center text-[11px] text-ink-subtle">
                  该员工暂时没有沉淀经验。经验通常来自任务完成后的复盘与老板确认。
                </div>
              ) : null}
              {!experienceLoading && experiences.length ? (
                <div className="mt-3 space-y-2.5">
                  {experiences
                    .filter((item) => (
                      experienceFilter === 'all'
                        ? true
                        : experienceFilter === 'confirmed'
                          ? item.reviewStatus === 'confirmed' && !item.expiredAt
                          : item.reviewStatus !== 'confirmed' || Boolean(item.expiredAt)
                    ))
                    .map((item) => {
                    const status = item.expiredAt ? 'expired' : (item.reviewStatus || 'pending')
                    const statusMeta = status === 'confirmed'
                      ? { label: '已确认', className: 'border-emerald-200 bg-approved-soft text-approved' }
                      : status === 'expired'
                        ? { label: '已过期', className: 'border-slate-200 bg-slate-100 text-slate-500' }
                      : status === 'unconfirmed'
                        ? { label: '未确认', className: 'border-slate-200 bg-slate-100 text-slate-600' }
                        : { label: '待复盘', className: 'border-amber-200 bg-amber-50 text-amber-700' }
                    const editing = editingExperienceId === item.id
                    return (
                      <article key={item.id} className="rounded-lg border border-line bg-white p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-[11.5px] font-medium text-ink">{item.taskTitle || item.taskId || '历史任务'}</div>
                            <div className="mt-0.5 font-mono text-[9.5px] text-ink-subtle">
                              {item.taskId} · v{item.version || 1}
                              {item.scope ? ` · scope: ${item.scope}` : ''}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className={cn('inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-medium', statusMeta.className)}>
                              {statusMeta.label}
                            </span>
                            {item.taskId ? (
                              <button
                                type="button"
                                onClick={() => openSourceTask(item.taskId)}
                                className="rounded-md border border-line px-1.5 py-0.5 text-[9.5px] text-ink-subtle hover:border-line-strong hover:text-ink"
                              >
                                查看来源任务
                              </button>
                            ) : null}
                          </div>
                        </div>
                        {editing ? (
                          <div className="mt-2 space-y-2">
                            {[
                              ['assumptions', '当时假设'],
                              ['evidence', '证据'],
                              ['actualResults', '实际结果'],
                              ['deviation', '偏差'],
                              ['scope', '适用范围'],
                            ].map(([key, label]) => (
                              <label key={key} className="block text-[10px] font-medium text-ink-subtle">
                                {label}
                                <textarea
                                  rows={2}
                                  value={experienceDraft[key]}
                                  onChange={(event) => setExperienceDraft((prev) => ({ ...prev, [key]: event.target.value }))}
                                  className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] leading-5 text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                                />
                              </label>
                            ))}
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                disabled={reviewingId === item.id}
                                onClick={() => saveExperienceEdit(item.id, true)}
                              >
                                {reviewingId === item.id ? '处理中…' : '保存并确认'}
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={reviewingId === item.id}
                                onClick={() => saveExperienceEdit(item.id, false)}
                              >
                                仅保存
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingExperienceId('')}
                              >
                                取消
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <dl className="mt-2 grid grid-cols-1 gap-2 text-[11px] leading-5 sm:grid-cols-2">
                              <div><dt className="text-[10px] font-medium text-ink-subtle">适用范围</dt><dd className="text-ink-muted">{item.scope || '—'}</dd></div>
                              <div><dt className="text-[10px] font-medium text-ink-subtle">当时假设</dt><dd className="text-ink-muted">{item.assumptions || '—'}</dd></div>
                              <div><dt className="text-[10px] font-medium text-ink-subtle">证据</dt><dd className="text-ink-muted">{item.evidence || '—'}</dd></div>
                              <div><dt className="text-[10px] font-medium text-ink-subtle">实际结果</dt><dd className="text-ink-muted">{item.actualResults || '—'}</dd></div>
                              <div><dt className="text-[10px] font-medium text-ink-subtle">偏差</dt><dd className="text-ink-muted">{item.deviation || '—'}</dd></div>
                            </dl>
                            {status === 'confirmed' ? (
                              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  disabled={reviewingId === item.id}
                                  onClick={() => reviewExperience(item.id, false)}
                                >
                                  撤销确认
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={reviewingId === item.id}
                                  onClick={() => expireExperience(item.id)}
                                >
                                  标记过期
                                </Button>
                              </div>
                            ) : (
                              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  disabled={reviewingId === item.id}
                                  onClick={() => reviewExperience(item.id, true)}
                                >
                                  {reviewingId === item.id ? '处理中…' : '确认经验'}
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  disabled={reviewingId === item.id}
                                  onClick={() => startExperienceEdit(item)}
                                >
                                  修改后确认
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={reviewingId === item.id}
                                  onClick={() => reviewExperience(item.id, false)}
                                >
                                  拒绝经验
                                </Button>
                              </div>
                            )}
                          </>
                        )}
                      </article>
                    )
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line bg-slate-50/60 px-5 py-3">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>取消</Button>
          <Button type="submit" variant="primary" size="sm">{isNew ? '保存并加入团队' : '保存员工档案'}</Button>
        </div>
      </form>
    </div>
  )
}
