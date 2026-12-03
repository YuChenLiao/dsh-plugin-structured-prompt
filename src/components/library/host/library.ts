/**
 * 提示词库检索的同源路由（host 半边）。
 *
 * 路由注册统一经由 `src/acl/host/runtime.ts` 的 `mountFetchRoute`（自动挂载 `scoped.effect`、
 * 保留 `this`、`requestBody` 契约与外层异常兜底）。
 *
 * v0.6.0 加固：
 *  - 修复 `?limit=` 空串被 `Number("") === 0` 夹成 `1` 的 bug（空串回退默认值 `10`）；
 *  - 支持 `page` 分页参数透传（空查询列表翻页）；
 *  - 上游非 2xx 错误响应及时调用 `response.body?.cancel()` 释放连接。
 */
import { mountFetchRoutes } from '../../../acl/host/runtime.js'
import type { HostContext } from '../../../acl/host/types.js'
import {
  DEFAULT_LIBRARY_BASE_URL,
  clampLimit,
  isValidItemId,
  mapDetail,
  mapSearchResponse,
  normalizeQuery,
} from '../shared/library.js'
import { jsonBody, jsonResponse, requestUpstream } from './library-upstream.js'
import type { LibraryFetchImpl } from './library-upstream.js'

/** 检索路由路径。 */
export const LIBRARY_ROUTE_PATH = '/api/structured-prompt/library'

/** 取全文路由路径。 */
export const LIBRARY_ITEM_ROUTE_PATH = '/api/structured-prompt/library/item'

export interface LibraryRouteConfig {
  readonly libraryBaseUrl?: string
}

/**
 * 生效的上游基础地址。
 * @param config - 装载行配置。
 * @returns 基础地址。
 */
export function libraryBaseUrl(config: LibraryRouteConfig | undefined): string {
  const configured = config?.libraryBaseUrl
  return configured === undefined || configured === '' ? DEFAULT_LIBRARY_BASE_URL : configured
}

function upstreamUrl(base: string, path: string): URL {
  return new URL(path, base.endsWith('/') ? base : `${base}/`)
}

function parsePositiveInt(raw: string | null): number {
  if (raw === null || raw.trim() === '') return Number.NaN
  return Number(raw)
}

/**
 * 处理检索请求。
 * @param request - Fetch Request。
 * @param config - 配置。
 * @param fetchImpl - 上游请求实现。
 * @returns JSON 响应。
 */
export async function handleLibrarySearch(
  request: Request,
  config: LibraryRouteConfig | undefined,
  fetchImpl: LibraryFetchImpl,
): Promise<Response> {
  if (request.method !== 'GET') {
    return new Response(null, { status: 405, headers: { allow: 'GET' } })
  }
  const params = new URL(request.url).searchParams
  const query = normalizeQuery(params.get('q') ?? '')
  const limit = clampLimit(parsePositiveInt(params.get('limit')))
  const rawPage = parsePositiveInt(params.get('page'))
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1

  const base = libraryBaseUrl(config)
  const upstream = query === ''
    ? upstreamUrl(base, 'api/prompts')
    : upstreamUrl(base, 'api/prompts/search')
  if (query === '') {
    upstream.searchParams.set('perPage', String(limit))
    if (page > 1) upstream.searchParams.set('page', String(page))
  } else {
    upstream.searchParams.set('q', query)
    upstream.searchParams.set('limit', String(limit))
    if (page > 1) upstream.searchParams.set('page', String(page))
  }

  const outcome = await requestUpstream(upstream.toString(), fetchImpl, request.signal)
  if (!outcome.ok) return jsonResponse({ error: outcome.message }, outcome.status)
  if (!outcome.response.ok) {
    void outcome.response.body?.cancel().catch(() => {})
    return jsonResponse({ error: `上游返回 ${outcome.response.status}` }, 502)
  }

  const parsed = await jsonBody(outcome.response, request.signal, outcome.timeoutSignal)
  if (!parsed.ok) return jsonResponse({ error: parsed.message }, parsed.status)

  const mapped = mapSearchResponse(parsed.body)
  const origin = new URL(base)
  const path = origin.pathname.replace(/\/+$/, '')
  return jsonResponse({ ...mapped, source: `${origin.host}${path}` }, 200)
}

/**
 * 处理取全文请求。
 * @param request - Fetch Request。
 * @param config - 配置。
 * @param fetchImpl - 上游请求实现。
 * @returns JSON 响应。
 */
export async function handleLibraryItem(
  request: Request,
  config: LibraryRouteConfig | undefined,
  fetchImpl: LibraryFetchImpl,
): Promise<Response> {
  if (request.method !== 'GET') {
    return new Response(null, { status: 405, headers: { allow: 'GET' } })
  }
  const id = new URL(request.url).searchParams.get('id') ?? ''
  if (!isValidItemId(id)) return jsonResponse({ error: 'id 不合法' }, 400)
  const upstream = upstreamUrl(libraryBaseUrl(config), `api/prompts/${id}`)
  const outcome = await requestUpstream(upstream.toString(), fetchImpl, request.signal)
  if (!outcome.ok) return jsonResponse({ error: outcome.message }, outcome.status)
  if (!outcome.response.ok) {
    void outcome.response.body?.cancel().catch(() => {})
    if (outcome.response.status === 404) {
      return jsonResponse({ error: '上游没有这条提示词' }, 404)
    }
    return jsonResponse({ error: `上游返回 ${outcome.response.status}` }, 502)
  }
  const parsed = await jsonBody(outcome.response, request.signal, outcome.timeoutSignal)
  if (!parsed.ok) return jsonResponse({ error: parsed.message }, parsed.status)
  const detail = mapDetail(parsed.body)
  if (detail === undefined) return jsonResponse({ error: '上游返回的记录缺少正文' }, 502)
  return jsonResponse({ item: detail }, 200)
}

/**
 * 经由防腐层注册提示词库的两条只读路由。
 * @param ctx - host 上下文。
 * @param config - 装载行配置。
 * @param deps - 可注入的上游请求实现（测试用）。
 */
export function registerLibraryRoute(
  ctx: HostContext,
  config: LibraryRouteConfig | undefined,
  deps?: { readonly fetchImpl?: LibraryFetchImpl },
): void {
  const fetchImpl: LibraryFetchImpl = deps?.fetchImpl ?? ((url, init) => fetch(url, init))
  mountFetchRoutes(ctx, [
    {
      path: LIBRARY_ROUTE_PATH,
      methods: ['GET'],
      requestBody: 'buffered',
      label: 'structured-prompt: library search route',
      handle: request => handleLibrarySearch(request, config, fetchImpl),
    },
    {
      path: LIBRARY_ITEM_ROUTE_PATH,
      methods: ['GET'],
      requestBody: 'buffered',
      label: 'structured-prompt: library item route',
      handle: request => handleLibraryItem(request, config, fetchImpl),
    },
  ])
}
