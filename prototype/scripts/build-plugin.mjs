import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import postcss from 'postcss'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const outDir = join(root, 'dist-plugin')
const output = resolve(root, '..', 'client.js')

function flattenLayers(css) {
  const root = postcss.parse(css)
  for (let index = 0; index < 64; index += 1) {
    let found = false
    root.walkAtRules('layer', (rule) => {
      if (found) return false
      found = true
      if (rule.nodes?.length) {
        rule.replaceWith(...rule.nodes.map((node) => node.clone()))
      } else {
        rule.remove()
      }
      return false
    })
    if (!found) return root.toString()
  }
  throw new Error('CSS @layer 嵌套过深，无法展平')
}

function walk(dir) {
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...walk(full))
    else files.push(full)
  }
  return files
}

rmSync(outDir, { recursive: true, force: true })

await build({
  configFile: false,
  root,
  base: './',
  publicDir: false,
  plugins: [react(), tailwindcss()],
  build: {
    outDir,
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    lib: {
      entry: resolve(root, 'src/plugin-entry.jsx'),
      formats: ['cjs'],
      fileName: () => 'plugin.cjs',
    },
    rollupOptions: {
      external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'],
      output: {
        exports: 'named',
      },
    },
  },
})

const files = walk(outDir)
const jsFile = files.find((file) => file.endsWith('.cjs') || file.endsWith('.js'))
const cssFile = files.find((file) => file.endsWith('.css'))
if (!jsFile) throw new Error('插件构建未生成 JS 产物')
if (!cssFile) throw new Error('插件构建未生成 CSS 产物')

let code = readFileSync(jsFile, 'utf8')
const rawCss = readFileSync(cssFile, 'utf8')
const css = flattenLayers(rawCss)
writeFileSync(cssFile, css)
const marker = '__AEC_PLUGIN_CSS_TEXT__'
if (!code.includes(marker)) throw new Error('插件 JS 中未找到 CSS 占位符')
if (/url\((?!["']?data:)/.test(css)) {
  throw new Error('插件 CSS 仍引用了外部资源，请检查字体/图片是否内联失败')
}
// 占位符在打包结果中是完整的 JS 字符串字面量（模板字符串/单双引号均可能）。
// 必须连同引号一起替换为 JSON 字符串，否则 CSS 文本会多出首尾引号而整份失效。
const placeholderLiteral = /(["'`])__AEC_PLUGIN_CSS_TEXT__\1/
if (!placeholderLiteral.test(code)) throw new Error('插件 JS 中未找到完整的 CSS 字符串字面量')
code = code.replace(placeholderLiteral, () => JSON.stringify(css))
if (/["'`]__AEC_PLUGIN_CSS_TEXT__["'`]/.test(code)) throw new Error('CSS 占位符替换不完整')

const wrapped = `window.__ModuleLoader__.load({id:'@local/ai-employee-council',factory:function(require){var module={exports:{}};var exports=module.exports;Object.defineProperty(exports,Symbol.toStringTag,{value:'Module'});\n${code}\nreturn module.exports;}});\n`
new Function(wrapped)
writeFileSync(output, wrapped)
console.log(`built client.js (${Buffer.byteLength(wrapped)} bytes) from prototype`)
