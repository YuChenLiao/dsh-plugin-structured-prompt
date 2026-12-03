/**
 * 客户端同源 HTTP JSON 请求的统一封装。
 *
 * 供结构化组件（自动填充 / 任务扩写）与提示词库组件共用：
 *  - 统一处理超时与外部 `AbortSignal` 取消（区分「已取消」与「超时」）；
 *  - 统一处理 404（host 未重启）与非 JSON 响应；
 *  - 永不向外抛未捕获异常，收敛为 `{ ok: true, value }` 或 `{ ok: false, error, aborted? }`。
 */

/** 统一结果包装。 */
export type FetchJsonOutcome<T = Record<string, unknown>> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string; readonly aborted?: boolean }

/** 请求选项。 */
export interface FetchJsonOptions {
  readonly method?: 'GET' | 'POST'
  readonly body?: unknown
  readonly timeoutMs: number
  readonly signal?: AbortSignal | undefined
  readonly fetchImpl?: typeof fetch | undefined
  /** 404 时的可读提示。 */
  readonly notFoundMessage: string
  /** 超时时的可读提示。 */
  readonly timeoutMessage: string
}

/**
 * 发送一次同源 JSON 请求。
 * @param url - 同源路径。
 * @param options - 方法、超时、取消信号与文案。
 * @returns 解析后的 JSON 对象，或可读失败原因。
 */
export async function fetchSameOriginJson(
  url: string,
  options: FetchJsonOptions,
): Promise<FetchJsonOutcome<Record<string, unknown>>> {
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs)
  const signal = options.signal === undefined
    ? timeoutSignal
    : AbortSignal.any([options.signal, timeoutSignal])

  let response: Response
  try {
    const init: RequestInit = {
      method: options.method ?? 'GET',
      headers: options.body === undefined
        ? { accept: 'application/json' }
        : { 'content-type': 'application/json', accept: 'application/json' },
      signal,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    }
    response = await fetchImpl(url, init)
  } catch (error) {
    if (options.signal?.aborted === true) {
      return { ok: false, error: '已取消', aborted: true }
    }
    const timedOut = (error instanceof Error && error.name === 'TimeoutError') || timeoutSignal.aborted
    return {
      ok: false,
      error: timedOut
        ? options.timeoutMessage
        : `无法连接宿主：${error instanceof Error ? error.message : String(error)}`,
    }
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    return {
      ok: false,
      error: response.status === 404
        ? options.notFoundMessage
        : `宿主的响应不是 JSON（HTTP ${response.status}）`,
    }
  }

  const record = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  if (!response.ok) {
    const reported = record['error']
    return {
      ok: false,
      error: typeof reported === 'string' && reported !== '' ? reported : `HTTP ${response.status}`,
    }
  }
  return { ok: true, value: record }
}
