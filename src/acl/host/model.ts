/**
 * DSH 服务端宿主防腐层：会话、会话模型投影与宿主默认模型读取。
 *
 * 将 DSH 内部投影键（`modelSelection`）、`sessions`、`sessionProjections` 与
 * `agentDefaultModel` 的读取细节完全收口在这里：
 *  - 所有宿主方法调用均包 `try/catch`，防止宿主实现变更导致未捕获 500；
 *  - 统一按 `[scoped, outer]` 顺序探测服务，避免路由子上下文看不到宿主服务；
 *  - 失败时返回明确卡住的步骤，便于定位。
 */
import { firstService } from './runtime.js'
import type { LookupContext, ModelRoute, ModelRouteLookup } from './types.js'

/** 投影状态最小形状。 */
interface ModelSelectionState {
  readonly lastUsed?: unknown
  readonly pending?: unknown
}

/** `sessions` 服务最小面。 */
interface SessionsLike {
  readonly get?: (id: string) => unknown
  readonly scope?: (id: string) => Record<string, unknown> | undefined
}

/** `sessionProjections` 服务最小面。 */
interface ProjectionsLike {
  readonly stateOf?: (session: unknown, key: string) => unknown
}

/** 查询结果。 */
export interface ModelLookup {
  readonly selection?: ModelRoute
  readonly reason?: string
}

/** 收窄模型选择。 */
function narrowSelection(value: unknown): ModelRoute | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  const provider = record['provider']
  const model = record['model']
  if (typeof provider !== 'string' || provider === '') return undefined
  if (typeof model !== 'string' || model === '') return undefined
  const effort = record['reasoningEffort']
  return {
    provider,
    model,
    ...(typeof effort === 'string' && effort !== '' ? { reasoningEffort: effort } : {}),
  }
}

/** 截短 sessionId 用于错误消息。 */
function shortId(id: string): string {
  return id.length <= 10 ? id : `${id.slice(0, 8)}…`
}

/** 归一化上下文列表（兼容单上下文入参）。 */
function normalizeContexts(contexts: readonly LookupContext[] | LookupContext): LookupContext[] {
  const list = Array.isArray(contexts) ? contexts : [contexts]
  return list.filter((item): item is LookupContext => item !== undefined && item !== null)
}

/**
 * Session 鸭子类型判据：`subagents.start` 会往父级上 `append`。
 * @param value - 候选值。
 * @returns 是否像一个可作为父级的 Session。
 */
export function isSessionLike(value: unknown): boolean {
  return typeof value === 'object' && value !== null
    && typeof (value as { append?: unknown }).append === 'function'
}

/**
 * 按 id 从上下文列表探测出可作为子代理父级的 Session（所有宿主调用均包 `try/catch`）。
 * @param contexts - 上下文列表（作用域在前、外层在后）。
 * @param sessionId - 会话标识。
 * @returns Session；取不到时返回 `undefined`。
 */
export function findSession(
  contexts: readonly LookupContext[] | LookupContext,
  sessionId: string,
): unknown {
  const live = normalizeContexts(contexts)
  const sessions = firstService<Record<string, unknown>>(live, 'sessions')
  if (sessions === undefined) return undefined

  for (const name of ['get', 'byId', 'find', 'resolve']) {
    const fn = sessions[name]
    if (typeof fn !== 'function') continue
    try {
      const value = (fn as (id: string) => unknown).call(sessions, sessionId)
      if (isSessionLike(value)) return value
    } catch {
      // 忽略该候选方法抛错，尝试下一个
    }
  }

  if (typeof sessions['scope'] === 'function') {
    try {
      const scope = (sessions['scope'] as (id: string) => Record<string, unknown> | undefined)
        .call(sessions, sessionId)
      const owned = scope?.['session']
      if (isSessionLike(owned)) return owned
      if (typeof scope?.['get'] === 'function') {
        const viaGet = (scope['get'] as (name: string) => unknown).call(scope, 'session')
        if (isSessionLike(viaGet)) return viaGet
      }
    } catch {
      return undefined
    }
  }
  return undefined
}

/**
 * 从会话投影里读出当前模型（`pending ?? lastUsed`）。
 * @param contexts - 上下文列表。
 * @param sessionId - 目标会话。
 * @returns 模型选择或失败原因。
 */
export function readSessionModel(
  contexts: readonly LookupContext[] | LookupContext,
  sessionId: string,
): ModelLookup {
  const live = normalizeContexts(contexts)
  const sessions = firstService<SessionsLike>(live, 'sessions')
  if (sessions === undefined) return { reason: '拿不到 sessions 服务' }
  const getSession = sessions.get
  if (typeof getSession !== 'function') return { reason: 'sessions 服务没有 get(id)' }

  let session: unknown
  try {
    session = getSession.call(sessions, sessionId)
  } catch (error) {
    const detail = (error instanceof Error ? error.message : String(error)).slice(0, 120)
    return { reason: `读取会话失败（${detail}）` }
  }
  if (typeof session !== 'object' || session === null) {
    return { reason: `sessions.get('${shortId(sessionId)}') 没有返回会话（这个会话可能已结束）` }
  }

  let projections = firstService<ProjectionsLike>(live, 'sessionProjections')
  if (projections === undefined && typeof sessions.scope === 'function') {
    try {
      const scope = sessions.scope(sessionId)
      const attached = scope?.['sessionProjections']
      if (typeof attached === 'object' && attached !== null) {
        projections = attached as ProjectionsLike
      }
    } catch {
      // 忽略作用域读取失败，由下方统一报缺 sessionProjections
    }
  }
  if (projections === undefined) return { reason: '拿不到 sessionProjections 服务' }
  const stateOf = projections.stateOf
  if (typeof stateOf !== 'function') return { reason: 'sessionProjections 服务没有 stateOf(session, key)' }

  let state: ModelSelectionState | undefined
  try {
    state = stateOf.call(projections, session, 'modelSelection') as ModelSelectionState | undefined
  } catch (error) {
    const detail = (error instanceof Error ? error.message : String(error)).slice(0, 120)
    return { reason: `读取会话投影时出错（${detail}）` }
  }
  if (typeof state !== 'object' || state === null) {
    return { reason: '这个会话还没有模型选择（先在本会话里发一条消息，让它跑过一轮请求）' }
  }
  const picked = narrowSelection(state.pending) ?? narrowSelection(state.lastUsed)
  return picked === undefined
    ? { reason: '投影里没有可用的 provider / model' }
    : { selection: picked }
}

/**
 * 读出宿主默认模型（`agentDefaultModel.currentSelection()`）。
 * @param contexts - 上下文列表。
 * @returns 默认模型或失败原因。
 */
export function readDefaultModel(contexts: readonly LookupContext[] | LookupContext): ModelLookup {
  const live = normalizeContexts(contexts)
  const service = firstService<{ readonly currentSelection?: () => unknown }>(live, 'agentDefaultModel')
  if (service === undefined) return { reason: '拿不到 agentDefaultModel 服务' }
  const current = service.currentSelection
  if (typeof current !== 'function') return { reason: 'agentDefaultModel 服务没有 currentSelection()' }

  let value: unknown
  try {
    value = current.call(service)
  } catch (error) {
    const detail = (error instanceof Error ? error.message : String(error)).slice(0, 120)
    return { reason: `读取默认模型时出错（${detail}）` }
  }
  const picked = narrowSelection(value)
  return picked === undefined
    ? { reason: '默认模型里没有可用的 provider / model' }
    : { selection: picked }
}

/**
 * 按「会话模型 → 宿主默认模型 → 装载行配置」三级顺序解析模型路由。
 * @param contexts - 上下文列表。
 * @param sessionId - 目标会话。
 * @param config - 装载行配置兜底。
 * @returns 路由或三级都失败时的原因。
 */
export function resolveModelRoute(
  contexts: readonly LookupContext[] | LookupContext,
  sessionId: string,
  config: { readonly assistProvider?: string; readonly assistModel?: string },
): ModelRouteLookup {
  const live = normalizeContexts(contexts)
  const session = readSessionModel(live, sessionId)
  if (session.selection !== undefined) return { route: session.selection }
  const fallback = readDefaultModel(live)
  if (fallback.selection !== undefined) return { route: fallback.selection }
  if (config.assistProvider !== undefined && config.assistModel !== undefined) {
    return { route: { provider: config.assistProvider, model: config.assistModel } }
  }
  return {
    reason: `会话模型：${session.reason ?? '未知'}；默认模型：${fallback.reason ?? '未知'}`,
  }
}
