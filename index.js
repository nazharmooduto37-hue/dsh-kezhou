/**
 * 刻舟求剑 (kezhou) — Host half.
 *
 * 选中文字 → 浏览器浮层 → 本路由 → 走 profile 当前默认（最便宜）的模型路由
 * 做一次性解析，把文本原样返回给浮层。
 *
 * 关键约束：这里 **不** 往会话里追加任何事件、不注册 systemPrompt 段、不发
 * agent 消息，所以答案只在浮层里出现，永远不进对话上下文。
 *
 * Client 通道（同源 HTTP）：
 *   POST /kezhou/ask  body { text, question? } -> { ok, text, provider, model }
 *   GET  /kezhou/ping -> { ok, provider, model }
 */

export const name = 'kezhou'
export const inject = ['llm', 'webServer']

const SYSTEM_EXPLAIN = [
  '你是"刻舟求剑"阅读助手。用户正在阅读一段 AI 编程 / 技术对话，选中了其中一句或一段。',
  '他不想打断正在跑的任务，也不想占用对话上下文，只想知道这段话到底在说什么。',
  '',
  '只针对选中的这段文字输出四行，不要复述原文，不要寒暄：',
  '【可能卡在哪】猜他最可能困惑的点，最多两条，一条一句。',
  '【术语】把其中的专业词、缩写、隐含前提各用半句话说清；没有就写"无"。',
  '【在整段里的作用】它相对上下文在交代什么、为什么这么说。',
  '【一句话记住】一句能背下来的总结。',
  '',
  '中文，直给，全文不超过 220 字。确实没有难点时只写【一句话记住】。',
].join('\n')

const SYSTEM_ASK = [
  '你是"刻舟求剑"阅读助手。用户选中了一段 AI 编程 / 技术对话里的文字，并提出了自己的疑问。',
  '他不想打断正在跑的任务，也不想把这个问题塞进对话上下文。',
  '',
  '只回答他这个疑问，答完即可：',
  '- 结论先给，再给一句理由或最小例子。',
  '- 需要看代码时只贴最短的相关片段，不要整段复述。',
  '- 不确定就直说哪一部分不确定，不要编。',
  '',
  '中文，直给，不超过 200 字。',
].join('\n')

const clampText = (value, max) => {
  const text = String(value ?? '')
  return text.length > max ? `${text.slice(0, max)}…` : text
}

const readBody = req => new Promise(resolve => {
  const chunks = []
  req.on('data', chunk => { chunks.push(chunk) })
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  req.on('error', () => resolve(''))
})

const sendJson = (res, status, payload) => {
  const body = JSON.stringify(payload)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(body)
}

/**
 * @param ctx - plugin context exposing `llm` and `webServer`.
 * @param config - row configuration from cordis.patch.yml.
 */
export function apply(ctx, config) {
  const cfg = {
    provider: String(config?.provider ?? '').trim(),
    model: String(config?.model ?? '').trim(),
    maxTokens: Math.max(64, Number(config?.maxTokens ?? 700) || 700),
    timeoutMs: Math.max(3000, Number(config?.timeoutMs ?? 45000) || 45000),
    maxSelectionChars: Math.max(200, Number(config?.maxSelectionChars ?? 4000) || 4000),
    temperature: Number.isFinite(Number(config?.temperature)) ? Number(config?.temperature) : 0.3,
  }

  /** profile 的默认模型就是最便宜的一档；显式配置优先。 */
  const route = () => {
    if (cfg.provider !== '' && cfg.model !== '') return { provider: cfg.provider, model: cfg.model }
    try {
      const selection = ctx.agentDefaultModel?.currentSelection?.()
      if (selection?.provider && selection?.model) {
        return { provider: String(selection.provider), model: String(selection.model) }
      }
    } catch {
      // 没有默认模型服务时退回下面的兜底路由。
    }
    return { provider: cfg.provider || 'deepseek-account', model: cfg.model || 'deepseek-flash' }
  }

  /** 关掉推理对短解析没有任何损失，且更省 token；模型不支持就不传。 */
  const reasoningOff = async (provider, model) => {
    try {
      const info = await ctx.llm.resolveModelInfo(provider, model)
      return info?.reasoning?.efforts?.some(effort => effort?.id === 'off') ?? false
    } catch {
      return false
    }
  }

  /**
   * 一次性生成：不 append 任何会话事件。
   * @param input - 选中文本、用户疑问与模式。
   * @returns 解析正文、终端原因与实际路由。
   */
  const ask = async ({ text, question, mode }) => {
    const { provider, model } = route()
    const off = await reasoningOff(provider, model)
    const system = mode === 'ask' ? SYSTEM_ASK : SYSTEM_EXPLAIN
    const userText = mode === 'ask'
      ? `【选中片段】\n"""\n${text}\n"""\n\n【我的疑问】\n${question}`
      : `【选中片段】\n"""\n${text}\n"""\n\n请解析这段。`
    const signal = AbortSignal.timeout(cfg.timeoutMs)
    const options = {
      provider,
      model,
      sessionId: 'dsh-kezhou',
      messages: [{ role: 'user', content: [{ type: 'text', text: userText }] }],
      system,
      temperature: cfg.temperature,
      maxTokens: cfg.maxTokens,
      signal,
      ...off ? { reasoningEffort: 'off' } : {},
    }
    // 自己累积文本块，避免依赖 dsh-llm 的导出（第三方插件按包路径解析不到它）。
    const parts = new Map()
    let finish
    for await (const chunk of ctx.llm.stream(options)) {
      if (chunk?.type === 'text-delta') {
        const index = Number(chunk.index ?? 0)
        parts.set(index, `${parts.get(index) ?? ''}${String(chunk.text ?? '')}`)
      } else if (chunk?.type === 'block-end' && chunk.block?.type === 'text') {
        const index = Number(chunk.index ?? 0)
        if (!parts.has(index)) parts.set(index, String(chunk.block.text ?? ''))
      } else if (chunk?.type === 'finish') {
        finish = chunk.reason
      }
    }
    const answer = [...parts.entries()]
      .sort((left, right) => left[0] - right[0])
      .map(entry => entry[1])
      .join('')
      .trim()
    if (answer === '') {
      const reason = finish?.kind === 'error' ? (finish.failure?.message ?? '模型调用失败')
        : finish?.kind === 'aborted' ? '调用超时'
          : finish?.kind === 'max-tokens' ? '输出达到上限，未产出正文'
            : '模型未返回正文'
      throw new Error(reason)
    }
    return { answer, provider, model }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/kezhou',
    handler: async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (url.pathname === '/kezhou/ping' && (req.method === 'GET' || req.method === 'HEAD')) {
        const { provider, model } = route()
        sendJson(res, 200, { ok: true, provider, model })
        return
      }
      if (url.pathname !== '/kezhou/ask') {
        sendJson(res, 404, { ok: false, message: 'not-found' })
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, message: 'method-not-allowed' })
        return
      }
      let body
      try {
        body = JSON.parse((await readBody(req)) || '{}')
      } catch {
        sendJson(res, 400, { ok: false, message: 'bad-json' })
        return
      }
      const text = clampText(body?.text, cfg.maxSelectionChars).trim()
      if (text.length < 2) {
        sendJson(res, 200, { ok: false, message: '选中的内容太短' })
        return
      }
      const question = clampText(body?.question, 800).trim()
      const mode = question === '' ? 'explain' : 'ask'
      try {
        const result = await ask({ text, question, mode })
        sendJson(res, 200, { ok: true, text: result.answer, provider: result.provider, model: result.model })
      } catch (error) {
        sendJson(res, 200, { ok: false, message: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'kezhou: http route')
}
