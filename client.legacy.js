window.__ModuleLoader__.load({
  id: '@local/ai-employee-council',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const PANEL_ID = 'ai-employee-council'
    const API = '/ai-employee-council/v1'
    const STYLE_ID = 'ai-employee-council-style'

    const STATUS_LABELS = {
      CREATED: '已创建', TEAM_BUILDING: '组建团队', ANALYZING: '独立分析中', DISCUSSING: '圆桌讨论中',
      PROPOSING: '形成方案中', VOTING: '独立投票中', PLANNING: '生成执行计划中',
      PENDING_APPROVAL: '等待老板审批', APPROVED: '老板已批准', FAILED: '失败', PAUSED: '已暂停', CANCELLED: '已取消',
    }
    const ACTIVE_STATUSES = ['CREATED', 'TEAM_BUILDING', 'ANALYZING', 'DISCUSSING', 'PROPOSING', 'VOTING', 'PLANNING']
    const REPLY_LABELS = { challenge: '质疑', support: '支持', question: '追问', supplement: '补充', analysis: '独立分析', statement: '公开观点', 'boss-note': '老板补充', 'system-note': '系统记录' }
    const REASON_LABELS = {
      'max-rounds': '达到最大讨论轮次', sufficient: '讨论已充分（无待回应问题且无人要求继续）',
      'pending-questions': '仍有待回应的质疑', 'employees-requested-more': '员工要求继续讨论',
      'boss-requirement': '老板补充要求',
    }
    const EVENT_LABELS = {
      status: '状态', round: '轮次', vote: '投票', approval: '审批', note: '老板', error: '失败', fallback: '降级',
    }

    const clip = (text, limit = 180) => {
      const value = String(text == null ? '' : text).replace(/\s+/g, ' ').trim()
      return value.length > limit ? `${value.slice(0, limit - 1)}…` : value
    }
    const formatScore = (value) => {
      const number = Number(value)
      return Number.isFinite(number) ? number.toFixed(2) : '—'
    }
    const fmtTime = (iso) => {
      if (!iso) return ''
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return String(iso)
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    }
    const fmtDateTime = (iso) => {
      if (!iso) return ''
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return String(iso)
      const pad = (n) => String(n).padStart(2, '0')
      return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }
    const statusTone = (status) => {
      if (status === 'APPROVED') return 'success'
      if (status === 'FAILED') return 'danger'
      if (status === 'PAUSED' || status === 'PENDING_APPROVAL') return 'warn'
      if (status === 'CANCELLED') return 'idle'
      return 'accent'
    }
    const stageLabel = (status) => STATUS_LABELS[status] || status || '—'
    const isActiveStatus = (status) => ACTIVE_STATUSES.includes(status)
    const employeeName = (task, id) => {
      const emp = (task.team || []).find((item) => item.id === id)
      return emp ? `${emp.name}·${emp.role}` : id
    }

    async function apiGet(path) {
      const response = await fetch(API + path, { headers: { accept: 'application/json' } })
      let data = null
      try { data = await response.json() } catch { data = null }
      if (!response.ok || !data || data.ok === false) throw new Error(data?.error || `请求失败（HTTP ${response.status}）`)
      return data
    }
    async function apiPost(path, body) {
      const response = await fetch(API + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body || {}),
      })
      let data = null
      try { data = await response.json() } catch { data = null }
      if (!response.ok || !data || data.ok === false) throw new Error(data?.error || `请求失败（HTTP ${response.status}）`)
      return data
    }

    function IconRoundtable({ size = 16 }) {
      const px = Number(size) || 16
      return h('svg', { width: px, height: px, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('circle', { cx: 8, cy: 8, r: 5.2 }),
        h('circle', { cx: 8, cy: 8, r: 1.6, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 8, cy: 1.8, r: 1.1, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 13.7, cy: 4.9, r: 1.1, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 13.7, cy: 11.1, r: 1.1, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 8, cy: 14.2, r: 1.1, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 2.3, cy: 11.1, r: 1.1, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 2.3, cy: 4.9, r: 1.1, fill: 'currentColor', stroke: 'none' }))
    }
    function IconX({ size = 14 }) {
      const px = Number(size) || 14
      return h('svg', { width: px, height: px, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', 'aria-hidden': true }, h('path', { d: 'M4 4l8 8M12 4l-8 8' }))
    }
    function IconSpinner() {
      return h('span', { className: 'aec-spinner', 'aria-hidden': true })
    }

    const STYLES = `
.aec-root {
  --aec-bg: var(--dsw-alias-bg-base, #f6f7f9);
  --aec-panel: var(--dsw-alias-bg-layer-1, #ffffff);
  --aec-panel2: var(--dsw-alias-bg-layer-2, #f1f3f7);
  --aec-overlay: var(--dsw-alias-bg-overlay, #ffffff);
  --aec-border: var(--dsw-alias-border-l1, rgba(127,127,127,.22));
  --aec-border2: var(--dsw-alias-border-l2, rgba(127,127,127,.42));
  --aec-text: var(--dsw-alias-label-primary, #111827);
  --aec-text2: var(--dsw-alias-label-secondary, #4b5563);
  --aec-accent: var(--dsw-alias-brand-primary, #2563eb);
  --aec-error: var(--dsw-alias-state-error-primary, #dc2626);
  --aec-success: var(--dsw-alias-state-success-primary, #15803d);
  --aec-warn: var(--dsw-alias-state-warn-primary, #b45309);
  --aec-idle: var(--dsw-alias-state-idle-primary, #6b7280);
  box-sizing: border-box; height: 100%; overflow: auto; padding: 20px 24px 32px;
  background: var(--aec-bg); color: var(--aec-text); font-size: 13px; line-height: 1.55;
  letter-spacing: .005em;
}
.aec-root *, .aec-root *::before, .aec-root *::after { box-sizing: border-box; }
.aec-root button:focus-visible, .aec-root input:focus-visible, .aec-root select:focus-visible, .aec-root textarea:focus-visible, .aec-root summary:focus-visible {
  outline: 2px solid var(--aec-accent); outline-offset: 2px;
}
.aec-topbar { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding-bottom: 12px; margin-bottom: 16px; border-bottom: 1px solid var(--aec-border); }
.aec-brand { display: flex; align-items: center; gap: 8px; font-weight: 650; color: var(--aec-text); font-size: 14px; }
.aec-brand-mark { width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center; color: var(--aec-accent); background: color-mix(in srgb, var(--aec-accent) 12%, transparent); border: 1px solid color-mix(in srgb, var(--aec-accent) 26%, transparent); }
.aec-nav { display: flex; gap: 4px; margin-left: 6px; }
.aec-nav-btn { height: 30px; padding: 0 13px; border-radius: 999px; border: 1px solid transparent; background: transparent; color: var(--aec-text2); font-size: 12.5px; cursor: pointer; }
.aec-nav-btn:hover { background: var(--aec-panel2); color: var(--aec-text); }
.aec-nav-btn[data-active="1"] { color: var(--aec-accent); background: color-mix(in srgb, var(--aec-accent) 11%, transparent); border-color: color-mix(in srgb, var(--aec-accent) 30%, transparent); font-weight: 600; }
.aec-topbar-right { margin-left: auto; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; font-size: 11.5px; color: var(--aec-text2); }
.aec-stack { display: flex; flex-direction: column; gap: 16px; }
.aec-row { display: flex; align-items: center; gap: 8px; }
.aec-wrap { flex-wrap: wrap; }
.aec-hero { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; }
.aec-h1 { font-size: 22px; font-weight: 650; margin: 0; color: var(--aec-text); letter-spacing: -.01em; }
.aec-h2 { font-size: 15px; font-weight: 650; margin: 0; color: var(--aec-text); }
.aec-h3 { font-size: 13.5px; font-weight: 650; margin: 0; color: var(--aec-text); }
.aec-sub { margin: 6px 0 0; font-size: 12.5px; color: var(--aec-text2); line-height: 1.65; }
.aec-muted { color: var(--aec-text2); font-size: 12px; }
.aec-btn { height: 32px; padding: 0 14px; border-radius: 9px; border: 1px solid var(--aec-border2); background: var(--aec-panel); color: var(--aec-text); font-size: 12.5px; font-family: inherit; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 5px; white-space: nowrap; }
.aec-btn:hover { background: var(--aec-panel2); }
.aec-btn:disabled { opacity: .5; cursor: default; }
.aec-btn.primary { background: var(--aec-accent); border-color: var(--aec-accent); color: #ffffff; font-weight: 600; }
.aec-btn.primary:hover { background: color-mix(in srgb, var(--aec-accent) 86%, #000000); }
.aec-btn.danger { color: var(--aec-error); border-color: color-mix(in srgb, var(--aec-error) 40%, transparent); }
.aec-btn.danger:hover { background: color-mix(in srgb, var(--aec-error) 10%, transparent); }
.aec-btn.small { height: 28px; padding: 0 10px; font-size: 12px; }
.aec-btn.ghost { border-color: transparent; background: transparent; padding: 0 8px; color: var(--aec-text2); }
.aec-btn.ghost:hover { background: var(--aec-panel2); color: var(--aec-text); }
.aec-link { background: none; border: 0; padding: 0; color: var(--aec-accent); font-size: 12px; cursor: pointer; font-family: inherit; }
.aec-link:hover { text-decoration: underline; }
.aec-icon-btn { width: 30px; height: 30px; border-radius: 8px; border: 1px solid var(--aec-border); background: var(--aec-panel); color: var(--aec-text2); cursor: pointer; display: grid; place-items: center; }
.aec-icon-btn:hover { background: var(--aec-panel2); color: var(--aec-text); }
.aec-card { background: var(--aec-panel); border: 1px solid var(--aec-border); border-radius: 12px; padding: 16px; }
.aec-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
.aec-stat { background: var(--aec-panel); border: 1px solid var(--aec-border); border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; gap: 2px; }
.aec-stat-num { font-size: 26px; font-weight: 700; line-height: 1.2; color: var(--aec-text); font-variant-numeric: tabular-nums; }
.aec-stat-label { font-size: 12px; color: var(--aec-text2); }
.aec-stat-sub { font-size: 11.5px; color: var(--aec-text2); }
.aec-section-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 2px; }
.aec-task-list { display: flex; flex-direction: column; gap: 10px; }
.aec-task-card { display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; width: 100%; text-align: left; background: var(--aec-panel); border: 1px solid var(--aec-border); border-radius: 12px; padding: 14px 16px; cursor: pointer; color: inherit; font-family: inherit; font-size: inherit; }
.aec-task-card:hover { border-color: var(--aec-border2); }
.aec-task-main { flex: 1 1 340px; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.aec-task-title { font-size: 14px; font-weight: 650; color: var(--aec-text); overflow-wrap: anywhere; }
.aec-task-meta { display: flex; gap: 12px; flex-wrap: wrap; font-size: 12px; color: var(--aec-text2); }
.aec-task-result { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; min-width: 170px; text-align: right; }
.aec-result-box { display: flex; flex-direction: column; gap: 1px; font-size: 12px; align-items: flex-end; }
.aec-task-result .aec-result-box strong { color: var(--aec-text); }
.aec-score { font-size: 18px; color: var(--aec-accent); font-variant-numeric: tabular-nums; }
.aec-active-line { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px; color: var(--aec-accent); }
.aec-spinner { display: inline-block; width: 10px; height: 10px; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--aec-accent) 25%, transparent); border-top-color: var(--aec-accent); animation: aec-spin .9s linear infinite; flex: none; }
.aec-badge { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; font-size: 11px; line-height: 1.6; border: 1px solid var(--aec-border2); background: var(--aec-panel2); color: var(--aec-text2); white-space: nowrap; }
.aec-badge[data-tone="accent"] { color: var(--aec-accent); border-color: color-mix(in srgb, var(--aec-accent) 34%, transparent); background: color-mix(in srgb, var(--aec-accent) 11%, transparent); }
.aec-badge[data-tone="success"] { color: var(--aec-success); border-color: color-mix(in srgb, var(--aec-success) 34%, transparent); background: color-mix(in srgb, var(--aec-success) 11%, transparent); }
.aec-badge[data-tone="warn"] { color: var(--aec-warn); border-color: color-mix(in srgb, var(--aec-warn) 36%, transparent); background: color-mix(in srgb, var(--aec-warn) 11%, transparent); }
.aec-badge[data-tone="danger"] { color: var(--aec-error); border-color: color-mix(in srgb, var(--aec-error) 36%, transparent); background: color-mix(in srgb, var(--aec-error) 10%, transparent); }
.aec-badge[data-tone="idle"] { color: var(--aec-idle); }
.aec-banner { padding: 10px 12px; border-radius: 10px; border: 1px solid var(--aec-border); background: var(--aec-panel2); color: var(--aec-text); font-size: 12.5px; line-height: 1.65; }
.aec-banner.error { color: var(--aec-error); background: color-mix(in srgb, var(--aec-error) 9%, transparent); border-color: color-mix(in srgb, var(--aec-error) 30%, transparent); }
.aec-banner.warn { color: var(--aec-warn); background: color-mix(in srgb, var(--aec-warn) 9%, transparent); border-color: color-mix(in srgb, var(--aec-warn) 30%, transparent); }
.aec-banner.info { color: var(--aec-text2); }
.aec-inline-error { font-size: 12px; color: var(--aec-error); }
.aec-emp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
.aec-emp-card { background: var(--aec-panel); border: 1px solid var(--aec-border); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.aec-emp-card-inner { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.aec-avatar { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 700; flex: none; color: var(--aec-accent); background: color-mix(in srgb, var(--aec-accent) 12%, transparent); border: 1px solid color-mix(in srgb, var(--aec-accent) 26%, transparent); }
.aec-emp-titles { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.aec-emp-titles strong { color: var(--aec-text); font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.aec-emp-titles span { color: var(--aec-text2); font-size: 12px; }
.aec-tags { display: flex; gap: 6px; flex-wrap: wrap; }
.aec-tag { font-size: 11px; padding: 2px 7px; border-radius: 6px; background: var(--aec-panel2); border: 1px solid var(--aec-border); color: var(--aec-text2); }
.aec-tag.alt { color: var(--aec-accent); border-color: color-mix(in srgb, var(--aec-accent) 30%, transparent); background: color-mix(in srgb, var(--aec-accent) 9%, transparent); }
.aec-emp-persona { margin: 0; font-size: 12px; color: var(--aec-text2); line-height: 1.6; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.aec-empty { border: 1px dashed var(--aec-border2); border-radius: 12px; padding: 28px 16px; text-align: center; color: var(--aec-text2); font-size: 12.5px; display: flex; flex-direction: column; gap: 6px; align-items: center; }
.aec-empty strong { color: var(--aec-text); font-size: 13px; }
.aec-empty p { margin: 0; line-height: 1.65; }
.aec-form { display: flex; flex-direction: column; gap: 14px; max-width: 940px; }
.aec-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.aec-label { font-size: 12px; color: var(--aec-text2); font-weight: 600; }
.aec-input, .aec-textarea, .aec-select { width: 100%; border-radius: 9px; border: 1px solid var(--aec-border2); background: var(--aec-panel); color: var(--aec-text); font-size: 13px; padding: 8px 10px; font-family: inherit; outline: none; }
.aec-textarea { resize: vertical; line-height: 1.65; min-height: 62px; }
.aec-input::placeholder, .aec-textarea::placeholder { color: var(--aec-text2); opacity: .78; }
.aec-input:focus, .aec-textarea:focus, .aec-select:focus { border-color: var(--aec-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--aec-accent) 16%, transparent); }
.aec-field-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.aec-field-grid.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.aec-check-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; }
.aec-check-card { display: flex; gap: 8px; align-items: flex-start; padding: 9px 10px; border: 1px solid var(--aec-border); border-radius: 10px; background: var(--aec-panel); cursor: pointer; font-size: 12px; min-width: 0; }
.aec-check-card[data-on="1"] { border-color: color-mix(in srgb, var(--aec-accent) 55%, transparent); background: color-mix(in srgb, var(--aec-accent) 8%, transparent); }
.aec-check-card input { margin-top: 2px; accent-color: var(--aec-accent); flex: none; }
.aec-check-card span { min-width: 0; }
.aec-check-card strong { display: block; color: var(--aec-text); font-size: 12px; }
.aec-check-card small { display: block; color: var(--aec-text2); font-size: 11px; line-height: 1.5; margin-top: 2px; }
.aec-check-row { display: flex; gap: 8px; align-items: center; font-size: 12.5px; color: var(--aec-text); cursor: pointer; }
.aec-check-row input { accent-color: var(--aec-accent); }
.aec-modal-backdrop { position: fixed; inset: 0; z-index: 120; background: rgba(15, 23, 42, .48); display: flex; align-items: flex-start; justify-content: center; padding: 36px 16px; overflow: auto; }
.aec-modal { width: min(780px, 100%); background: var(--aec-overlay); border: 1px solid var(--aec-border2); border-radius: 14px; box-shadow: 0 24px 60px rgba(0, 0, 0, .32); display: flex; flex-direction: column; color: var(--aec-text); }
.aec-modal-head { display: flex; justify-content: space-between; align-items: center; padding: 16px 18px; border-bottom: 1px solid var(--aec-border); }
.aec-modal-body { padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; }
.aec-modal-foot { display: flex; justify-content: flex-end; gap: 8px; padding-top: 6px; }
.aec-task-head { display: flex; flex-direction: column; gap: 8px; }
.aec-task-h1 { font-size: 20px; overflow-wrap: anywhere; }
.aec-meta-row { font-size: 12px; color: var(--aec-text2); gap: 6px 14px; }
.aec-flow { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; padding: 10px 12px; background: var(--aec-panel); border: 1px solid var(--aec-border); border-radius: 12px; }
.aec-flow-step { display: flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--aec-text2); padding: 3px 9px 3px 6px; border-radius: 999px; border: 1px solid transparent; background: var(--aec-panel2); }
.aec-flow-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--aec-idle); flex: none; }
.aec-flow-step[data-state="done"] { color: var(--aec-success); }
.aec-flow-step[data-state="done"] .aec-flow-dot { background: var(--aec-success); }
.aec-flow-step[data-state="current"] { color: var(--aec-accent); border-color: color-mix(in srgb, var(--aec-accent) 34%, transparent); background: color-mix(in srgb, var(--aec-accent) 10%, transparent); font-weight: 600; }
.aec-flow-step[data-state="current"] .aec-flow-dot { background: var(--aec-accent); }
.aec-controls { display: flex; flex-direction: column; gap: 10px; background: var(--aec-panel); border: 1px solid var(--aec-border); border-radius: 12px; padding: 12px 14px; }
.aec-note-form { display: flex; gap: 8px; flex-wrap: wrap; }
.aec-note-form .aec-input { flex: 1 1 300px; width: auto; }
.aec-approval { border: 1px solid color-mix(in srgb, var(--aec-accent) 34%, var(--aec-border)); background: color-mix(in srgb, var(--aec-accent) 5%, var(--aec-panel)); border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
.aec-approval-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.aec-approval-body { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto; gap: 10px; align-items: end; }
.aec-approval-body .aec-btn { height: 34px; }
.aec-tabs { display: flex; gap: 2px; border-bottom: 1px solid var(--aec-border); flex-wrap: wrap; }
.aec-tab { background: none; border: none; border-bottom: 2px solid transparent; padding: 9px 12px; cursor: pointer; color: var(--aec-text2); font-size: 13px; font-family: inherit; }
.aec-tab:hover { color: var(--aec-text); }
.aec-tab[data-active="1"] { color: var(--aec-accent); border-bottom-color: var(--aec-accent); font-weight: 600; }
.aec-round-layout { display: grid; grid-template-columns: 290px minmax(0, 1fr); gap: 14px; align-items: start; }
.aec-roster { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.aec-roster-card { background: var(--aec-panel); border: 1px solid var(--aec-border); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.aec-roster-status { font-size: 11.5px; color: var(--aec-text2); }
.aec-roster-status.active { color: var(--aec-accent); font-weight: 600; display: flex; align-items: center; gap: 5px; }
.aec-roster-pos { font-size: 12px; color: var(--aec-text); line-height: 1.55; overflow-wrap: anywhere; }
.aec-transcript { background: var(--aec-panel); border: 1px solid var(--aec-border); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.aec-transcript-head { display: flex; flex-direction: column; gap: 8px; }
.aec-chip { height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--aec-border); background: transparent; color: var(--aec-text2); font-size: 11.5px; font-family: inherit; cursor: pointer; white-space: nowrap; }
.aec-chip:hover { color: var(--aec-text); }
.aec-chip[data-on="1"] { background: color-mix(in srgb, var(--aec-accent) 11%, transparent); border-color: color-mix(in srgb, var(--aec-accent) 34%, transparent); color: var(--aec-accent); font-weight: 600; }
.aec-msg { border: 1px solid var(--aec-border); border-radius: 10px; padding: 10px 12px; background: var(--aec-panel); display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.aec-msg[data-type="analysis"] { background: var(--aec-panel2); }
.aec-msg[data-type="boss-note"] { background: color-mix(in srgb, var(--aec-warn) 7%, var(--aec-panel)); border-color: color-mix(in srgb, var(--aec-warn) 30%, var(--aec-border)); }
.aec-msg[data-type="challenge"], .aec-msg[data-type="question"] { border-left: 3px solid var(--aec-warn); }
.aec-msg[data-type="support"] { border-left: 3px solid var(--aec-success); }
.aec-msg[data-type="supplement"] { border-left: 3px solid var(--aec-accent); }
.aec-msg-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; }
.aec-msg-sender { font-weight: 650; color: var(--aec-text); }
.aec-msg-id { font-size: 10.5px; color: var(--aec-text2); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.aec-msg-round { margin-left: auto; font-size: 11px; color: var(--aec-text2); white-space: nowrap; }
.aec-msg-body { font-size: 12.5px; color: var(--aec-text); line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }
.aec-quote { font-size: 11.5px; color: var(--aec-text2); border-left: 2px solid var(--aec-border2); padding: 4px 8px; background: var(--aec-panel2); border-radius: 0 6px 6px 0; line-height: 1.6; overflow-wrap: anywhere; }
.aec-reply-target { font-size: 11.5px; color: var(--aec-text2); }
.aec-detail-list { margin: 4px 0 0; padding-left: 18px; display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: var(--aec-text); line-height: 1.65; }
.aec-kv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 10px; }
.aec-kv { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.aec-kv-k { font-size: 11px; color: var(--aec-text2); font-weight: 600; }
.aec-kv-v { font-size: 12.5px; color: var(--aec-text); line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.aec-positions { background: var(--aec-panel); border: 1px solid var(--aec-border); border-radius: 12px; padding: 10px 12px; font-size: 12px; }
.aec-positions summary { cursor: pointer; color: var(--aec-text); font-size: 12.5px; font-weight: 600; }
.aec-pos-emp { margin-top: 10px; display: flex; flex-direction: column; gap: 5px; }
.aec-pos-emp-head { font-size: 12px; font-weight: 650; color: var(--aec-text); }
.aec-pos-row { font-size: 11.5px; color: var(--aec-text2); display: flex; gap: 6px; flex-wrap: wrap; align-items: baseline; line-height: 1.6; }
.aec-pos-change { font-weight: 600; }
.aec-pos-change[data-change="modified"] { color: var(--aec-warn); }
.aec-pos-change[data-change="retained"] { color: var(--aec-success); }
.aec-pos-text { color: var(--aec-text); overflow-wrap: anywhere; }
.aec-proposal-list { display: flex; flex-direction: column; gap: 12px; }
.aec-proposal { background: var(--aec-panel); border: 1px solid var(--aec-border); border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.aec-proposal[data-top="1"] { border-color: color-mix(in srgb, var(--aec-accent) 45%, var(--aec-border)); box-shadow: 0 0 0 2px color-mix(in srgb, var(--aec-accent) 10%, transparent); }
.aec-proposal-head { display: flex; gap: 12px; align-items: flex-start; }
.aec-rank { font-size: 22px; font-weight: 750; color: var(--aec-accent); min-width: 46px; font-variant-numeric: tabular-nums; line-height: 1.2; }
.aec-proposal-title-wrap { flex: 1; min-width: 0; }
.aec-proposal-title { margin: 0; font-size: 15px; color: var(--aec-text); font-weight: 650; overflow-wrap: anywhere; }
.aec-proposal-summary { margin: 4px 0 0; font-size: 12.5px; color: var(--aec-text2); line-height: 1.6; }
.aec-total { display: flex; align-items: baseline; gap: 4px; flex: none; }
.aec-total-num { font-size: 26px; font-weight: 750; color: var(--aec-accent); font-variant-numeric: tabular-nums; line-height: 1.1; }
.aec-proposal-meta { font-size: 12px; }
.aec-proposal-detail { display: flex; flex-direction: column; gap: 10px; border-top: 1px solid var(--aec-border); padding-top: 10px; }
.aec-dims { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 8px 14px; }
.aec-dim { display: flex; flex-direction: column; gap: 3px; }
.aec-dim-head { display: flex; justify-content: space-between; gap: 8px; font-size: 11.5px; color: var(--aec-text2); }
.aec-dim-head strong { color: var(--aec-text); font-variant-numeric: tabular-nums; }
.aec-bar { height: 5px; border-radius: 999px; background: var(--aec-panel2); overflow: hidden; }
.aec-bar span { display: block; height: 100%; background: var(--aec-accent); border-radius: 999px; }
.aec-ballot-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); gap: 10px; }
.aec-table-scroll { overflow-x: auto; max-width: 100%; }
.aec-sealed { display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--aec-border); background: transparent; color: var(--aec-text2); font-size: 11.5px; white-space: nowrap; }
.aec-sealed[data-on="1"] { border-color: color-mix(in srgb, var(--aec-accent) 34%, transparent); color: var(--aec-accent); background: color-mix(in srgb, var(--aec-accent) 11%, transparent); }
.aec-ballot { background: var(--aec-panel); border: 1px solid var(--aec-border); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.aec-ballot-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.aec-score-table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-top: 4px; }
.aec-score-table th, .aec-score-table td { border: 1px solid var(--aec-border); padding: 4px 6px; text-align: center; color: var(--aec-text); font-variant-numeric: tabular-nums; }
.aec-score-table th { background: var(--aec-panel2); font-weight: 600; color: var(--aec-text2); }
.aec-plan-list { display: flex; flex-direction: column; gap: 12px; }
.aec-plan-card { background: var(--aec-panel); border: 1px solid var(--aec-border); border-radius: 12px; padding: 16px; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.aec-plan-title { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; align-items: center; }
.aec-plan-section { display: flex; flex-direction: column; gap: 6px; }
.aec-plan-section h4 { margin: 0; font-size: 12.5px; color: var(--aec-text); font-weight: 650; }
.aec-phase { border: 1px solid var(--aec-border); border-radius: 10px; padding: 10px 12px; background: var(--aec-panel2); display: flex; flex-direction: column; gap: 4px; }
.aec-phase-head { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 12.5px; color: var(--aec-text); font-weight: 600; }
.aec-plan-list-ul { margin: 0; padding-left: 18px; font-size: 12px; color: var(--aec-text); line-height: 1.7; }
.aec-events { background: var(--aec-panel); border: 1px solid var(--aec-border); border-radius: 12px; padding: 10px 14px; font-size: 12px; color: var(--aec-text2); }
.aec-events summary { cursor: pointer; color: var(--aec-text); font-size: 12.5px; }
.aec-event-list { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; max-height: 220px; overflow: auto; }
.aec-event-row { display: flex; gap: 8px; flex-wrap: wrap; font-size: 11.5px; line-height: 1.55; }
.aec-event-type { color: var(--aec-accent); min-width: 42px; }
.aec-error-state { padding: 24px; text-align: center; display: flex; flex-direction: column; gap: 10px; align-items: center; }
@media (max-width: 900px) {
  .aec-round-layout { grid-template-columns: 1fr; }
  .aec-approval-body { grid-template-columns: 1fr; }
}
@media (max-width: 720px) {
  .aec-root { padding: 14px 14px 24px; }
  .aec-field-grid, .aec-field-grid.three { grid-template-columns: 1fr; }
  .aec-task-result { align-items: flex-start; text-align: left; }
  .aec-result-box { align-items: flex-start; }
}
@keyframes aec-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .aec-root * { animation: none !important; transition: none !important; }
}
`

    function field(label, control) {
      return h('label', { className: 'aec-field' },
        h('span', { className: 'aec-label' }, label),
        control)
    }

    function groupField(label, control) {
      return h('div', { className: 'aec-field', role: 'group' },
        h('span', { className: 'aec-label' }, label),
        control)
    }

    function emptyState(title, desc, action) {
      return h('div', { className: 'aec-empty' },
        h('strong', null, title),
        h('p', null, desc),
        action || null)
    }

    function StatusBadge({ status, label }) {
      return h('span', { className: 'aec-badge', 'data-tone': statusTone(status) }, label || stageLabel(status))
    }

    function Avatar({ name }) {
      const text = String(name || '?').trim().slice(0, 2).toUpperCase()
      return h('div', { className: 'aec-avatar', 'aria-hidden': true }, text)
    }

    function EmployeeCard({ employee, compact }) {
      return h('div', { className: 'aec-emp-card-inner' },
        h('div', { className: 'aec-row' },
          h(Avatar, { name: employee.name }),
          h('div', { className: 'aec-emp-titles' },
            h('strong', null, employee.name),
            h('span', null, employee.role)),
          h('span', { className: 'aec-badge', 'data-tone': employee.enabled === false ? 'idle' : 'success' },
            employee.enabled === false ? '已停用' : '已启用')),
        compact ? null : h('p', { className: 'aec-emp-persona' }, employee.persona || '未填写人设'),
        h('div', { className: 'aec-tags' },
          (employee.skills || []).map((id) => h('span', { key: id, className: 'aec-tag' }, id)),
          employee.model
            ? h('span', { className: 'aec-tag alt' }, `${employee.model.provider}/${employee.model.model}`)
            : h('span', { className: 'aec-tag' }, '默认模型')))
    }

    function StatCard({ label, value, sub }) {
      return h('div', { className: 'aec-stat' },
        h('span', { className: 'aec-stat-label' }, label),
        h('span', { className: 'aec-stat-num' }, String(value ?? 0)),
        sub ? h('span', { className: 'aec-stat-sub' }, sub) : null)
    }

    function Dashboard({ state, onOpenTask, onNewTask, onOpenEmployees }) {
      const tasks = state.tasks || []
      const employees = state.employees || []
      const counts = state.counts || {}
      return h('div', { className: 'aec-stack' },
        h('div', { className: 'aec-hero' },
          h('div', null,
            h('h1', { className: 'aec-h1' }, 'AI Employee Council'),
            h('p', { className: 'aec-sub' }, '老板提出需求 · 员工独立分析 · 圆桌讨论 · 独立投票 · 执行计划')),
          h('div', { className: 'aec-row aec-wrap' },
            h('button', { className: 'aec-btn primary', type: 'button', onClick: onNewTask }, '+ 新建客户需求'),
            h('button', { className: 'aec-btn', type: 'button', onClick: onOpenEmployees }, '管理员工'))),
        h('div', { className: 'aec-stats' },
          h(StatCard, { label: '员工总数', value: counts.employees, sub: `${counts.enabledEmployees ?? 0} 名已启用` }),
          h(StatCard, { label: '讨论任务', value: counts.tasks, sub: `${counts.running ?? 0} 个进行中` }),
          h(StatCard, { label: '等待审批', value: counts.pendingApproval, sub: '等待老板最终决策' }),
          h(StatCard, { label: '已批准决策', value: counts.approved, sub: '已形成最终执行方案' })),
        h('div', { className: 'aec-section-head' },
          h('h2', { className: 'aec-h2' }, '最近的需求任务'),
          tasks.length ? h('span', { className: 'aec-muted' }, `共 ${tasks.length} 个任务`) : null),
        tasks.length
          ? h('div', { className: 'aec-task-list' }, tasks.map((task) => h(TaskRow, { key: task.id, task, onOpenTask })))
          : emptyState('还没有决策任务', '点击「新建客户需求」提交第一项客户需求，启动 AI 员工团队讨论。'),
        h('div', { className: 'aec-section-head' },
          h('h2', { className: 'aec-h2' }, 'AI 员工团队'),
          h('button', { className: 'aec-link', type: 'button', onClick: onOpenEmployees }, '管理员工 →')),
        employees.length
          ? h('div', { className: 'aec-emp-grid' }, employees.map((emp) => h('div', { key: emp.id, className: 'aec-emp-card' }, h(EmployeeCard, { employee: emp, compact: true }))))
          : emptyState('还没有员工', '前往员工页创建你的第一名 AI 员工。'))
    }

    function TaskRow({ task, onOpenTask }) {
      const top = task.top
      const active = task.active || isActiveStatus(task.status)
      return h('button', { type: 'button', className: 'aec-task-card', onClick: () => onOpenTask(task.id) },
        h('div', { className: 'aec-task-main' },
          h('div', { className: 'aec-row aec-wrap' },
            h('span', { className: 'aec-task-title' }, task.title),
            h(StatusBadge, { status: task.status, label: task.statusLabel })),
          h('div', { className: 'aec-task-meta' },
            h('span', null, `${task.employeeCount} 名员工`),
            task.proposalCount ? h('span', null, `${task.proposalCount} 个候选方案`) : null,
            task.revealed
              ? h('span', null, `${task.ballotCount} 人已投票`)
              : task.ballotCount
                ? h('span', null, `已提交 ${task.ballotCount} 张密封选票`)
                : h('span', null, `讨论 ${task.currentRound}/${task.maxRounds} 轮`),
            h('span', null, `${task.messageCount} 条消息`)),
          active && task.activeRuns && task.activeRuns.length
            ? h('div', { className: 'aec-active-line' }, h(IconSpinner), task.activeRuns.map((run) => run.label).join(' · '))
            : null,
          task.failure ? h('div', { className: 'aec-inline-error' }, `失败于${stageLabel(task.failure.stage)}：${task.failure.message}`) : null),
        h('div', { className: 'aec-task-result' },
          task.decision
            ? h('div', { className: 'aec-result-box' },
              h('span', { className: 'aec-muted' }, '老板已批准'),
              h('strong', null, task.decision.proposalTitle),
              task.decision.note ? h('span', { className: 'aec-muted' }, task.decision.note) : null)
            : top
              ? h('div', { className: 'aec-result-box' },
                h('span', { className: 'aec-muted' }, `第一名 · ${top.title}`),
                h('strong', { className: 'aec-score' }, task.allAbstain ? '全部弃权' : `${formatScore(top.total)} 分`),
                task.margin != null && !task.allAbstain ? h('span', { className: 'aec-muted' }, `领先 ${formatScore(task.margin)} 分`) : null)
              : h('div', { className: 'aec-result-box' },
                h('span', { className: 'aec-muted' },
                  active ? '讨论进行中' : task.status === 'PENDING_APPROVAL' ? '等待老板审批' : task.status === 'APPROVED' ? '已完成' : '查看详情'),
                h('span', { className: 'aec-arrow' }, '→')),
          h('span', { className: 'aec-muted' }, fmtDateTime(task.updatedAt))))
    }

    function EmployeeEditor({ employee, skills, onSave, onCancel, error }) {
      const isNew = !employee.id
      const dialogRef = useRef(null)
      const [form, setForm] = useState(() => ({
        id: employee.id || '',
        name: employee.name || '',
        role: employee.role || '',
        persona: employee.persona || '',
        expertise: employee.expertise || '',
        thinkingStyle: employee.thinkingStyle || '',
        decisionBias: employee.decisionBias || '',
        speakingRule: employee.speakingRule || '',
        skills: Array.isArray(employee.skills) ? [...employee.skills] : [],
        useCustomModel: Boolean(employee.model),
        modelProvider: employee.model?.provider || '',
        modelName: employee.model?.model || '',
        reasoningEffort: employee.model?.reasoningEffort || '',
        enabled: employee.enabled !== false,
      }))
      const [localError, setLocalError] = useState('')
      const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }))
      useEffect(() => {
        const previousFocus = document.activeElement
        const node = dialogRef.current
        const focusables = () => node
          ? Array.from(node.querySelectorAll('input, textarea, button, select, [href], [tabindex]:not([tabindex="-1"])'))
            .filter((element) => !element.disabled && element.offsetParent !== null)
          : []
        const first = focusables()[0]
        if (first && typeof first.focus === 'function') first.focus()
        const onKey = (event) => {
          if (event.key === 'Escape') { onCancel(); return }
          if (event.key !== 'Tab') return
          const items = focusables()
          if (!items.length) return
          const firstItem = items[0]
          const lastItem = items[items.length - 1]
          if (event.shiftKey && document.activeElement === firstItem) { event.preventDefault(); lastItem.focus() }
          else if (!event.shiftKey && document.activeElement === lastItem) { event.preventDefault(); firstItem.focus() }
        }
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('keydown', onKey)
          if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus()
        }
      }, [onCancel])
      const toggleSkill = (id) => setForm((prev) => ({
        ...prev,
        skills: prev.skills.includes(id) ? prev.skills.filter((item) => item !== id) : [...prev.skills, id],
      }))
      const submit = (event) => {
        event.preventDefault()
        if (!form.name.trim()) { setLocalError('请填写员工姓名'); return }
        if (!form.role.trim()) { setLocalError('请填写岗位'); return }
        let model = null
        if (form.useCustomModel) {
          if (!form.modelProvider.trim() || !form.modelName.trim()) {
            setLocalError('独立模型需要同时填写 provider 与 model；不想配置请关闭「使用独立模型」')
            return
          }
          model = { provider: form.modelProvider.trim(), model: form.modelName.trim() }
          if (form.reasoningEffort.trim()) model.reasoningEffort = form.reasoningEffort.trim()
        }
        setLocalError('')
        onSave({
          ...(form.id ? { id: form.id } : {}),
          name: form.name, role: form.role, persona: form.persona, expertise: form.expertise,
          thinkingStyle: form.thinkingStyle, decisionBias: form.decisionBias, speakingRule: form.speakingRule,
          skills: form.skills, model, enabled: form.enabled,
        })
      }
      return h('div', {
        className: 'aec-modal-backdrop',
        onMouseDown: (event) => { if (event.target === event.currentTarget) onCancel() },
      },
      h('form', { ref: dialogRef, className: 'aec-modal', role: 'dialog', 'aria-modal': true, 'aria-label': isNew ? '新增员工' : '编辑员工', onSubmit: submit },
        h('div', { className: 'aec-modal-head' },
          h('h2', { className: 'aec-h2' }, isNew ? '新增 AI 员工' : '编辑 AI 员工'),
          h('button', { type: 'button', className: 'aec-icon-btn', 'aria-label': '关闭', onClick: onCancel }, h(IconX))),
        h('div', { className: 'aec-modal-body' },
          (localError || error) ? h('div', { className: 'aec-banner error', role: 'alert' }, localError || error) : null,
          h('div', { className: 'aec-field-grid' },
            field('姓名 *', h('input', { className: 'aec-input', value: form.name, onChange: (e) => set('name', e.target.value), placeholder: '例如 Alex' })),
            field('岗位 *', h('input', { className: 'aec-input', value: form.role, onChange: (e) => set('role', e.target.value), placeholder: '例如 产品经理' }))),
          field('人设（性格、立场、表达方式）', h('textarea', { className: 'aec-textarea', rows: 2, value: form.persona, onChange: (e) => set('persona', e.target.value) })),
          h('div', { className: 'aec-field-grid' },
            field('专业能力', h('textarea', { className: 'aec-textarea', rows: 2, value: form.expertise, onChange: (e) => set('expertise', e.target.value), placeholder: '负责的知识领域' })),
            field('思考规则', h('textarea', { className: 'aec-textarea', rows: 2, value: form.thinkingStyle, onChange: (e) => set('thinkingStyle', e.target.value), placeholder: '独立分析的方法' })),
            field('决策偏好', h('textarea', { className: 'aec-textarea', rows: 2, value: form.decisionBias, onChange: (e) => set('decisionBias', e.target.value), placeholder: '更看重哪些因素' })),
            field('发言规则', h('textarea', { className: 'aec-textarea', rows: 2, value: form.speakingRule, onChange: (e) => set('speakingRule', e.target.value), placeholder: '讨论中的行为约束' }))),
          groupField('专业技能（可多选，会加载对应 SKILL.md 到系统提示）',
            h('div', { className: 'aec-check-grid' },
              skills.length
                ? skills.map((skill) => h('label', { key: skill.id, className: 'aec-check-card', 'data-on': form.skills.includes(skill.id) ? '1' : '0' },
                  h('input', { type: 'checkbox', checked: form.skills.includes(skill.id), onChange: () => toggleSkill(skill.id) }),
                  h('span', null, h('strong', null, skill.name), h('small', null, skill.description || skill.id))))
                : h('span', { className: 'aec-muted' }, '没有可用技能'))),
          h('label', { className: 'aec-check-row' },
            h('input', { type: 'checkbox', checked: form.useCustomModel, onChange: (e) => set('useCustomModel', e.target.checked) }),
            '使用独立模型（不勾选则继承 DSH 默认模型）'),
          form.useCustomModel ? h('div', { className: 'aec-field-grid three' },
            field('provider', h('input', { className: 'aec-input', value: form.modelProvider, onChange: (e) => set('modelProvider', e.target.value), placeholder: '例如 deepseek-official' })),
            field('model', h('input', { className: 'aec-input', value: form.modelName, onChange: (e) => set('modelName', e.target.value), placeholder: '例如 deepseek-flash' })),
            field('reasoningEffort（可选）', h('input', { className: 'aec-input', value: form.reasoningEffort, onChange: (e) => set('reasoningEffort', e.target.value), placeholder: '留空使用模型默认' }))) : null,
          h('label', { className: 'aec-check-row' },
            h('input', { type: 'checkbox', checked: form.enabled, onChange: (e) => set('enabled', e.target.checked) }),
            '启用该员工（停用后不能参与新任务，历史任务不受影响）'),
          h('div', { className: 'aec-modal-foot' },
            h('button', { type: 'button', className: 'aec-btn', onClick: onCancel }, '取消'),
            h('button', { type: 'submit', className: 'aec-btn primary' }, isNew ? '创建员工' : '保存修改'))))
      )
    }

    function EmployeesPage({ state, onReload }) {
      const employees = state.employees || []
      const [editing, setEditing] = useState(null)
      const [error, setError] = useState('')
      const save = async (draft) => {
        setError('')
        try {
          await apiPost('/employee', draft)
          setEditing(null)
          await onReload()
        } catch (cause) {
          setError(cause.message || String(cause))
        }
      }
      const remove = async (employee) => {
        if (!window.confirm(`确定删除员工「${employee.name}」？历史任务中的员工快照不会受影响。`)) return
        setError('')
        try {
          await apiPost('/employee/delete', { id: employee.id })
          await onReload()
        } catch (cause) {
          setError(cause.message || String(cause))
        }
      }
      return h('div', { className: 'aec-stack' },
        h('div', { className: 'aec-section-head' },
          h('div', null,
            h('h1', { className: 'aec-h1' }, 'AI 员工团队'),
            h('p', { className: 'aec-sub' }, '每名员工是长期存在的独立角色：拥有自己的岗位、人设、思考规则、决策偏好与专业技能。')),
          h('button', { type: 'button', className: 'aec-btn primary', onClick: () => setEditing({}) }, '+ 新增员工')),
        error ? h('div', { className: 'aec-banner error', role: 'alert' }, error) : null,
        employees.length
          ? h('div', { className: 'aec-emp-grid' },
            employees.map((emp) => h('div', { key: emp.id, className: 'aec-emp-card' },
              h(EmployeeCard, { employee: emp }),
              h('div', { className: 'aec-row' },
                h('button', { type: 'button', className: 'aec-btn small', onClick: () => setEditing({ ...emp, skills: [...(emp.skills || [])], model: emp.model ? { ...emp.model } : null }) }, '编辑'),
                h('button', { type: 'button', className: 'aec-btn small danger', onClick: () => void remove(emp) }, '删除')))))
          : emptyState('还没有员工', '点击「新增员工」创建第一名 AI 员工。'),
        editing ? h(EmployeeEditor, {
          employee: editing, skills: state.skills || [],
          onSave: save, onCancel: () => setEditing(null), error,
        }) : null)
    }

    function TaskCreate({ state, onCreated, onCancel }) {
      const employees = (state.employees || []).filter((emp) => emp.enabled !== false)
      const maxTeam = state.limits?.maxTeam || 6
      const [title, setTitle] = useState('')
      const [requirement, setRequirement] = useState('')
      const [selected, setSelected] = useState(() => new Set(employees.slice(0, maxTeam).map((emp) => emp.id)))
      const [maxRounds, setMaxRounds] = useState(2)
      const [submitting, setSubmitting] = useState(false)
      const [error, setError] = useState('')
      const toggle = (id) => {
        setError('')
        if (!selected.has(id) && selected.size >= maxTeam) {
          setError(`最多选择 ${maxTeam} 名参与员工`)
          return
        }
        setSelected((prev) => {
          const next = new Set(prev)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        })
      }
      const submit = async (event) => {
        event.preventDefault()
        if (requirement.trim().length < 4) { setError('请填写客户原始需求（至少 4 个字符）'); return }
        if (selected.size < 2) { setError('至少选择 2 名参与员工'); return }
        if (selected.size > maxTeam) { setError(`最多选择 ${maxTeam} 名参与员工`); return }
        setSubmitting(true)
        setError('')
        try {
          const data = await apiPost('/task', {
            title: title.trim(), requirement: requirement.trim(),
            employeeIds: [...selected], maxRounds: Number(maxRounds),
          })
          onCreated(data.taskId, data.task)
        } catch (cause) {
          setError(cause.message || String(cause))
          setSubmitting(false)
        }
      }
      return h('div', { className: 'aec-stack' },
        h('div', { className: 'aec-row aec-wrap' },
          h('button', { type: 'button', className: 'aec-btn ghost', onClick: onCancel }, '← 返回工作台'),
          h('h1', { className: 'aec-h1' }, '新建客户需求')),
        h('form', { className: 'aec-card aec-form', onSubmit: submit },
          error ? h('div', { className: 'aec-banner error', role: 'alert' }, error) : null,
          field('任务标题（可选）', h('input', { className: 'aec-input', value: title, onChange: (e) => setTitle(e.target.value), placeholder: '留空则从需求自动生成' })),
          field('客户原始需求 *', h('textarea', {
            className: 'aec-textarea', rows: 6, value: requirement,
            onChange: (e) => setRequirement(e.target.value),
            placeholder: '把客户提出的原始需求完整写在这里，例如：我想开发一款面向年轻人的 AI 记账产品，可以自动识别消费记录，分析消费习惯，并通过会员订阅实现盈利。',
          })),
          h('div', { className: 'aec-field' },
            h('span', { className: 'aec-label' }, `参与员工 *（已选 ${selected.size} 人，至少 2 人、最多 ${maxTeam} 人）`),
            employees.length
              ? h('div', { className: 'aec-check-grid' },
                employees.map((emp) => h('label', { key: emp.id, className: 'aec-check-card', 'data-on': selected.has(emp.id) ? '1' : '0' },
                  h('input', { type: 'checkbox', checked: selected.has(emp.id), onChange: () => toggle(emp.id) }),
                  h('span', null,
                    h('strong', null, `${emp.name} · ${emp.role}`),
                    h('small', null, (emp.skills || []).join('、') || '未配置技能')))))
              : h('div', { className: 'aec-banner warn' }, '没有启用的员工，请先到「员工」页创建并启用至少 2 名员工。')),
          field('最大讨论轮次', h('select', { className: 'aec-select', value: maxRounds, onChange: (e) => setMaxRounds(Number(e.target.value)) },
            [1, 2, 3, 4, 5].map((n) => h('option', { key: n, value: n }, `${n} 轮${n === 2 ? '（推荐）' : ''}`)))),
          h('div', { className: 'aec-banner info' },
            '提交后将真实调用模型：每名员工都是独立的 DSH Agent，按「独立分析 → 多轮圆桌 → 方案草案 → 中立整合 → 独立密封投票 → 执行计划」顺序执行。任务可能需要数分钟，可随时暂停、追加要求或取消。'),
          h('div', { className: 'aec-row aec-wrap' },
            h('button', { type: 'submit', className: 'aec-btn primary', disabled: submitting || employees.length < 2 }, submitting ? '正在创建并启动…' : '提交需求并启动讨论'),
            h('button', { type: 'button', className: 'aec-btn', onClick: onCancel, disabled: submitting }, '取消')))
      )
    }

    function StageFlow({ task }) {
      const flow = task.flow || []
      const effective = task.status === 'PAUSED' ? task.pausedFrom : task.status === 'FAILED' ? task.failedFrom : task.status
      const currentIndex = flow.indexOf(effective)
      const cancelled = task.status === 'CANCELLED'
      return h('div', { className: 'aec-flow', role: 'list', 'aria-label': '任务阶段' },
        flow.map((stage, index) => {
          const approved = task.status === 'APPROVED' && stage === 'APPROVED'
          const done = approved || (currentIndex >= 0 && index < currentIndex)
          const current = !cancelled && task.status !== 'APPROVED' && stage === effective
          return h('div', {
            key: stage, role: 'listitem', className: 'aec-flow-step',
            'data-state': current ? 'current' : done ? 'done' : 'todo',
          }, h('span', { className: 'aec-flow-dot' }), h('span', null, stageLabel(stage)))
        }))
    }

    function RoundtableTab({ task }) {
      const [roundFilter, setRoundFilter] = useState('all')
      const [focus, setFocus] = useState('all')
      const team = task.team || []
      const messages = task.messages || []
      const positions = task.positions || {}
      const activeRuns = Object.values(task.activeRuns || {})
      const rounds = [...new Set(messages.map((m) => m.discussionRound ?? 0))].sort((a, b) => a - b)
      const empById = new Map(team.map((emp) => [emp.id, emp]))
      const msgById = new Map(messages.map((m) => [m.id, m]))
      const filtered = messages.filter((m) => {
        const roundValue = m.discussionRound ?? 0
        if (roundFilter !== 'all' && String(roundValue) !== String(roundFilter)) return false
        if (focus === 'debate' && !['challenge', 'question'].includes(m.messageType)) return false
        return true
      })
      const runFor = (empId) => activeRuns.find((run) => run.employeeId === empId)
      const kindText = (run) => {
        if (!run) return ''
        if (run.kind === 'analysis') return '独立分析中'
        if (run.kind === 'discussion') return `第 ${run.round} 轮发言中`
        if (run.kind === 'proposal') return '撰写方案草案中'
        if (run.kind === 'vote') return '独立评分中'
        if (run.kind === 'plan') return '编写执行计划中'
        return run.label || '运行中'
      }
      const senderLabel = (id) => {
        if (id === 'boss') return '老板'
        if (id === 'moderator') return '决策记录员'
        const emp = empById.get(id)
        return emp ? `${emp.name} · ${emp.role}` : id
      }
      const renderReplyRef = (refId) => {
        const ref = msgById.get(refId)
        if (!ref) return h('div', { className: 'aec-quote' }, `引用 ${refId}（消息未找到）`)
        return h('div', { className: 'aec-quote' },
          `引用 ${ref.id} · ${senderLabel(ref.senderId)}：${clip(ref.content, 200)}`)
      }
      const renderMsg = (message) => {
        const type = message.messageType
        const sender = empById.get(message.senderId)
        const head = h('div', { className: 'aec-msg-head' },
          h('span', { className: 'aec-msg-sender' }, sender ? `${sender.name} · ${sender.role}` : senderLabel(message.senderId)),
          type === 'boss-note' ? null : h('span', { className: 'aec-badge', 'data-tone': ['challenge', 'question'].includes(type) ? 'warn' : type === 'support' ? 'success' : type === 'analysis' ? 'accent' : 'idle' }, REPLY_LABELS[type] || type),
          type !== 'statement' && type !== 'analysis' && message.senderId !== 'boss' && message.receiverId && message.receiverId !== 'public'
            ? h('span', { className: 'aec-reply-target' }, `→ ${senderLabel(message.receiverId)}`)
            : null,
          h('span', { className: 'aec-msg-id' }, message.id),
          h('span', { className: 'aec-msg-round' }, `${(message.discussionRound ?? 0) === 0 ? '独立分析' : `第 ${message.discussionRound} 轮`} · ${fmtTime(message.createdAt)}`))
        if (type === 'boss-note') {
          return h('div', { key: message.id, className: 'aec-msg', 'data-type': type }, head,
            h('div', { className: 'aec-msg-body' }, message.content))
        }
        if (type === 'analysis') {
          const data = message.structured || {}
          return h('div', { key: message.id, className: 'aec-msg', 'data-type': type }, head,
            h('div', { className: 'aec-msg-body' }, `核心判断：${data.position || message.content}`),
            h('details', null,
              h('summary', { className: 'aec-link' }, '展开完整分析'),
              h('div', { className: 'aec-kv-grid', style: { marginTop: '8px' } },
                data.understanding ? h('div', { className: 'aec-kv' }, h('span', { className: 'aec-kv-k' }, '问题理解'), h('div', { className: 'aec-kv-v' }, data.understanding)) : null,
                data.keyPoints?.length ? h('div', { className: 'aec-kv' }, h('span', { className: 'aec-kv-k' }, '要点'), h('ul', { className: 'aec-detail-list' }, data.keyPoints.map((item, i) => h('li', { key: i }, item)))) : null,
                data.opportunities?.length ? h('div', { className: 'aec-kv' }, h('span', { className: 'aec-kv-k' }, '机会'), h('ul', { className: 'aec-detail-list' }, data.opportunities.map((item, i) => h('li', { key: i }, item)))) : null,
                data.risks?.length ? h('div', { className: 'aec-kv' }, h('span', { className: 'aec-kv-k' }, '风险'), h('ul', { className: 'aec-detail-list' }, data.risks.map((item, i) => h('li', { key: i }, item)))) : null,
                data.recommendation ? h('div', { className: 'aec-kv' }, h('span', { className: 'aec-kv-k' }, '初步建议'), h('div', { className: 'aec-kv-v' }, data.recommendation)) : null,
                data.proposalIdeas?.length ? h('div', { className: 'aec-kv' }, h('span', { className: 'aec-kv-k' }, '方案想法'), h('ul', { className: 'aec-detail-list' }, data.proposalIdeas.map((item, i) => h('li', { key: i }, item)))) : null,
                data.confidence != null ? h('div', { className: 'aec-kv' }, h('span', { className: 'aec-kv-k' }, '置信度'), h('div', { className: 'aec-kv-v' }, String(data.confidence))) : null)))
        }
        if (type === 'statement') {
          return h('div', { key: message.id, className: 'aec-msg', 'data-type': type }, head,
            h('div', { className: 'aec-msg-body' }, message.content),
            message.structured?.position && message.structured.position !== message.content
              ? h('div', { className: 'aec-reply-target' }, `本轮立场：${message.structured.position}`)
              : null)
        }
        return h('div', { key: message.id, className: 'aec-msg', 'data-type': type }, head,
          h('div', { className: 'aec-reply-target' }, senderLabel(message.senderId),
            message.receiverId && message.receiverId !== 'public' ? ` → ${senderLabel(message.receiverId)}` : ''),
          message.referencedMessageIds?.length
            ? message.referencedMessageIds.map((refId) => h('div', { key: refId }, renderReplyRef(refId)))
            : null,
          h('div', { className: 'aec-msg-body' }, message.content))
      }
      const emptyText = task.status === 'ANALYZING' || task.status === 'TEAM_BUILDING' || task.status === 'CREATED'
        ? '任务正在准备中：员工将先各自独立分析，分析结果会出现在这里。'
        : task.status === 'PAUSED' ? '任务已暂停，点击「继续讨论」从断点恢复。'
          : task.status === 'FAILED' ? '任务在运行中失败，修复后点击「从断点重试」。'
            : '尚无讨论消息。'
      return h('div', { className: 'aec-round-layout' },
        h('div', { className: 'aec-roster' },
          team.map((emp) => {
            const run = runFor(emp.id)
            const history = positions[emp.id] || []
            const last = history[history.length - 1]
            const statusText = run ? kindText(run) : last
              ? (last.change === 'modified' ? '已修正观点' : last.change === 'retained' ? '已确认立场' : '已完成独立分析')
              : (task.status === 'PAUSED' ? '已暂停' : task.status === 'FAILED' ? '未完成' : '等待发言')
            return h('div', { key: emp.id, className: 'aec-roster-card' },
              h('div', { className: 'aec-row' },
                h(Avatar, { name: emp.name }),
                h('div', { className: 'aec-emp-titles' },
                  h('strong', null, emp.name),
                  h('span', null, emp.role))),
              h('div', { className: run ? 'aec-roster-status active' : 'aec-roster-status' },
                run ? h(IconSpinner) : null, statusText),
              last ? h('div', { className: 'aec-roster-pos' }, `${(last.round ?? 0) === 0 ? '初始判断' : `第 ${last.round} 轮立场`}：${last.position}`) : null,
              last ? h('div', { className: 'aec-row aec-wrap' },
                h('span', { className: 'aec-badge', 'data-tone': last.change === 'modified' ? 'warn' : 'idle' },
                  last.change === 'modified' ? '观点已修正' : last.change === 'retained' ? '坚持立场' : '初始立场')) : null)
          }),
          h('details', { className: 'aec-positions' },
            h('summary', null, '观点修改记录与每轮立场'),
            team.map((emp) => {
              const history = positions[emp.id] || []
              return h('div', { key: emp.id, className: 'aec-pos-emp' },
                h('div', { className: 'aec-pos-emp-head' }, `${emp.name} · ${emp.role}`),
                history.length
                  ? history.map((entry, index) => h('div', { key: index, className: 'aec-pos-row' },
                    h('span', null, (entry.round ?? 0) === 0 ? '独立分析' : `第 ${entry.round} 轮`),
                    h('span', { className: 'aec-pos-change', 'data-change': entry.change },
                      entry.change === 'modified' ? '已修改' : entry.change === 'retained' ? '坚持' : '初始'),
                    entry.change === 'modified' && entry.before
                      ? h('span', { className: 'aec-pos-text' }, `${clip(entry.before, 120)} → ${clip(entry.after, 120)}`)
                      : h('span', { className: 'aec-pos-text' }, clip(entry.position, 200)),
                    entry.change === 'modified' && entry.reason
                      ? h('span', null, `原因：${entry.reason}`)
                      : null))
                  : h('div', { className: 'aec-pos-row' }, '暂无记录'))
            }))),
        h('div', { className: 'aec-transcript' },
          h('div', { className: 'aec-transcript-head' },
            h('div', { className: 'aec-row aec-wrap' },
              h('strong', null, '实时讨论记录'),
              h('span', { className: 'aec-muted' },
                `当前第 ${task.currentRound || 0} 轮 / 最多 ${task.maxRounds} 轮`
                + (task.discussionEndReason ? ` · ${REASON_LABELS[task.discussionEndReason] || task.discussionEndReason}` : '')
                + (task.messages?.length ? ` · ${task.messages.length} 条` : ''))),
            h('div', { className: 'aec-row aec-wrap' },
              h('button', { type: 'button', className: 'aec-chip', 'data-on': roundFilter === 'all' ? '1' : '0', onClick: () => setRoundFilter('all') }, '全部'),
              rounds.map((round) => h('button', {
                key: round, type: 'button', className: 'aec-chip', 'data-on': roundFilter === String(round) ? '1' : '0',
                onClick: () => setRoundFilter(String(round)),
              }, round === 0 ? '独立分析' : `第 ${round} 轮`)),
              h('button', { type: 'button', className: 'aec-chip', 'data-on': focus === 'debate' ? '1' : '0', onClick: () => setFocus(focus === 'debate' ? 'all' : 'debate') }, '只看质疑/追问'))),
          filtered.length
            ? filtered.map(renderMsg)
            : h('div', { className: 'aec-empty' }, h('strong', null, '暂无符合筛选条件的记录'), h('p', null, emptyText)),
          activeRuns.length
            ? h('div', { className: 'aec-active-line' }, h(IconSpinner), `正在运行：${activeRuns.map((run) => run.label).join(' · ')}`)
            : null))
    }

    function ProposalCard({ proposal, rankRow, task, approved, dimensions }) {
      const [open, setOpen] = useState(false)
      const dims = dimensions || task.dimensions || []
      const sources = (proposal.sources || []).map((id) => employeeName(task, id)).join('、')
      const block = (label, value) => value ? h('div', { className: 'aec-kv' }, h('span', { className: 'aec-kv-k' }, label), h('div', { className: 'aec-kv-v' }, value)) : null
      const list = (label, value) => value && value.length
        ? h('div', { className: 'aec-kv' }, h('span', { className: 'aec-kv-k' }, label), h('ul', { className: 'aec-detail-list' }, value.map((item, index) => h('li', { key: index }, item))))
        : null
      return h('div', { className: 'aec-proposal', 'data-top': rankRow?.rank === 1 ? '1' : '0' },
        h('div', { className: 'aec-proposal-head' },
          h('div', { className: 'aec-rank' }, rankRow ? `#${String(rankRow.rank).padStart(2, '0')}` : '—'),
          h('div', { className: 'aec-proposal-title-wrap' },
            h('div', { className: 'aec-row aec-wrap' },
              h('h3', { className: 'aec-proposal-title' }, proposal.title),
              rankRow?.rank === 1 && !approved ? h('span', { className: 'aec-badge', 'data-tone': 'accent' }, '排名第一') : null,
              rankRow?.tied ? h('span', { className: 'aec-badge', 'data-tone': 'warn' }, '并列') : null,
              approved ? h('span', { className: 'aec-badge', 'data-tone': 'success' }, '老板已批准') : null),
            h('p', { className: 'aec-proposal-summary' }, proposal.summary)),
          rankRow ? h('div', { className: 'aec-total' },
            h('span', { className: 'aec-total-num' }, formatScore(rankRow.total)),
            h('span', { className: 'aec-muted' }, '/ 10')) : null),
        h('div', { className: 'aec-row aec-wrap aec-proposal-meta' },
          h('span', { className: 'aec-muted' }, `来源：${sources || '—'}`),
          rankRow ? h('span', { className: 'aec-muted' }, `首选票 ${rankRow.preferredVotes} 张`) : null,
          h('button', { type: 'button', className: 'aec-link', onClick: () => setOpen(!open), 'aria-expanded': open }, open ? '收起详情' : '查看完整方案')),
        rankRow ? h('div', { className: 'aec-dims' },
          dims.map((dim) => {
            const value = rankRow.dimensions?.[dim.key] ?? 0
            return h('div', { key: dim.key, className: 'aec-dim' },
              h('div', { className: 'aec-dim-head' },
                h('span', null, `${dim.label}（${Math.round(dim.weight * 100)}%）`),
                h('strong', null, formatScore(value))),
              h('div', { className: 'aec-bar' }, h('span', { style: { width: `${Math.max(0, Math.min(100, Number(value) * 10))}%` } })))
          })) : null,
        open ? h('div', { className: 'aec-proposal-detail' },
          h('div', { className: 'aec-kv-grid' },
            block('核心思路', proposal.coreIdea),
            block('技术方案', proposal.technical),
            block('资源投入', proposal.resources),
            block('成本', proposal.cost),
            block('收益预期', proposal.revenue),
            block('适用条件', proposal.conditions)),
          list('优势', proposal.benefits),
          list('劣势', proposal.weaknesses),
          proposal.steps?.length ? h('div', { className: 'aec-kv' },
            h('span', { className: 'aec-kv-k' }, '执行步骤'),
            h('ol', { className: 'aec-detail-list' }, proposal.steps.map((step, index) => h('li', { key: index }, `${step.phase ? `[${step.phase}] ` : ''}${step.detail}`)))) : null,
          list('风险', proposal.risks),
          list('成功标准', proposal.successMetrics)) : null)
    }

    function ProposalsTab({ task }) {
      const cycles = task.cycles || []
      const [selected, setSelected] = useState(Math.max(0, cycles.length - 1))
      const lastLenRef = useRef(cycles.length)
      useEffect(() => {
        if (cycles.length !== lastLenRef.current) {
          lastLenRef.current = cycles.length
          setSelected(Math.max(0, cycles.length - 1))
        }
      }, [cycles.length])
      const safeIndex = Math.min(Math.max(0, selected), Math.max(0, cycles.length - 1))
      const cycle = cycles[safeIndex]
      const team = task.team || []
      const dims = task.dimensions || []
      if (!cycle) {
        return emptyState('候选方案尚未形成', task.status === 'DISCUSSING' || task.status === 'ANALYZING'
          ? '讨论结束后，员工将提交方案草案并由主持 Agent 整合为多个候选方案。'
          : '等待任务进入方案形成阶段。')
      }
      const proposals = cycle.proposals || []
      const result = cycle.voteResult
      const ranking = result?.ranking || []
      const rankById = new Map(ranking.map((row) => [row.proposalId, row]))
      const ballots = Object.values(cycle.ballots || {})
      const submittedIds = new Map(ballots.map((ballot) => [ballot.employeeId, ballot]))
      const ordered = [...proposals].sort((a, b) => {
        const ra = rankById.get(a.id)?.rank ?? 99
        const rb = rankById.get(b.id)?.rank ?? 99
        return ra - rb || a.id.localeCompare(b.id)
      })
      const approvedId = task.decision?.cycle === cycle.cycle ? task.decision.proposalId : null
      return h('div', { className: 'aec-stack' },
        cycles.length > 1 ? h('div', { className: 'aec-row aec-wrap' },
          h('span', { className: 'aec-muted' }, '方案周期'),
          cycles.map((item, index) => h('button', {
            key: item.cycle, type: 'button', className: 'aec-chip', 'data-on': index === safeIndex ? '1' : '0',
            onClick: () => setSelected(index),
          }, `周期 ${item.cycle}${index === cycles.length - 1 ? '（最新）' : ''}${item.closed ? '（已归档）' : ''}`))) : null,
        cycle.closed ? h('div', { className: 'aec-banner info' }, `该周期已归档：${cycle.closedReason || '后续讨论已开启新周期'}。下方方案、选票与排名作为历史记录保留，不会被后续讨论修改。`) : null,
        !proposals.length
          ? emptyState('候选方案正在形成', '员工正在提交方案草案，主持 Agent 将整合为 2–4 个有实质差异的候选方案并冻结，随后进入独立密封投票。')
          : h('div', { className: 'aec-proposal-list' },
            ordered.map((proposal) => h(ProposalCard, {
              key: proposal.id, proposal, rankRow: rankById.get(proposal.id) || null, task,
              approved: approvedId === proposal.id, dimensions: dims,
            }))),
        proposals.length ? h('div', { className: 'aec-stack' },
          h('div', { className: 'aec-section-head' },
            h('h2', { className: 'aec-h2' }, '独立密封投票'),
            result
              ? h('span', { className: 'aec-badge', 'data-tone': 'success' }, '结果已锁定')
              : h('span', { className: 'aec-badge', 'data-tone': task.status === 'VOTING' ? 'accent' : 'idle' },
                task.status === 'VOTING' ? '密封投票中' : '尚未开始')),
          result
            ? h('div', { className: 'aec-stack' },
              result.allAbstain
                ? h('div', { className: 'aec-banner warn' }, '所有参与员工均弃权，没有有效选票，因此不产生排名。老板仍可查看候选方案与计划后自行决定。')
                : h('div', { className: 'aec-banner info' },
                  `有效选票 ${result.validBallotCount} / ${result.ballotCount} 张 · 弃权 ${result.abstentionCount} 张 · `
                  + `第一名与第二名差距：${result.margin == null ? '—' : `${formatScore(result.margin)} 分`}`),
              h('div', { className: 'aec-muted' },
                `计分规则：总分 = Σ 权重 × 该维度有效平均分（1–10 分）；弃权票不计入平均分。权重：${dims.map((d) => `${d.label} ${Math.round(d.weight * 100)}%`).join('、')}。`),
              h('div', { className: 'aec-ballot-grid' },
                team.map((emp) => {
                  const ballot = cycle.ballots?.[emp.id]
                  if (!ballot) return h('div', { key: emp.id, className: 'aec-ballot' }, h('div', { className: 'aec-ballot-head' }, h('strong', null, `${emp.name} · ${emp.role}`), h('span', { className: 'aec-badge', 'data-tone': 'danger' }, '未提交')), h('div', { className: 'aec-muted' }, '该员工没有有效选票，不计入投票统计。'))
                  const preferred = proposals.find((p) => p.id === ballot.preferredProposalId)
                  return h('div', { key: emp.id, className: 'aec-ballot' },
                    h('div', { className: 'aec-ballot-head' },
                      h('strong', null, `${emp.name} · ${emp.role}`),
                      ballot.abstain
                        ? h('span', { className: 'aec-badge', 'data-tone': 'warn' }, '弃权')
                        : h('span', { className: 'aec-badge', 'data-tone': 'accent' }, `首选：${preferred?.title || ballot.preferredProposalId}`)),
                    ballot.abstain
                      ? h('div', { className: 'aec-msg-body' }, `弃权原因：${ballot.abstainReason || '未填写'}`)
                      : h('div', { className: 'aec-msg-body' }, ballot.rationale),
                    ballot.opposition ? h('div', { className: 'aec-quote' }, `反对/保留意见：${ballot.opposition}`) : null,
                    ballot.abstain ? null : h('details', null,
                      h('summary', { className: 'aec-link' }, '查看六维原始评分'),
                      h('div', { className: 'aec-table-scroll' },
                        h('table', { className: 'aec-score-table' },
                          h('thead', null, h('tr', null,
                            h('th', null, '方案'),
                            dims.map((dim) => h('th', { key: dim.key }, `${dim.label}（${Math.round(dim.weight * 100)}%）`)),
                            h('th', null, '加权总分'))),
                          h('tbody', null, proposals.map((p) => h('tr', { key: p.id },
                            h('td', null, p.title),
                            dims.map((dim) => h('td', { key: dim.key }, String(ballot.scores?.[p.id]?.[dim.key] ?? '—'))),
                            h('td', null, formatScore(ballot.totals?.[p.id] ?? 0)))))))))
                })))
            : h('div', { className: 'aec-stack' },
              h('div', { className: 'aec-banner info' },
                `已提交 ${ballots.filter((b) => b.submitted || b.revealed).length} / ${team.length} 张密封选票。所有选票在全部提交后统一揭晓；在此之前不显示任何评分、选择或理由。`),
              h('div', { className: 'aec-row aec-wrap' },
                team.map((emp) => {
                  const ballot = submittedIds.get(emp.id)
                  const run = Object.values(task.activeRuns || {}).find((item) => item.employeeId === emp.id && item.kind === 'vote')
                  return h('span', { key: emp.id, className: 'aec-sealed', 'data-on': run ? '1' : '0' },
                    `${emp.name} · ${ballot ? '已提交（密封）' : run ? '评分中' : '待提交'}`)
                })))
        ) : null)
    }

    function PlansTab({ task }) {
      const cycles = task.cycles || []
      const withPlans = cycles.filter((cycle) => cycle.plans && Object.keys(cycle.plans).length)
      const [selectedCycle, setSelectedCycle] = useState(null)
      const chosen = withPlans.find((cycle) => cycle.cycle === selectedCycle) || withPlans[withPlans.length - 1]
      const history = []
      for (const cycle of cycles) {
        for (const proposal of cycle.proposals || []) {
          const plan = cycle.plans?.[proposal.id]
          if (plan) history.push({ cycle: cycle.cycle, proposalId: proposal.id, title: proposal.title, plan })
        }
      }
      if (!chosen) {
        return emptyState('执行计划尚未生成', task.status === 'PLANNING'
          ? '投票已结束，主持 Agent 正在为每个候选方案编写详细执行计划。'
          : '投票全部提交并锁定结果后，系统将为每个候选方案生成可查看、可追踪的执行计划。')
      }
      const items = (chosen.proposals || []).map((proposal) => ({ proposal, plan: chosen.plans?.[proposal.id] })).filter((item) => item.plan)
      const approvedId = task.decision?.cycle === chosen.cycle ? task.decision.proposalId : null
      const listBlock = (label, values) => values && values.length
        ? h('div', { className: 'aec-plan-section' },
          h('h4', null, label),
          h('ul', { className: 'aec-plan-list-ul' }, values.map((item, index) => h('li', { key: index }, typeof item === 'string' ? item : JSON.stringify(item)))))
        : null
      const block = (label, value) => value
        ? h('div', { className: 'aec-plan-section' }, h('h4', null, label), h('div', { className: 'aec-kv-v' }, value))
        : null
      return h('div', { className: 'aec-stack' },
        withPlans.length > 1 ? h('div', { className: 'aec-row aec-wrap' },
          h('span', { className: 'aec-muted' }, '计划版本'),
          withPlans.map((cycle) => h('button', {
            key: cycle.cycle, type: 'button', className: 'aec-chip', 'data-on': chosen.cycle === cycle.cycle ? '1' : '0',
            onClick: () => setSelectedCycle(cycle.cycle),
          }, `周期 ${cycle.cycle}（v${cycle.cycle}）`))) : null,
        task.decision ? h('div', { className: 'aec-banner info' },
          `老板审批：已批准「${task.decision.proposalTitle}」${task.decision.note ? `；意见：${task.decision.note}` : ''}（${fmtDateTime(task.decision.approvedAt)}）。AI 团队不会自动执行任何外部动作。`) : null,
        chosen.closed ? h('div', { className: 'aec-banner info' }, '该周期的计划已归档保留；新增讨论会在新周期重新生成方案与计划。') : null,
        h('div', { className: 'aec-plan-list' },
          items.map(({ proposal, plan }) => {
            const content = plan.content || {}
            return h('div', { key: proposal.id, className: 'aec-plan-card' },
              h('div', { className: 'aec-plan-title' },
                h('h3', { className: 'aec-proposal-title' }, proposal.title),
                h('div', { className: 'aec-row aec-wrap' },
                  approvedId === proposal.id ? h('span', { className: 'aec-badge', 'data-tone': 'success' }, '老板已批准') : null,
                  h('span', { className: 'aec-badge', 'data-tone': 'accent' }, `周期 ${chosen.cycle} · v${plan.version ?? chosen.cycle}`),
                  h('span', { className: 'aec-muted' }, `生成于 ${fmtDateTime(plan.createdAt)}`))),
              block('计划目标', content.goal),
              block('总体路径', content.approach),
              content.phases?.length ? h('div', { className: 'aec-plan-section' },
                h('h4', null, '实施阶段'),
                content.phases.map((phase, index) => h('div', { key: index, className: 'aec-phase' },
                  h('div', { className: 'aec-phase-head' },
                    h('strong', null, phase.name || `阶段 ${index + 1}`),
                    phase.duration ? h('span', { className: 'aec-muted' }, phase.duration) : null),
                  phase.tasks?.length ? h('ul', { className: 'aec-plan-list-ul' }, phase.tasks.map((taskItem, i) => h('li', { key: i }, taskItem))) : null,
                  phase.deliverables?.length ? h('div', { className: 'aec-muted' }, `可交付物：${phase.deliverables.join('；')}`) : null))) : null,
              content.team?.length ? h('div', { className: 'aec-plan-section' },
                h('h4', null, '团队与职责'),
                h('ul', { className: 'aec-plan-list-ul' }, content.team.map((member, index) => h('li', { key: index }, `${member.role}：${member.responsibility}`)))) : null,
              block('预算与资源假设', content.budget),
              content.milestones?.length ? h('div', { className: 'aec-plan-section' },
                h('h4', null, '里程碑与验收'),
                h('ul', { className: 'aec-plan-list-ul' }, content.milestones.map((milestone, index) => h('li', { key: index }, `${milestone.name}：${milestone.criteria}`)))) : null,
              content.risks?.length ? h('div', { className: 'aec-plan-section' },
                h('h4', null, '风险与缓解'),
                h('ul', { className: 'aec-plan-list-ul' }, content.risks.map((risk, index) => h('li', { key: index }, `${risk.risk} → ${risk.mitigation}`)))) : null,
              listBlock('关键指标（KPI）', content.kpis),
              listBlock('前置依赖', content.dependencies),
              listBlock('最终成功标准', content.successCriteria))
          })),
        history.length > 1 ? h('details', { className: 'aec-positions' },
          h('summary', null, `计划版本记录（${new Set(history.map((entry) => entry.cycle)).size} 个周期 · ${history.length} 份计划）`),
          history.map((entry, index) => h('div', { key: index, className: 'aec-pos-row' },
            h('span', null, `周期 ${entry.cycle} · v${entry.plan.version ?? entry.cycle}`),
            h('span', { className: 'aec-pos-text' }, entry.title),
            h('span', null, fmtDateTime(entry.plan.createdAt)))) ) : null)
    }

    function TaskView({ taskId, task, taskError, onBack, onTask, onTaskReload, refreshState }) {
      const [tab, setTab] = useState('roundtable')
      const [busy, setBusy] = useState('')
      const [actionError, setActionError] = useState('')
      const [noteText, setNoteText] = useState('')
      const [approveId, setApproveId] = useState('')
      const [approveNote, setApproveNote] = useState('')
      const [eventsOpen, setEventsOpen] = useState(false)
      const busyRef = useRef(false)
      const latest = task?.cycles?.length ? task.cycles[task.cycles.length - 1] : null
      const control = useCallback(async (action, extra = {}) => {
        if (!task) return false
        if (busyRef.current) return false
        busyRef.current = true
        setBusy(action)
        setActionError('')
        try {
          const data = await apiPost('/task/control', { taskId: task.id, action, ...extra })
          onTask(data.task)
          refreshState?.()
          return true
        } catch (cause) {
          setActionError(cause.message || String(cause))
          return false
        } finally {
          busyRef.current = false
          setBusy('')
        }
      }, [task, onTask, refreshState])
      if (!task || task.id !== taskId) {
        if (taskError) {
          return h('div', { className: 'aec-error-state' },
            h('h1', { className: 'aec-h1' }, '任务加载失败'),
            h('div', { className: 'aec-banner error' }, taskError),
            h('button', { type: 'button', className: 'aec-btn primary', onClick: onTaskReload }, '重试加载'))
        }
        return h('div', { className: 'aec-empty' }, h('strong', null, '正在加载任务…'), h('p', null, '请稍候'))
      }
      if (taskError) {
        // 保留旧数据的同时显示轮询错误，由下一次轮询自动清除
      }
      const active = isActiveStatus(task.status)
      const cycleProposals = latest?.proposals || []
      const rankedIds = (latest?.voteResult?.ranking || []).map((row) => row.proposalId)
      const orderedForApproval = [...cycleProposals].sort((a, b) => {
        const ra = rankedIds.indexOf(a.id)
        const rb = rankedIds.indexOf(b.id)
        return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb)
      })
      const approvalDefault = latest?.voteResult?.top || cycleProposals[0]?.id || ''
      const effectiveApproveId = cycleProposals.some((proposal) => proposal.id === approveId) ? approveId : approvalDefault
      const submitNote = async () => {
        const text = noteText.trim()
        if (!text) return
        const ok = await control('addRequirement', { text })
        if (ok) setNoteText('')
      }
      const pause = () => { void control('pause') }
      const resume = () => { void control('resume') }
      const retry = () => { void control('retry') }
      const cancel = () => {
        if (window.confirm('确定取消这个任务？已完成的记录会保留。')) void control('cancel')
      }
      const rediscuss = () => { void control('rediscuss') }
      const approve = async () => {
        if (!effectiveApproveId) return
        const ok = await control('approve', { proposalId: effectiveApproveId, note: approveNote })
        if (ok) setApproveNote('')
      }
      const activeRuns = Object.values(task.activeRuns || {})
      const failure = task.failure
      const failureEmp = failure?.employeeId ? (task.team || []).find((emp) => emp.id === failure.employeeId) : null
      return h('div', { className: 'aec-stack' },
        h('div', { className: 'aec-task-head' },
          h('div', { className: 'aec-row aec-wrap' },
            h('button', { type: 'button', className: 'aec-btn ghost small', onClick: onBack }, '← 任务列表'),
            h('h1', { className: 'aec-h1 aec-task-h1' }, task.title),
            h(StatusBadge, { status: task.status, label: task.statusLabel })),
          h('div', { className: 'aec-row aec-wrap aec-meta-row' },
            h('span', null, `创建 ${fmtDateTime(task.createdAt)}`),
            h('span', null, `团队 ${task.team.length} 人`),
            h('span', null, `讨论 ${task.currentRound || 0} / ${task.maxRounds} 轮`),
            h('span', null, `候选方案 ${cycleProposals.length} 个`),
            h('span', null, `消息 ${task.messages?.length || 0} 条`),
            task.discussionEndReason ? h('span', null, `讨论结束原因：${REASON_LABELS[task.discussionEndReason] || task.discussionEndReason}`) : null,
            task.pausedFrom ? h('span', null, `暂停断点：${stageLabel(task.pausedFrom)}`) : null)),
        h(StageFlow, { task }),
        actionError ? h('div', { className: 'aec-banner error', role: 'alert' }, actionError) : null,
        taskError ? h('div', { className: 'aec-banner warn' }, `状态刷新失败：${taskError}`) : null,
        failure ? h('div', { className: 'aec-banner error' },
          `任务失败于「${stageLabel(failure.stage)}」${failure.employeeId ? `（${failureEmp ? `${failureEmp.name} · ${failureEmp.role}` : failure.employeeId}）` : ''}`
          + (failure.attempts ? `，已尝试 ${failure.attempts} 次` : '') + `：${failure.message}`) : null,
        task.status === 'PAUSED' && task.pauseReason ? h('div', { className: 'aec-banner warn' }, task.pauseReason) : null,
        activeRuns.length ? h('div', { className: 'aec-active-line' }, h(IconSpinner), `正在运行：${activeRuns.map((run) => run.label).join(' · ')}`) : null,
        h('div', { className: 'aec-controls' },
          h('div', { className: 'aec-row aec-wrap' },
            active ? h('button', { type: 'button', className: 'aec-btn', disabled: busy === 'pause', onClick: pause }, busy === 'pause' ? '正在暂停…' : '暂停') : null,
            task.status === 'PAUSED' ? h('button', { type: 'button', className: 'aec-btn primary', disabled: busy === 'resume', onClick: resume }, busy === 'resume' ? '正在继续…' : '继续讨论') : null,
            task.status === 'FAILED' ? h('button', { type: 'button', className: 'aec-btn primary', disabled: busy === 'retry', onClick: retry }, busy === 'retry' ? '正在重试…' : '从断点重试') : null,
            task.status === 'PENDING_APPROVAL' || task.status === 'APPROVED'
              ? h('button', { type: 'button', className: 'aec-btn', disabled: busy === 'rediscuss', onClick: rediscuss }, busy === 'rediscuss' ? '正在重新讨论…' : '重新讨论')
              : null,
            !['APPROVED', 'CANCELLED'].includes(task.status)
              ? h('button', { type: 'button', className: 'aec-btn danger', disabled: busy === 'cancel', onClick: cancel }, '取消任务')
              : null),
          !['APPROVED', 'CANCELLED'].includes(task.status)
            ? h('div', { className: 'aec-note-form' },
              h('input', {
                className: 'aec-input', value: noteText, 'aria-label': '追加老板补充要求',
                onChange: (e) => setNoteText(e.target.value),
                placeholder: '追加老板补充要求：讨论中会进入下一轮；方案/投票/计划阶段会开启新讨论轮次；等待审批时会重新讨论',
                onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); void submitNote() } },
              }),
              h('button', { type: 'button', className: 'aec-btn', disabled: busy === 'addRequirement' || !noteText.trim(), onClick: () => void submitNote() }, busy === 'addRequirement' ? '提交中…' : '追加要求'))
            : null),
        task.status === 'PENDING_APPROVAL' ? h('div', { className: 'aec-approval' },
          h('div', { className: 'aec-approval-head' },
            h('h2', { className: 'aec-h2' }, '最终决策 · 等待老板审批'),
            h('span', { className: 'aec-muted' }, 'AI 团队只负责分析与制定计划，最终决策权属于老板。')),
          h('div', { className: 'aec-approval-body' },
            h('div', { className: 'aec-field' },
              h('label', { className: 'aec-label', htmlFor: 'aec-approve-select' }, '选择要批准的方案（默认第一名）'),
              h('select', {
                id: 'aec-approve-select', className: 'aec-select', value: effectiveApproveId,
                onChange: (e) => setApproveId(e.target.value),
              }, orderedForApproval.map((proposal) => {
                const row = latest?.voteResult?.ranking?.find((item) => item.proposalId === proposal.id)
                return h('option', { key: proposal.id, value: proposal.id },
                  `${row ? `#${row.rank} · ${formatScore(row.total)} 分 · ` : ''}${proposal.title}`)
              }))),
            h('div', { className: 'aec-field' },
              h('label', { className: 'aec-label', htmlFor: 'aec-approve-note' }, '审批意见（可选）'),
              h('input', { id: 'aec-approve-note', className: 'aec-input', value: approveNote, onChange: (e) => setApproveNote(e.target.value), placeholder: '例如：按第一名推进，先控制预算在 10 万元以内' })),
            h('button', { type: 'button', className: 'aec-btn primary', disabled: busy === 'approve' || !orderedForApproval.length, onClick: () => void approve() }, busy === 'approve' ? '正在批准…' : '批准所选方案并定案'))) : null,
        task.status === 'APPROVED' && task.decision ? h('div', { className: 'aec-banner info' },
          `老板审批：已批准「${task.decision.proposalTitle}」${task.decision.rank ? `（排名第 ${task.decision.rank}）` : ''}`
          + `${task.decision.note ? `；意见：${task.decision.note}` : ''}（${fmtDateTime(task.decision.approvedAt)}）。AI 团队不会自动执行任何外部动作。`) : null,
        h('div', { className: 'aec-tabs', role: 'tablist' },
          [['roundtable', `圆桌讨论（${task.messages?.length || 0}）`], ['proposals', `方案与投票（${cycleProposals.length}）`], ['plans', '执行计划']].map(([key, label]) =>
            h('button', {
              key, type: 'button', role: 'tab', className: 'aec-tab', 'aria-selected': tab === key, 'data-active': tab === key ? '1' : '0',
              onClick: () => setTab(key),
            }, label))),
        tab === 'roundtable' ? h(RoundtableTab, { task }) : tab === 'proposals' ? h(ProposalsTab, { task }) : h(PlansTab, { task }),
        h('details', {
          className: 'aec-events', open: eventsOpen,
          onToggle: (event) => { const open = event.currentTarget.open; if (open !== eventsOpen) setEventsOpen(open) },
        },
          h('summary', null, `任务事件记录（${task.events?.length || 0}）`),
          h('div', { className: 'aec-event-list' },
            (task.events || []).slice(-50).reverse().map((event, index) => h('div', { key: index, className: 'aec-event-row' },
              h('span', { className: 'aec-muted' }, fmtDateTime(event.at)),
              h('span', { className: 'aec-event-type' }, EVENT_LABELS[event.type] || event.type),
              h('span', null, event.text))))),
        h('details', { className: 'aec-events' },
          h('summary', null, `Agent 运行记录（${task.agentRuns?.length || 0}）与审批历史`),
          h('div', { className: 'aec-event-list' },
            (task.agentRuns || []).slice(-80).reverse().map((run, index) => h('div', { key: index, className: 'aec-event-row' },
              h('span', { className: 'aec-muted' }, fmtDateTime(run.startedAt)),
              h('span', { className: 'aec-event-type' }, run.kind),
              h('span', null, `${run.employeeId ? employeeName(task, run.employeeId) : '决策记录员'}${run.round != null ? ` · 第 ${run.round} 轮` : ''} · 尝试 ${run.attempt}${run.ok ? '' : ` · ${run.error || '失败'}`}`),
              run.sessionId ? h('span', { className: 'aec-muted' }, `会话 ${run.sessionId}`) : null))),
          (task.approvalHistory || []).length
            ? h('div', { className: 'aec-event-list', style: { marginTop: '8px' } },
              task.approvalHistory.map((item, index) => h('div', { key: index, className: 'aec-event-row' },
                h('span', { className: 'aec-muted' }, fmtDateTime(item.approvedAt)),
                h('span', { className: 'aec-event-type' }, item.action === 'superseded' ? '审批失效' : '审批'),
                h('span', null, `${item.proposalTitle}${item.note ? ` · ${item.note}` : ''}`))))
            : null))
    }

    function Panel() {
      const [state, setState] = useState(null)
      const [stateError, setStateError] = useState('')
      const [loading, setLoading] = useState(true)
      const [view, setView] = useState('dashboard')
      const [taskId, setTaskId] = useState('')
      const [task, setTask] = useState(null)
      const [taskError, setTaskError] = useState('')
      const stateBusy = useRef(false)

      const refreshState = useCallback(async (silent) => {
        if (stateBusy.current) return
        stateBusy.current = true
        if (!silent) setLoading(true)
        try {
          const data = await apiGet('/state')
          setState(data)
          setStateError('')
        } catch (cause) {
          setStateError(cause.message || String(cause))
        } finally {
          stateBusy.current = false
          if (!silent) setLoading(false)
        }
      }, [])

      const refreshTask = useCallback(async (id) => {
        if (!id) return
        try {
          const data = await apiGet(`/task?id=${encodeURIComponent(id)}`)
          setTask(data.task)
          setTaskError('')
        } catch (cause) {
          setTaskError(cause.message || String(cause))
        }
      }, [])

      useEffect(() => { void refreshState() }, [refreshState])
      useEffect(() => {
        const timer = setInterval(() => {
          if (document.visibilityState === 'visible') void refreshState(true)
        }, 3000)
        return () => clearInterval(timer)
      }, [refreshState])
      useEffect(() => {
        if (view !== 'task' || !taskId) return undefined
        let stopped = false
        let timer = null
        const tick = async () => {
          if (stopped) return
          let delay = 1500
          if (document.visibilityState === 'visible') {
            try {
              const data = await apiGet(`/task?id=${encodeURIComponent(taskId)}`)
              if (!stopped) {
                setTask(data.task)
                setTaskError('')
                if (!isActiveStatus(data.task.status)) delay = 6000
              }
            } catch (cause) {
              if (!stopped) setTaskError(cause.message || String(cause))
              delay = 4000
            }
          }
          if (!stopped) timer = setTimeout(() => { void tick() }, delay)
        }
        void tick()
        return () => { stopped = true; if (timer) clearTimeout(timer) }
      }, [view, taskId])

      const openTask = useCallback((id) => {
        setTaskId(id)
        setTask(null)
        setTaskError('')
        setView('task')
      }, [])

      const onCreated = useCallback((id, createdTask) => {
        refreshState(true)
        setTaskId(id)
        setTask(createdTask || null)
        setView('task')
        void refreshTask(id)
      }, [refreshState, refreshTask])

      const nav = (next) => { setView(next) }

      if (loading && !state) {
        return h('div', { className: 'aec-root' }, h('div', { className: 'aec-empty' }, h('strong', null, '正在加载 AI Employee Council…')))
      }
      if (!state) {
        return h('div', { className: 'aec-root' },
          h('div', { className: 'aec-error-state' },
            h('h1', { className: 'aec-h1' }, 'AI Employee Council 加载失败'),
            h('div', { className: 'aec-banner error' }, stateError || '无法连接 Host 接口'),
            h('button', { type: 'button', className: 'aec-btn primary', onClick: () => void refreshState() }, '重试')))
      }
      return h('div', { className: 'aec-root' },
        h('div', { className: 'aec-topbar' },
          h('div', { className: 'aec-brand' },
            h('span', { className: 'aec-brand-mark' }, h(IconRoundtable, { size: 17 })),
            'AI Employee Council'),
          h('div', { className: 'aec-nav' },
            h('button', { type: 'button', className: 'aec-nav-btn', 'data-active': view === 'dashboard' || view === 'create' ? '1' : '0', onClick: () => nav('dashboard') }, '工作台'),
            h('button', { type: 'button', className: 'aec-nav-btn', 'data-active': view === 'employees' ? '1' : '0', onClick: () => nav('employees') }, '员工')),
          h('div', { className: 'aec-topbar-right' },
            state.defaultModel ? h('span', null, `默认模型：${state.defaultModel.provider}/${state.defaultModel.model}`) : h('span', null, '未检测到默认模型'),
            h('button', { type: 'button', className: 'aec-link', onClick: () => void refreshState(true) }, '刷新'))),
        stateError ? h('div', { className: 'aec-banner error', style: { marginBottom: '12px' } }, `状态刷新失败：${stateError}`) : null,
        view === 'dashboard' ? h(Dashboard, {
          state, onOpenTask: openTask, onNewTask: () => nav('create'), onOpenEmployees: () => nav('employees'),
        }) : view === 'employees' ? h(EmployeesPage, { state, onReload: () => refreshState(true) })
          : view === 'create' ? h(TaskCreate, { state, onCreated, onCancel: () => nav('dashboard') })
            : h(TaskView, {
              key: taskId, taskId, task, taskError,
              onBack: () => nav('dashboard'),
              onTask: setTask,
              onTaskReload: () => void refreshTask(taskId),
              refreshState: () => refreshState(true),
            }))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => {
          if (document.getElementById(STYLE_ID)) return undefined
          const element = document.createElement('style')
          element.id = STYLE_ID
          element.textContent = STYLES
          document.head.appendChild(element)
          return () => element.remove()
        }, 'aec-style')

        ctx.slots.inject('sidebar.panellist', () => {
          const offRow = ctx.slots.register({
            name: 'sidebar.panellist',
            id: PANEL_ID,
            order: 46,
            label: () => 'AI Employee Council',
          }, IconRoundtable)
          const offPanel = ctx.slots.register({
            name: 'main',
            key: PANEL_ID,
          }, Panel)
          return () => {
            offPanel()
            offRow()
          }
        })

        return () => {}
      },
    }
  },
})
