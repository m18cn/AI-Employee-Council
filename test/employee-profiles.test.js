import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { loadKnowledge } from '../lib/knowledge.js'
import { employeeSystemPrompt } from '../lib/prompts.js'
import {
  composeEmployeeRules, roleTemplateFor, ROLE_TEMPLATE_LIBRARY_VERSION,
} from '../lib/role-templates.js'
import { createStore } from '../lib/store.js'
import { createWorkflow } from '../lib/workflow.js'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

function makeProfileEnv() {
  const dir = mkdtempSync(join(tmpdir(), 'aec-profile-test-'))
  const knowledge = loadKnowledge(ROOT)
  const store = createStore(dir, { allowedSkills: new Set(knowledge.skills.map((skill) => skill.id)) })
  const workflow = createWorkflow({
    store,
    driver: { async run() { throw new Error('autoStart=false should not run agents') } },
    knowledge,
    config: {},
  })
  return {
    dir, knowledge, store, workflow,
    async cleanup() {
      await workflow.shutdown()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

test('员工行为差异：不同岗位注入不同核心问题，同时共享公司通用规范', async () => {
  const env = makeProfileEnv()
  const employees = env.store.listEmployees()
  try {
    const byId = new Map(employees.map((employee) => [employee.id, employee]))
    const focus = [
      ['emp-alex', '用户为什么需要这个产品？'],
      ['emp-emma', '这个方案能否可靠地实现？'],
      ['emp-david', '这个生意能不能赚钱，能不能持续？'],
      ['emp-sophia', '用户从哪里来，产品如何获得市场？'],
      ['emp-fact-checker', '这些结论有证据吗，证据可信到什么程度？'],
      ['emp-devil-advocate', '这个方案会怎么失败，替代路径是什么？'],
    ]
    const prompts = new Map(focus.map(([id]) => [id, employeeSystemPrompt(byId.get(id), env.knowledge)]))
    const roleTemplates = new Set()
    const personalRules = new Set()
    for (const [id, coreQuestion] of focus) {
      const employee = byId.get(id)
      const prompt = prompts.get(id)
      const template = roleTemplateFor(employee)
      roleTemplates.add(template.content)
      personalRules.add(employee.agentsMd)
      assert.ok(prompt.includes('## 公司通用行为规范'))
      assert.ok(prompt.includes('## 岗位专属行为规范'))
      assert.ok(prompt.includes('## 员工个人行为规范'))
      assert.ok(prompt.includes(env.knowledge.rules), `${id} 应注入公司通用规范`)
      assert.ok(prompt.includes('必须独立思考'), '公司通用规范应包含基础行为要求')
      assert.ok(prompt.includes(coreQuestion), `${id} 应注入自己的岗位核心问题`)
      assert.ok(prompt.includes(employee.agentsMd), `${id} 应注入独立的个人行为规范`)
      for (const [otherId, otherQuestion] of focus) {
        if (otherId !== id) assert.ok(!prompt.includes(otherQuestion), `${id} 不应注入 ${otherId} 的核心问题`)
      }
    }
    assert.equal(roleTemplates.size, focus.length, '6 个岗位应生成不同的岗位模板')
    assert.equal(personalRules.size, focus.length, '6 名员工应保留不同的个人规范')
  } finally {
    await env.cleanup()
  }
})

test('岗位模板可被老板覆盖，未覆盖时由 Host 运行时生成', async () => {
  const env = makeProfileEnv()
  try {
    const alex = env.store.listEmployees().find((employee) => employee.id === 'emp-alex')
    const builtin = roleTemplateFor(alex)
    assert.equal(builtin.source, 'library')
    assert.equal(builtin.title, '产品经理')
    assert.equal(builtin.libraryVersion, ROLE_TEMPLATE_LIBRARY_VERSION)

    const custom = '核心问题：这个需求是否值得现在投入？\n- 自定义岗位重点：先验证高频场景。'
    const saved = env.store.saveEmployee({ ...alex, roleTemplate: custom })
    assert.equal(saved.roleTemplate, custom)
    assert.equal(roleTemplateFor(saved).source, 'employee-override')
    assert.equal(roleTemplateFor(saved).content, custom)
    assert.ok(env.store.employeeVersionHistory(saved.id).diffs.at(-1).changes.some((change) => change.field === 'roleTemplate'))

    const created = env.workflow.createTask({
      requirement: '验证岗位模板覆盖', employeeIds: ['emp-alex', 'emp-emma'], autoStart: false, maxRounds: 1,
    })
    const frozen = created.snapshot.employees.find((employee) => employee.id === 'emp-alex')
    assert.equal(frozen.roleTemplateSource, 'employee-override')
    assert.equal(frozen.roleTemplate, custom)
    const prompt = employeeSystemPrompt(created.team.find((employee) => employee.id === 'emp-alex'), env.knowledge, created)
    assert.ok(prompt.includes(custom))
  } finally {
    await env.cleanup()
  }
})

test('任务快照保存公司规范、岗位模板、个人规范与完整生效文本', async () => {
  const env = makeProfileEnv()
  try {
    const created = env.workflow.createTask({
      requirement: '验证三层行为规范快照', employeeIds: ['emp-alex', 'emp-emma'], autoStart: false, maxRounds: 1,
    })
    assert.equal(created.snapshot.roleTemplateLibraryVersion, ROLE_TEMPLATE_LIBRARY_VERSION)
    for (const snapshotEmployee of created.snapshot.employees) {
      assert.ok(snapshotEmployee.roleTemplate)
      assert.ok(snapshotEmployee.roleTemplateTitle)
      assert.ok(snapshotEmployee.personalRules)
      assert.ok(snapshotEmployee.effectiveRules.includes('## 公司通用行为规范'))
      assert.ok(snapshotEmployee.effectiveRules.includes('## 岗位专属行为规范'))
      assert.ok(snapshotEmployee.effectiveRules.includes('## 员工个人行为规范'))
      assert.ok(snapshotEmployee.effectiveRules.includes(env.knowledge.rules))
      assert.ok(snapshotEmployee.effectiveRules.includes(snapshotEmployee.roleTemplate))
      assert.ok(snapshotEmployee.effectiveRules.includes(snapshotEmployee.personalRules))
    }

    const originalRules = env.knowledge.rules
    const alexFrozen = created.snapshot.employees.find((employee) => employee.id === 'emp-alex')
    const alex = created.team.find((employee) => employee.id === 'emp-alex')
    env.knowledge.rules = 'MUTATED_RULES_AFTER_SNAPSHOT'
    alex.agentsMd = 'MUTATED_PERSONAL_AFTER_SNAPSHOT'
    alex.roleTemplate = 'MUTATED_ROLE_AFTER_SNAPSHOT'
    const prompt = employeeSystemPrompt(alex, env.knowledge, created)
    assert.ok(prompt.includes(originalRules))
    assert.ok(prompt.includes(alexFrozen.roleTemplate))
    assert.ok(prompt.includes(alexFrozen.personalRules))
    assert.ok(!prompt.includes('MUTATED_RULES_AFTER_SNAPSHOT'))
    assert.ok(!prompt.includes('MUTATED_PERSONAL_AFTER_SNAPSHOT'))
    assert.ok(!prompt.includes('MUTATED_ROLE_AFTER_SNAPSHOT'))
  } finally {
    await env.cleanup()
  }
})

test('composeEmployeeRules 只组合三层规范，不包含已确认经验', () => {
  const composed = composeEmployeeRules({
    companyRules: 'COMPANY',
    roleTemplate: 'ROLE',
    personalRules: 'PERSONAL',
  })
  assert.ok(composed.includes('## 公司通用行为规范'))
  assert.ok(composed.includes('COMPANY'))
  assert.ok(composed.includes('## 岗位专属行为规范'))
  assert.ok(composed.includes('ROLE'))
  assert.ok(composed.includes('## 员工个人行为规范'))
  assert.ok(composed.includes('PERSONAL'))
  assert.ok(!composed.includes('已复盘确认的经验'))
})
