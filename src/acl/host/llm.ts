/**
 * DSH 服务端宿主防腐层：单次 LLM 流式补全适配。
 *
 * 屏蔽 `llm.stream` 的消息结构与流式块格式：
 *  - 每次调用生成唯一消息 id（避免静态 id 在 adapter 去重/追踪时冲突）；
 *  - 防御空 chunk；
 *  - 识别 `{ type: 'error' }` 流内错误块并显式抛出，不再静默吞成空串。
 */
import { firstService } from './runtime.js'
import type { LlmCallRequest, LlmServiceLike, LookupContext } from './types.js'

let messageSeq = 0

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
 * @throws 当流内出现 `error` 块或底层流抛错时抛出。
 */
export async function generateText(llm: LlmServiceLike, request: LlmCallRequest): Promise<string> {
  messageSeq += 1
  const message = {
    id: `structured-prompt:assist:${Date.now()}:${messageSeq}`,
    role: 'user',
    content: [{ type: 'text', text: request.prompt }],
    source: { kind: 'plugin', plugin: 'dsh-plugin-structured-prompt' },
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
    const record = chunk as { type?: unknown; text?: unknown; error?: unknown; message?: unknown }
    if (record.type === 'text-delta' && typeof record.text === 'string') {
      text += record.text
      continue
    }
    if (record.type === 'error') {
      const reason = record.error instanceof Error
        ? record.error.message
        : typeof record.message === 'string' && record.message !== ''
          ? record.message
          : typeof record.error === 'string' && record.error !== ''
            ? record.error
            : 'LLM stream emitted an error chunk'
      throw new Error(reason)
    }
  }
  return text
}
