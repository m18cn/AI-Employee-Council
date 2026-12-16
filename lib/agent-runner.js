/**
 * author ：m18cn
 * 更改时间：2026-12-16 12:40:00
 * 更新·新增：新建；通过 ctx.agents.create() 创建独立员工 Agent 并收集回复
 * return：createAgentDriver
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

function abortError() {
  const error = new Error('运行被中止')
  error.name = 'AbortError'
  return error
}

function errorText(error) {
  if (!error) return '未知错误'
  return typeof error.message === 'string' && error.message ? error.message : String(error)
}

function lastAssistantText(session) {
  let messages = []
  try {
    messages = session?.deriveMessages?.() || []
  } catch {
    messages = []
  }
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message?.role !== 'assistant') continue
    const blocks = Array.isArray(message.content) ? message.content : []
    const text = blocks.filter((block) => block?.type === 'text').map((block) => block.text || '').join('\n').trim()
    if (text) return text
  }
  return ''
}

function tokenNumber(value) {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : 0
}

function collectTokenUsage(session) {
  let events = []
  try {
    if (typeof session?.ownEvents === 'function') events = [...session.ownEvents()]
  } catch {
    events = []
  }
  if (!events.length) {
    try {
      if (typeof session?.snapshotEvents === 'function') events = [...session.snapshotEvents()]
    } catch {
      events = []
    }
  }
  let found = false
  let inputTokens = 0
  let outputTokens = 0
  let totalTokens = 0
  let cacheReadTokens = 0
  let cacheWriteTokens = 0
  let reasoningTokens = 0
  for (const event of events) {
    if (event?.type !== 'assistant/message') continue
    const usage = event.data?.usage
    if (!usage || typeof usage !== 'object') continue
    found = true
    inputTokens += tokenNumber(usage.inputTokens)
    outputTokens += tokenNumber(usage.outputTokens)
    totalTokens += tokenNumber(usage.totalTokens)
    cacheReadTokens += tokenNumber(usage.cacheReadTokens)
    cacheWriteTokens += tokenNumber(usage.cacheWriteTokens)
    reasoningTokens += tokenNumber(usage.reasoningTokens)
  }
  if (!found) return null
  return {
    inputTokens,
    outputTokens,
    totalTokens: totalTokens || inputTokens + outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    reasoningTokens,
  }
}

function actualModelRoute(session, fallback) {
  try {
    const header = typeof session?.requestHeader === 'function' ? session.requestHeader() : null
    const config = header?.config
    if (config && (config.provider || config.model)) {
      return {
        provider: config.provider || fallback.provider || null,
        model: config.model || fallback.model || null,
        reasoningEffort: config.reasoningEffort || fallback.reasoningEffort || null,
      }
    }
  } catch {
    // 会话头不可用时退回本次调用的实际路由参数；不伪造推理档位。
  }
  return {
    provider: fallback.provider || null,
    model: fallback.model || null,
    reasoningEffort: fallback.reasoningEffort || null,
  }
}

/**
 * @param {object} ctx Host Cordis context（使用 ctx.get('agents') / 'agentDefaultModel' / 'agentPresets'）
 * @param {{ dataDir: string, logger?: Console }} options
 */
export function createAgentDriver(ctx, options) {
  const dataDir = options.dataDir
  const logger = options.logger || console
  const runsDir = join(dataDir, 'runs')
  mkdirSync(runsDir, { recursive: true })

  return {
    async run(request) {
      const { systemPrompt, userPrompt, modelOverride, signal, timeoutMs, maxTokens, onAgentCreated } = request
      if (signal?.aborted) throw abortError()

      const agents = ctx.get('agents')
      if (!agents || typeof agents.create !== 'function') throw new Error('DSH agents 服务不可用，无法创建员工 Agent')

      const defaults = ctx.get('agentDefaultModel')?.currentSelection?.() || {}
      const override = modelOverride && typeof modelOverride === 'object' ? modelOverride : {}
      const overrideProvider = typeof override.provider === 'string' ? override.provider.trim() : ''
      const overrideModel = typeof override.model === 'string' ? override.model.trim() : ''
      const provider = overrideProvider || defaults.provider || ''
      const model = overrideModel || defaults.model || ''
      if (!provider || !model) {
        throw new Error('未配置可用模型：请在 DSH 设置中选择默认模型，或为员工填写独立的 provider 与 model')
      }
      const routeChanged = Boolean(overrideProvider || overrideModel)
      const reasoningEffort = (override.reasoningEffort || (routeChanged ? '' : defaults.reasoningEffort) || '').trim()
      const agentOptions = { provider, model }
      if (reasoningEffort) agentOptions.reasoningEffort = reasoningEffort
      if (Number.isFinite(Number(maxTokens)) && Number(maxTokens) > 0) agentOptions.maxTokens = Number(maxTokens)

      const presets = ctx.get('agentPresets')
      let presetId
      if (presets && typeof presets.resolve === 'function') {
        try {
          const resolved = await presets.resolve(undefined)
          if (resolved?.id) presetId = resolved.id
        } catch (error) {
          logger.warn?.('[ai-employee-council] 默认 Agent preset 解析失败，改用无 preset 组成:', errorText(error))
        }
      }

      const sessionId = `session-${randomUUID()}`
      const setup = async (agentCtx) => {
        if (presetId && presets && typeof presets.mount === 'function') {
          await presets.mount(agentCtx, presetId)
        }
        try {
          if (agentCtx.systemPrompt && typeof agentCtx.systemPrompt.section === 'function') {
            agentCtx.systemPrompt.section({ name: 'ai-employee-council:role', order: 900, text: systemPrompt })
          }
        } catch (error) {
          logger.warn?.('[ai-employee-council] 注入员工系统提示失败:', errorText(error))
        }
        try {
          // 员工只做分析与决策，不允许执行文件、终端、网络等副作用操作。
          if (agentCtx.tools && typeof agentCtx.tools.restrict === 'function') {
            agentCtx.tools.restrict({ allow: [] })
          }
        } catch (error) {
          logger.warn?.('[ai-employee-council] 限制员工工具失败:', errorText(error))
        }
      }

      let handle
      try {
        handle = await agents.create({
          sessionId,
          meta: {
            cwd: runsDir,
            origin: 'subagent',
            ...(presetId ? { agentPreset: presetId } : {}),
          },
          agentOptions,
          setup,
          ...(signal ? { signal } : {}),
        })
      } catch (error) {
        if (signal?.aborted) throw abortError()
        throw new Error(`创建员工 Agent 失败：${errorText(error)}`)
      }

      const agent = handle.agent
      try {
        try {
          onAgentCreated?.({
            sessionId: agent.id || sessionId,
            provider,
            model,
            reasoningEffort: agentOptions.reasoningEffort || null,
          })
        } catch {
          // 记录会话 ID 失败不影响运行
        }
        let lastAgentError = null
        const offError = typeof agent.ctx?.on === 'function'
          ? agent.ctx.on('agent/error', (payload) => { lastAgentError = payload?.error || null })
          : undefined
        const onAbort = () => {
          try { agent.cancel({ kind: 'user' }) } catch { /* Agent 可能已空闲或释放 */ }
        }
        if (signal) {
          if (signal.aborted) onAbort()
          else signal.addEventListener('abort', onAbort, { once: true })
        }
        const limit = Number(timeoutMs) > 0 ? Number(timeoutMs) : 180000
        let timer
        try {
          const message = {
            id: randomUUID(),
            role: 'user',
            content: [{ type: 'text', text: userPrompt }],
            source: { kind: 'user' },
          }
          agent.followup(message)
          const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => {
              const error = new Error(`Agent 运行超时（${limit}ms）`)
              error.timeout = true
              reject(error)
            }, limit)
          })
          await Promise.race([agent.whenIdle(), timeout])
        } catch (error) {
          if (error?.timeout) {
            try { agent.cancel({ kind: 'user' }) } catch { /* ignore */ }
            await Promise.race([
              agent.whenIdle().catch(() => undefined),
              new Promise((resolve) => setTimeout(resolve, 2000)),
            ])
            throw new Error(`Agent 运行超时（${limit}ms）`)
          }
          if (signal?.aborted) throw abortError()
          throw new Error(`Agent 运行失败：${errorText(error)}`)
        } finally {
          clearTimeout(timer)
          if (typeof offError === 'function') { try { offError() } catch { /* ignore */ } }
          if (signal) signal.removeEventListener('abort', onAbort)
        }
        if (signal?.aborted) throw abortError()
        if (lastAgentError) throw new Error(`Agent 执行报错：${errorText(lastAgentError)}`)
        const text = lastAssistantText(agent.session)
        if (!text) throw new Error('Agent 没有返回任何助手文本')
        return {
          text,
          usage: collectTokenUsage(agent.session),
          model: actualModelRoute(agent.session, {
            provider,
            model,
            reasoningEffort: agentOptions.reasoningEffort || null,
          }),
        }
      } finally {
        try { await handle.dispose() } catch (error) {
          logger.warn?.('[ai-employee-council] 释放员工 Agent 失败:', errorText(error))
        }
      }
    },
  }
}
