/**
 * 提示词库检索的客户端：基于共享 `fetchSameOriginJson`，支持分页与外部取消信号。
 */
import { fetchSameOriginJson } from '../../../shared/client-fetch.js'
import {
  LIBRARY_DEFAULT_LIMIT,
  mapDetail,
  mapItem,
  type LibraryDetail,
  type LibraryItem,
  type LibrarySearchResult,
} from '../shared/library.js'

/** 检索路由路径。 */
export const LIBRARY_SEARCH_PATH = '/api/structured-prompt/library'

/** 取全文路由路径。 */
export const LIBRARY_ITEM_PATH = '/api/structured-prompt/library/item'

const CLIENT_TIMEOUT_MS = 12_000

export type LibraryResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string; readonly aborted?: boolean }

export interface LibraryClientDeps {
  readonly fetchImpl?: typeof fetch | undefined
  readonly signal?: AbortSignal | undefined
  readonly page?: number | undefined
}

/**
 * 把宿主的检索响应收敛成稳定形状。
 * @param raw - 宿主响应体。
 * @returns 收敛结果。
 */
export function toSearchResult(raw: unknown): LibraryResult<LibrarySearchResult> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: '宿主的响应不是对象' }
  }
  const body = raw as { items?: unknown; total?: unknown; source?: unknown }
  if (!Array.isArray(body.items)) {
    return { ok: false, error: '宿主的响应形状不对：缺少 items 列表' }
  }
  const items = body.items.map(mapItem).filter((item): item is LibraryItem => item !== undefined)
  const total = typeof body.total === 'number' && Number.isFinite(body.total) ? body.total : 0
  const source = typeof body.source === 'string' ? body.source : ''
  return { ok: true, value: { items, total, source } }
}

/**
 * 一次成功的检索结果 → store 的 patch。
 * @param result - 收敛后的检索结果。
 * @param page - 页码（默认 1）。
 * @returns store 的 patch。
 */
export function searchPatch(result: LibrarySearchResult, page = 1): {
  readonly status: 'ready'
  readonly items: LibraryItem[]
  readonly total: number
  readonly source: string
  readonly page: number
  readonly loadingMore: boolean
} {
  return {
    status: 'ready',
    items: [...result.items],
    total: result.total,
    source: result.source,
    page,
    loadingMore: false,
  }
}

/**
 * 检索提示词库（支持 `page` 分页）。
 * @param query - 查询词；空串列最新。
 * @param deps - 可注入的 fetch、信号与页码。
 * @returns 命中条目或可读错误。
 */
export async function searchLibrary(
  query: string,
  deps?: LibraryClientDeps,
): Promise<LibraryResult<LibrarySearchResult>> {
  const page = deps?.page !== undefined && deps.page > 1 ? Math.floor(deps.page) : 1
  const params = new URLSearchParams({ q: query, limit: String(LIBRARY_DEFAULT_LIMIT) })
  if (page > 1) params.set('page', String(page))
  const outcome = await fetchSameOriginJson(`${LIBRARY_SEARCH_PATH}?${params.toString()}`, {
    method: 'GET',
    timeoutMs: CLIENT_TIMEOUT_MS,
    signal: deps?.signal,
    fetchImpl: deps?.fetchImpl,
    notFoundMessage: '宿主没有这条检索路由：host 侧的改动要重启 DSH 才生效',
    timeoutMessage: `宿主在 ${CLIENT_TIMEOUT_MS / 1000} 秒内没有响应`,
  })
  if (!outcome.ok) return outcome
  return toSearchResult(outcome.value)
}

/**
 * 取一条提示词的全文。
 * @param id - 条目 id。
 * @param deps - 可注入的 fetch 与信号。
 * @returns 详情或可读错误。
 */
export async function fetchLibraryDetail(
  id: string,
  deps?: LibraryClientDeps,
): Promise<LibraryResult<LibraryDetail>> {
  const outcome = await fetchSameOriginJson(
    `${LIBRARY_ITEM_PATH}?id=${encodeURIComponent(id)}`,
    {
      method: 'GET',
      timeoutMs: CLIENT_TIMEOUT_MS,
      signal: deps?.signal,
      fetchImpl: deps?.fetchImpl,
      notFoundMessage: '宿主没有这条检索路由：host 侧的改动要重启 DSH 才生效',
      timeoutMessage: `宿主在 ${CLIENT_TIMEOUT_MS / 1000} 秒内没有响应`,
    },
  )
  if (!outcome.ok) return outcome
  const detail = mapDetail(outcome.value['item'])
  return detail === undefined
    ? { ok: false, error: '响应里没有这条提示词' }
    : { ok: true, value: detail }
}
