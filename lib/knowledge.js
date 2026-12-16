/**
 * author ：m18cn
 * 更改时间：2026-12-16 12:40:00
 * 更新·新增：新建；加载 rules/AGENTS.md 与 skills/<id>/SKILL.md
 * return：loadKnowledge
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const FALLBACK_RULES = [
  'Employees must think independently and must distinguish facts, assumptions and speculation.',
  'Employees must not fabricate data, citations, sources or other employees positions; views must be evidence-based.',
  'Employees may challenge, oppose and revise their positions, and must state uncertainty when evidence is insufficient.',
  'The boss has final approval and authorization authority; no execution, publishing or spending is allowed without explicit approval.',
  'Every employee must be an independent Agent with its own role and persona.',
  'Every new customer request enters the discussion workflow; independent analysis comes before public discussion.',
  'Employees must communicate with each other, reference real messages, respond to challenges addressed to them, and may change or retain opinions with a reason.',
  'The team must produce at least two substantive proposals and every employee votes independently on frozen proposals.',
  'The boss has final approval authority; no implementation or external action is allowed without explicit boss approval.',
].join('\n')

function splitFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (!match) return { meta: {}, body: raw.trim() }
  const meta = {}
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/)
    if (!kv) continue
    meta[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '')
  }
  return { meta, body: raw.slice(match[0].length).trim() }
}

function versionOf(text) {
  return createHash('sha256').update(text).digest('hex').slice(0, 16)
}

export function loadKnowledge(rootDir) {
  const rulesPath = join(rootDir, 'rules', 'AGENTS.md')
  let rules = FALLBACK_RULES
  if (existsSync(rulesPath)) {
    const text = readFileSync(rulesPath, 'utf8').trim()
    if (text) rules = text
  }
  const rulesVersion = versionOf(rules)

  const skillsDir = join(rootDir, 'skills')
  const skills = []
  if (existsSync(skillsDir)) {
    for (const name of readdirSync(skillsDir).sort()) {
      const dir = join(skillsDir, name)
      const file = join(dir, 'SKILL.md')
      try {
        if (!statSync(dir).isDirectory() || !existsSync(file)) continue
      } catch {
        continue
      }
      const raw = readFileSync(file, 'utf8')
      const { meta, body } = splitFrontmatter(raw)
      const id = name
      skills.push({
        id,
        name: meta.name || id,
        title: meta.description ? meta.description.split(/[:：]/)[0] : id,
        description: meta.description || '',
        content: body,
        version: versionOf(raw),
      })
    }
  }

  const skillMap = new Map(skills.map((skill) => [skill.id, skill]))
  return { rules, rulesVersion, skills, skillMap }
}

export function skillsFor(employee, knowledge) {
  const ids = Array.isArray(employee?.skills) ? employee.skills : []
  return ids.map((id) => knowledge.skillMap.get(id)).filter(Boolean)
}
