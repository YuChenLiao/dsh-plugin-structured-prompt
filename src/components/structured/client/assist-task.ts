/**
 * 「任务扩写」的客户端调用：基于共享 `fetchSameOriginJson`，支持外部 `AbortSignal` 取消。
 */
import type { AssistOutcome } from '../../../shared/assist-client.js'
import { fetchSameOriginJson } from '../../../shared/client-fetch.js'

/** 同源路径（与宿主的 `TASK_ROUTE_PATH` 一致）。 */
export const TASK_PATH = '/api/structured-prompt/expand-task'

const CLIENT_TIMEOUT_MS = 95_000

export interface TaskRewriteResult {
  readonly text: string
  readonly provider: string
  readonly via: 'llm' | 'subagent' | ''
}

export interface TaskRewriteDeps {
  readonly fetchImpl?: typeof fetch | undefined
  readonly signal?: AbortSignal | undefined
}

/**
 * 请宿主把这句话扩写成完整任务。
 * @param task - 输入框原文。
 * @param sessionId - 当前会话标识。
 * @param deps - 可注入的 fetch 与取消信号。
 * @returns 扩写正文或可读失败原因。
 */
export async function requestRewrite(
  task: string,
  sessionId: string,
  deps?: TaskRewriteDeps,
): Promise<AssistOutcome<TaskRewriteResult>> {
  const outcome = await fetchSameOriginJson(TASK_PATH, {
    method: 'POST',
    body: { task, sessionId },
    timeoutMs: CLIENT_TIMEOUT_MS,
    signal: deps?.signal,
    fetchImpl: deps?.fetchImpl,
    notFoundMessage: '宿主没有这条任务扩写路由：host 侧的改动要重启 DSH 才生效',
    timeoutMessage: `宿主在 ${CLIENT_TIMEOUT_MS / 1000} 秒内没有响应`,
  })
  if (!outcome.ok) return outcome

  const record = outcome.value
  const text = record['text']
  if (typeof text !== 'string' || text.trim() === '') {
    return { ok: false, error: '宿主的响应里没有可填入的正文' }
  }
  return {
    ok: true,
    value: {
      text,
      provider: typeof record['provider'] === 'string' ? record['provider'] : '',
      via: record['via'] === 'llm' || record['via'] === 'subagent' ? record['via'] : '',
    },
  }
}
