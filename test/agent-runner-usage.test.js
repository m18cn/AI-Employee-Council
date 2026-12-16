import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAgentDriver } from '../lib/agent-runner.js'

test('agent-runner 从会话事件采集真实 token usage，并返回实际模型路由', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'aec-runner-test-'))
  try {
    const session = {
      ownEvents: () => [
        { type: 'assistant/message', data: { usage: { inputTokens: 12, outputTokens: 4, totalTokens: 16, cacheReadTokens: 2, reasoningTokens: 3 } } },
        { type: 'assistant/message', data: { usage: { inputTokens: 5, outputTokens: 1, totalTokens: 6 } } },
      ],
      requestHeader: () => ({ config: { provider: 'actual-provider', model: 'actual-model', reasoningEffort: 'high' } }),
      deriveMessages: () => [{ role: 'assistant', content: [{ type: 'text', text: '{"ok":true}' }] }],
    }
    const agent = {
      id: 'session-runner-test',
      ctx: { on: () => () => {} },
      followup: () => {},
      whenIdle: async () => {},
      cancel: () => {},
      session,
    }
    const ctx = {
      get(name) {
        if (name === 'agents') {
          return { create: async () => ({ agent, dispose: async () => {} }) }
        }
        if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'default-provider', model: 'default-model' }) }
        return undefined
      },
    }
    const driver = createAgentDriver(ctx, { dataDir, logger: { warn() {}, error() {} } })
    let created = null
    const result = await driver.run({
      systemPrompt: 'system', userPrompt: 'user', signal: new AbortController().signal,
      timeoutMs: 1000, onAgentCreated: (info) => { created = info },
    })
    assert.equal(result.text, '{"ok":true}')
    assert.deepEqual(result.usage, {
      inputTokens: 17, outputTokens: 5, totalTokens: 22,
      cacheReadTokens: 2, cacheWriteTokens: 0, reasoningTokens: 3,
    })
    assert.deepEqual(result.model, { provider: 'actual-provider', model: 'actual-model', reasoningEffort: 'high' })
    assert.equal(created.sessionId, 'session-runner-test')
    assert.equal(created.provider, 'default-provider')
    assert.equal(created.model, 'default-model')
  } finally {
    rmSync(dataDir, { recursive: true, force: true })
  }
})
