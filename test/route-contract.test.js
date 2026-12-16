import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SOURCE_DIR = join(ROOT, 'prototype', 'src')

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return /\.(js|jsx)$/.test(name) ? [full] : []
  })
}

function backendRoutes() {
  const source = readFileSync(join(ROOT, 'index.js'), 'utf8')
  const routes = new Map()
  for (const match of source.matchAll(/register\((?:(?:'([A-Z]+)')|null),\s*'([^']+)'/g)) {
    const method = match[1] || null
    const path = match[2]
    if (!routes.has(path)) routes.set(path, new Set())
    if (!method) {
      routes.get(path).add('GET')
      routes.get(path).add('POST')
    } else {
      routes.get(path).add(method)
    }
  }
  return routes
}

test('前端所有 apiGet/apiPost 字面量路径都有对应 Host 路由', () => {
  const routes = backendRoutes()
  const missing = []
  for (const file of sourceFiles(SOURCE_DIR)) {
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(/api(Get|Post)\(\s*[`'"]([^`'"]+)[`'"]/g)) {
      const method = match[1] === 'Get' ? 'GET' : 'POST'
      const path = match[2].split('?')[0]
      const allowed = routes.get(path)
      if (!allowed || !allowed.has(method)) {
        missing.push(`${relative(ROOT, file)}: ${method} ${path}`)
      }
    }
  }
  assert.deepEqual(missing, [], `发现前端调用了未注册的 Host 路由：\n${missing.join('\n')}`)
})
