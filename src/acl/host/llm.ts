/**
 * DSH 服务端宿主防腐层：单次 LLM 流式补全适配（兼容 0.2.x / 0.3.x 流协议）。
 *
 *  - 请求消息使用最小 `RequestUserInput` 形状（`role` + `content`）：当前 0.3.x 支持它，
 *    旧宿主运行时也只消费 role/content；不再携带 `{ kind: 'plugin' }` 这类已不在
 *    `MessageSourceMap` 中的持久化 source；
 *  - 识别 0.3.x 的 `finish.reason.kind = 'error' | 'aborted'`、旧版 `{ type: 'error' }`
 *    错误块，以及字符串形式的旧 finish reason，失败时保留真实原因；
 *  - 防御空 chunk，只收集 `text-delta`。
 */
import { firstService } from './runtime.js'
import type { LlmCallRequest, LlmServiceLike, LookupContext } from './types.js'

/** 从失败对象 / 字符串中提取可读原因。 */
function failureText(failure: unknown): string | undefined {
  if (typeof failure === 'string' && failure !== '') return failure
  if (typeof failure !== 'object' || failure === null) return undefined
  const record = failure as Record<string, unknown>
  for (const key of ['message', 'reason', 'code']) {
    const value = record[key]
    if (typeof value === 'string' && value !== '') return value
  }
  return undefined
}

/**
 * 把 finish reason 翻译成失败原因；正常结束（stop / tool-calls / max-tokens）返回 undefined。
 * 同时兼容当前对象形式 `{ kind, failure }` 与旧测试/适配器的字符串形式。
 */
function finishFailure(reason: unknown): string | undefined {
  if (typeof reason === 'string') {
    if (reason === 'aborted') return 'LLM stream aborted'
    if (reason === 'error') return 'LLM stream failed'
    return undefined
  }
  if (typeof reason !== 'object' || reason === null) return undefined
  const record = reason as { kind?: unknown; failure?: unknown }
  if (record.kind !== 'error' && record.kind !== 'aborted') return undefined
  return failureText(record.failure)
    ?? (record.kind === 'aborted' ? 'LLM stream aborted' : 'LLM stream failed')
}

/**
 * 从上下文列表中探测可用的 `llm` 服务。
 * @param contexts - 上下文列表（作用域在前、外层在后）。
 * @returns 带 `stream` 方法的 llm 服务，或 `undefined`。
 */
export function resolveLlmService(
  contexts: readonly (LookupContext | undefined)[],
): LlmServiceLike | undefined {
  const candidate = firstService<Record<string, unknown>>(contexts, 'llm')
  if (candidate === undefined || typeof candidate['stream'] !== 'function') return undefined
  return candidate as unknown as LlmServiceLike
}

/**
 * 发起一次单次文本补全，只收集 `text-delta` 文本。
 * @param llm - llm 服务。
 * @param request - 请求参数。
 * @returns 完整输出文本。
 * @throws 当流内出现失败 finish / 旧 error 块或底层流抛错时抛出。
 */
export async function generateText(llm: LlmServiceLike, request: LlmCallRequest): Promise<string> {
  const message = {
    role: 'user',
    content: [{ type: 'text', text: request.prompt }],
  }
  let text = ''
  for await (const chunk of llm.stream({
    provider: request.provider,
    model: request.model,
    messages: [message],
    signal: request.signal,
    ...(request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort }),
  })) {
    if (typeof chunk !== 'object' || chunk === null) continue
    const record = chunk as { type?: unknown; text?: unknown; error?: unknown; message?: unknown; reason?: unknown }
    if (record.type === 'text-delta' && typeof record.text === 'string') {
      text += record.text
      continue
    }
    if (record.type === 'error') {
      const reason = failureText(record.error)
        ?? (typeof record.message === 'string' && record.message !== '' ? record.message : undefined)
        ?? 'LLM stream emitted an error chunk'
      throw new Error(reason)
    }
    if (record.type === 'finish') {
      const failure = finishFailure(record.reason)
      if (failure !== undefined) throw new Error(failure)
    }
  }
  return text
}
