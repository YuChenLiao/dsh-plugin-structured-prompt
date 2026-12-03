/**
 * 提示词库路由用到的上游请求与响应工具。
 *
 * v0.6.0 加固：
 *  - `jsonBody` 区分客户端中止（499）、超时（504）、响应体超限（502）与非 JSON（502）；
 *  - 复用防腐层 `jsonResponse`。
 */
import { jsonResponse } from '../../../acl/host/runtime.js'
import { LIBRARY_TIMEOUT_MS } from '../shared/library.js'

export { jsonResponse }

/** 单次上游响应体最大允许字节数（2 MB），防止恶意或异常上游撑爆内存。 */
const MAX_UPSTREAM_BYTES = 2 * 1024 * 1024

export type LibraryFetchImpl = (url: string, init: RequestInit) => Promise<Response>

export type UpstreamOutcome =
  | { readonly ok: true; readonly response: Response; readonly timeoutSignal: AbortSignal }
  | { readonly ok: false; readonly message: string; readonly status: number }

export type JsonBodyOutcome =
  | { readonly ok: true; readonly body: unknown }
  | { readonly ok: false; readonly message: string; readonly status: number }

/**
 * 带超时地请求上游（不转发浏览器头，禁用重定向）。
 * @param url - 上游地址。
 * @param fetchImpl - 请求实现。
 * @param signal - 浏览器请求取消信号。
 * @returns 结局。
 */
export async function requestUpstream(
  url: string,
  fetchImpl: LibraryFetchImpl,
  signal: AbortSignal,
): Promise<UpstreamOutcome> {
  const timeoutSignal = AbortSignal.timeout(LIBRARY_TIMEOUT_MS)
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'error',
      headers: { accept: 'application/json' },
      signal: AbortSignal.any([signal, timeoutSignal]),
    })
    return { ok: true, response, timeoutSignal }
  } catch (error) {
    if (signal.aborted) return { ok: false, message: '请求已取消', status: 499 }
    const timedOut = (error instanceof Error && error.name === 'TimeoutError') || timeoutSignal.aborted
    return {
      ok: false,
      message: timedOut
        ? `上游 ${LIBRARY_TIMEOUT_MS} 毫秒内没有响应`
        : `无法连接上游：${error instanceof Error ? error.message : String(error)}`,
      status: timedOut ? 504 : 502,
    }
  }
}

/**
 * 读取并解析上游响应体 JSON（含体积上限、超时与中止区分）。
 * @param response - 上游响应。
 * @param requestSignal - 浏览器请求取消信号。
 * @param timeoutSignal - 上游超时信号。
 * @returns 解析结果。
 */
export async function jsonBody(
  response: Response,
  requestSignal?: AbortSignal,
  timeoutSignal?: AbortSignal,
): Promise<JsonBodyOutcome> {
  try {
    const text = await response.text()
    if (text.length > MAX_UPSTREAM_BYTES) {
      return { ok: false, message: '上游响应体积超出上限', status: 502 }
    }
    return { ok: true, body: JSON.parse(text) as unknown }
  } catch (error) {
    if (requestSignal?.aborted === true) return { ok: false, message: '请求已取消', status: 499 }
    if (timeoutSignal?.aborted === true || (error instanceof Error && error.name === 'TimeoutError')) {
      return { ok: false, message: `读取上游响应超过 ${LIBRARY_TIMEOUT_MS} 毫秒`, status: 504 }
    }
    return { ok: false, message: '上游响应不是 JSON', status: 502 }
  }
}
