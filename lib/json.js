/**
 * author ：m18cn
 * 更改时间：2026-12-16 12:40:00
 * 更新·新增：新建；从模型输出中宽容提取 JSON 对象
 * return：parseJsonObject / clampText
 */

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function tryParse(text) {
  const attempts = [text]
  // 常见小毛病：Markdown 尾部逗号。只做一次保守清理，不猜测语义。
  if (/,\s*[}\]]/.test(text)) attempts.push(text.replace(/,\s*([}\]])/g, '$1'))
  for (const attempt of attempts) {
    try {
      const parsed = JSON.parse(attempt)
      if (isPlainObject(parsed)) return parsed
    } catch {
      // 继续尝试下一种
    }
  }
  return undefined
}

function matchBrace(source, start) {
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

export function parseJsonObject(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('模型输出为空')
  const source = raw.replace(/^\uFEFF/, '').trim()

  const direct = tryParse(source)
  if (direct !== undefined) return direct

  const candidates = []
  const fence = /```(?:json|JSON)?\s*([\s\S]*?)```/g
  let match
  while ((match = fence.exec(source))) {
    const body = match[1].trim()
    if (body) candidates.push(body)
  }
  for (const candidate of candidates) {
    const parsed = tryParse(candidate)
    if (parsed !== undefined) return parsed
  }

  // 文本中夹杂解释时，从每个 `{` 尝试平衡括号截取（嵌套对象优先解析失败后继续向后找）。
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] !== '{') continue
    const end = matchBrace(source, i)
    if (end === -1) continue
    const parsed = tryParse(source.slice(i, end + 1))
    if (parsed !== undefined) return parsed
  }
  throw new Error('模型输出不是合法的 JSON 对象')
}

export function clampText(value, limit) {
  const text = typeof value === 'string' ? value : value == null ? '' : String(value)
  if (!Number.isFinite(limit) || text.length <= limit) return text
  return `${text.slice(0, Math.max(0, limit - 1))}…`
}
