/**
 * 自动填充 / 提示词库转化的客户端请求入口（共享层）。
 *
 * 放在 `src/shared/` 而不是 `components/structured/` 下，恢复「结构化组件与提示词库组件互不 import」
 * 的架构契约：两个组件各自从共享层调用同一条同源宿主路由 `/api/structured-prompt/assist`。
 */
import type { PromptForm } from '../components/structured/shared/types.js'
import { fetchSameOriginJson } from './client-fetch.js'

/** 同源路径（与宿主的 `ASSIST_ROUTE_PATH` 必须一致）。 */
export const ASSIST_PATH = '/api/structured-prompt/assist'

/** 客户端等待上限（比宿主 90s 多留 5s 余量）。 */
const CLIENT_TIMEOUT_MS = 95_000

/** 一次扩写 / 转化的结果。 */
export interface AssistResult {
  readonly patch: Partial<PromptForm>
  readonly warnings: readonly string[]
  readonly provider: string
  readonly via: 'llm' | 'subagent' | ''
}

/** 结果包装。 */
export type AssistOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string; readonly aborted?: boolean }

/** 可注入的请求依赖。 */
export interface AssistDeps {
  readonly fetchImpl?: typeof fetch | undefined
  readonly signal?: AbortSignal | undefined
}

/** 请求入参（两种动作字段各自收窄）。 */
export type AssistInput =
  | { readonly action: 'expand'; readonly brief: string; readonly current: Partial<PromptForm> }
  | { readonly action: 'convert'; readonly source: string; readonly title: string }

/**
 * 请求宿主执行一次字段扩写或原文转化。
 * @param input - 动作与素材。
 * @param sessionId - 当前会话标识。
 * @param deps - 可注入的 fetch 与取消信号。
 * @returns 补丁结果或可读失败原因。
 */
export async function requestAssist(
  input: AssistInput,
  sessionId: string,
  deps?: AssistDeps,
): Promise<AssistOutcome<AssistResult>> {
  const outcome = await fetchSameOriginJson(ASSIST_PATH, {
    method: 'POST',
    body: {
      action: input.action,
      sessionId,
      ...(input.action === 'convert'
        ? { source: input.source, title: input.title }
        : { brief: input.brief, current: input.current }),
    },
    timeoutMs: CLIENT_TIMEOUT_MS,
    signal: deps?.signal,
    fetchImpl: deps?.fetchImpl,
    notFoundMessage: '宿主没有这条自动填充路由：host 侧的改动要重启 DSH 才生效',
    timeoutMessage: `宿主在 ${CLIENT_TIMEOUT_MS / 1000} 秒内没有响应（模型可能还在处理）`,
  })
  if (!outcome.ok) return outcome

  const record = outcome.value
  const patch = record['patch']
  if (typeof patch !== 'object' || patch === null) {
    return { ok: false, error: '宿主的响应里没有补丁' }
  }
  const warnings = Array.isArray(record['warnings'])
    ? record['warnings'].filter((item): item is string => typeof item === 'string')
    : []
  return {
    ok: true,
    value: {
      patch: patch as Partial<PromptForm>,
      warnings,
      provider: typeof record['provider'] === 'string' ? record['provider'] : '',
      via: record['via'] === 'llm' || record['via'] === 'subagent' ? record['via'] : '',
    },
  }
}
