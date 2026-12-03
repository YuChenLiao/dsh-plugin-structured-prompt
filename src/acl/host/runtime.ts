/**
 * DSH 服务端宿主防腐层：服务读取、生命周期托管、工具与 HTTP 路由注册。
 *
 * 集中屏蔽三类高频破坏性变动 / 宿主机理细节：
 *  1. `ctx.get` 可能抛错或服务挂在外层上下文（`firstService` 依次安全探测）；
 *  2. `connection.fetch.register` 必须保留 `this`、通过 `scoped.effect` 托管释放，且 POST
 *     路由需显式声明 `requestBody: 'buffered'`，否则热重载撞重复路由或读不到请求体；
 *  3. 工具注册返回的 disposer 挂上 `ctx.effect`，卸载时干净回收。
 */
import type { Disposer, FetchRouteSpec, HostContext, LookupContext } from './types.js'

/**
 * 安全从单个上下文读取服务（吞掉未挂载抛错）。
 * @param ctx - 宿主上下文。
 * @param name - 服务名。
 * @returns 服务实例；缺失或读取抛错时返回 `undefined`。
 */
export function getService<T = unknown>(ctx: LookupContext | undefined, name: string): T | undefined {
  if (ctx === undefined || ctx === null || typeof ctx.get !== 'function') return undefined
  try {
    const value = ctx.get(name)
    return value === undefined || value === null ? undefined : value as T
  } catch {
    return undefined
  }
}

/**
 * 依次在多个上下文中查找第一个可用的服务。
 * @param contexts - 上下文列表（作用域在前、外层在后）。
 * @param name - 服务名。
 * @returns 第一个非空服务，或 `undefined`。
 */
export function firstService<T = unknown>(
  contexts: readonly (LookupContext | undefined)[],
  name: string,
): T | undefined {
  for (const ctx of contexts) {
    const found = getService<T>(ctx, name)
    if (found !== undefined) return found
  }
  return undefined
}

/**
 * 构造同源 JSON 响应（带 `no-store`，避免浏览器或中间层缓存动态接口）。
 * @param body - 响应载荷。
 * @param status - HTTP 状态码。
 * @returns Fetch Response。
 */
export function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

/**
 * 把清理函数挂到宿主 fiber 生命周期上（缺少 `effect` 时静默跳过）。
 * @param ctx - 宿主上下文。
 * @param label - 诊断标签。
 * @param cleanup - 清理回调。
 */
export function onHostDispose(ctx: HostContext, label: string, cleanup: Disposer): void {
  if (typeof ctx.effect !== 'function') return
  try {
    ctx.effect(() => cleanup, label)
  } catch (error) {
    console.warn(`[structured-prompt] 无法挂载清理句柄（${label}）：`, error)
  }
}

/**
 * 向宿主注册一个工具，并将返回的 disposer 挂入 `ctx.effect`。
 * @param ctx - 宿主上下文。
 * @param definition - 工具定义。
 * @param label - 诊断标签。
 * @returns 宿主返回的原始句柄。
 */
export function registerHostTool(
  ctx: HostContext,
  definition: unknown,
  label = 'structured-prompt: tool',
): unknown {
  const tools = ctx.tools ?? getService<{ register(def: unknown): unknown }>(ctx, 'tools')
  if (tools === undefined || typeof tools.register !== 'function') {
    throw new Error('host context does not provide tools.register')
  }
  const raw = tools.register(definition)
  if (typeof raw === 'function') {
    onHostDispose(ctx, label, raw as Disposer)
  }
  return raw
}

/** `connection.fetch` 的最小面。 */
interface ConnectionFetchFace {
  register?: (route: Record<string, unknown>) => unknown
}

/**
 * 在同一次 `ctx.inject(['connection'], ...)` 中挂载一组同源 HTTP 路由。
 *
 * 统一处理：
 *  - 缺 `ctx.inject` 或 `scoped.effect` 时记录日志并跳过（绝不留下无法回收的孤立路由）；
 *  - 使用 `register.call(fetchFace, ...)` 保留 `this`；
 *  - POST 路由默认声明 `requestBody: 'buffered'`；
 *  - 外层 `try/catch` 兜底，防止未捕获异常泄出裸 500。
 * @param ctx - 宿主外层上下文。
 * @param specs - 路由规格列表。
 */
export function mountFetchRoutes(ctx: HostContext, specs: readonly FetchRouteSpec[]): void {
  if (specs.length === 0) return
  if (typeof ctx.inject !== 'function') {
    console.warn(`[structured-prompt] 无可用的 ctx.inject，跳过路由注册：${specs.map(s => s.path).join(', ')}`)
    return
  }
  ctx.inject(['connection'], (scoped) => {
    const connection = getService<{ fetch?: ConnectionFetchFace }>(scoped, 'connection')
    const fetchFace = connection?.fetch
    const register = fetchFace?.register
    if (fetchFace === undefined || typeof register !== 'function') return
    if (typeof scoped.effect !== 'function') {
      console.warn(`[structured-prompt] 作用域缺少 effect 面，跳过路由注册：${specs.map(s => s.path).join(', ')}`)
      return
    }
    for (const spec of specs) {
      const requestBody = spec.requestBody ?? (spec.methods.includes('POST') ? 'buffered' : 'stream')
      const route = {
        path: spec.path,
        methods: [...spec.methods],
        requestBody,
        async fetch(request: Request): Promise<Response> {
          try {
            return await spec.handle(request, [scoped, ctx])
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            console.error(`[structured-prompt] 路由异常（${spec.path}）：`, error)
            return jsonResponse({ error: `宿主处理请求时发生内部错误：${message}` }, 500)
          }
        },
      }
      scoped.effect(() => register.call(fetchFace, route), spec.label)
    }
  })
}

/**
 * 挂载单条宿主同源 HTTP 路由（`mountFetchRoutes` 的单条快捷方式）。
 * @param ctx - 宿主外层上下文。
 * @param spec - 路由规格。
 */
export function mountFetchRoute(ctx: HostContext, spec: FetchRouteSpec): void {
  mountFetchRoutes(ctx, [spec])
}
