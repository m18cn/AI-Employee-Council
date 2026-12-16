import React from 'react'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './plugin.css'
import App from './App.jsx'
import { AppProvider } from './state/AppContext.jsx'

const PANEL_ID = 'ai-employee-council'
const STYLE_ID = 'ai-employee-council-style'
// Replaced by scripts/build-plugin.mjs with the compiled plugin CSS.
const CSS_TEXT = '__AEC_PLUGIN_CSS_TEXT__'

function CouncilPanel() {
  return React.createElement(
    'div',
    { className: 'aec-embed-root', style: { height: '100%', minHeight: 0, width: '100%' } },
    React.createElement(AppProvider, { embedded: true }, React.createElement(App)),
  )
}

function CouncilIcon(props) {
  const size = props?.size || 18
  const strokeWidth = props?.strokeWidth || 1.8
  const common = {
    cx: 12,
    cy: 12,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth,
  }
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true',
    },
    React.createElement('circle', { ...common, r: 8.5 }),
    React.createElement('circle', { ...common, r: 3.2 }),
    React.createElement('circle', { ...common, cx: 12, cy: 5.2, r: 1.25, fill: 'currentColor', stroke: 'none' }),
    React.createElement('circle', { ...common, cx: 18.8, cy: 12, r: 1.25, fill: 'currentColor', stroke: 'none' }),
    React.createElement('circle', { ...common, cx: 12, cy: 18.8, r: 1.25, fill: 'currentColor', stroke: 'none' }),
    React.createElement('circle', { ...common, cx: 5.2, cy: 12, r: 1.25, fill: 'currentColor', stroke: 'none' }),
  )
}

export const inject = ['slots']

export function apply(ctx) {
  ctx.effect(() => {
    const existing = document.getElementById(STYLE_ID)
    if (existing) existing.remove()
    const element = document.createElement('style')
    element.id = STYLE_ID
    element.textContent = CSS_TEXT
    document.head.appendChild(element)
    return () => element.remove()
  }, 'ai-employee-council/style')

  ctx.slots.inject('sidebar.panellist', () => {
    const offRow = ctx.slots.register(
      {
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 46,
        label: () => 'AI Employee Council',
      },
      CouncilIcon,
    )
    const offPanel = ctx.slots.register({ name: 'main', key: PANEL_ID }, CouncilPanel)
    return () => {
      offPanel()
      offRow()
    }
  })

  return () => {}
}
