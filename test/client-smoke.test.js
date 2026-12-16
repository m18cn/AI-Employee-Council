import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

test('client 模块注册侧栏入口与主面板并正确清理', () => {
  const source = readFileSync(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8')
  let entry = null
  const appended = []
  const previousWindow = globalThis.window
  const previousDocument = globalThis.document
  globalThis.window = { __ModuleLoader__: { load(value) { entry = value } } }
  globalThis.document = {
    getElementById: () => null,
    createElement: () => ({ id: '', textContent: '', remove() {} }),
    head: { appendChild: (element) => appended.push(element) },
  }
  new Function(source)()
  assert.ok(entry, '应调用 __ModuleLoader__.load')
  assert.equal(entry.id, '@local/ai-employee-council')

  const requireFromPrototype = createRequire(new URL('../prototype/package.json', import.meta.url))
  const fakeReact = requireFromPrototype('react')
  const jsxRuntime = requireFromPrototype('react/jsx-runtime')
  const plugin = entry.factory((name) => {
    if (name === 'react') return fakeReact
    if (name === 'react/jsx-runtime') return jsxRuntime
    throw new Error(`unexpected require: ${name}`)
  })
  assert.equal(typeof plugin.apply, 'function')
  const registrations = []
  const disposers = []
  const ctx = {
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    slots: {
      inject(name, callback) {
        assert.equal(name, 'sidebar.panellist')
        const dispose = callback()
        if (typeof dispose === 'function') disposers.push(dispose)
        return dispose
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
  }
  try {
    plugin.apply(ctx)
  } finally {
    globalThis.window = previousWindow
    globalThis.document = previousDocument
  }
  assert.equal(registrations.length, 2)
  assert.equal(registrations[0].options.name, 'sidebar.panellist')
  assert.equal(registrations[0].options.id, 'ai-employee-council')
  assert.equal(typeof registrations[0].options.label, 'function')
  assert.equal(registrations[0].options.label(), 'AI Employee Council')
  assert.equal(typeof registrations[0].component, 'function')
  assert.equal(registrations[1].options.name, 'main')
  assert.equal(registrations[1].options.key, 'ai-employee-council')
  assert.equal(typeof registrations[1].component, 'function')
  assert.equal(appended.length, 1)
  const injectedCss = appended[0].textContent
  assert.ok(injectedCss.includes('.aec-app'))
  assert.ok(!injectedCss.includes('__AEC_PLUGIN_CSS_TEXT__'))
  assert.ok(!/^["']/.test(injectedCss.trimStart()), '注入的 CSS 不得以多余引号开头')
  assert.ok(injectedCss.includes('@font-face'), '注入的 CSS 应包含内联字体定义')
  const postcss = requireFromPrototype('postcss')
  const cssRoot = postcss.parse(injectedCss)
  let ruleCount = 0
  cssRoot.walkRules(() => { ruleCount += 1 })
  assert.ok(ruleCount > 100, `注入的 CSS 应可解析且包含完整规则（实际 ${ruleCount} 条）`)
  for (const dispose of disposers) dispose()
})
