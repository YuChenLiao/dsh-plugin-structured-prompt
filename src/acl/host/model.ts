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
import { normalizeContexts } from './session-lookup.js'
import type { LookupContext, ModelRoute, ModelRouteLookup } from './types.js'

export { findAgent, findSession, isSessionLike } from './session-lookup.js'

/** 投影状态最小形状。 */
interface ModelSelectionState {
  readonly lastUsed?: unknown
  readonly pending?: unknown
  /** DSH 0.3.x `getProjections()` 返回的客户端视图字段。 */
  readonly next?: unknown
}

/** `sessions` 服务最小面。 */
interface SessionsLike {
  readonly get?: (id: string) => unknown
  readonly scope?: (id: string) => Record<string, unknown> | undefined
}

/** `sessionProjections` 服务最小面。 */
interface ProjectionsLike {
  readonly getProjections?: (session: unknown, keys?: readonly string[]) => unknown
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

/**
 * 读一次 `modelSelection` 状态：优先 0.3.x 的 `getProjections()`，旧宿主回退
 * 已弃用的 `stateOf(session, key)`。两条路都失败时给出可诊断原因。
 * @param projections - 投影服务。
 * @param session - 目标会话。
 * @returns 状态与失败原因。
 */
function readProjectionState(
  projections: ProjectionsLike,
  session: unknown,
): { state?: ModelSelectionState; reason?: string } {
  const failures: string[] = []
  const getProjections = projections.getProjections
  if (typeof getProjections === 'function') {
    try {
      const snapshot = getProjections.call(projections, session, ['modelSelection'])
      const values = typeof snapshot === 'object' && snapshot !== null
        ? (snapshot as Record<string, unknown>)['values']
        : undefined
      const value = typeof values === 'object' && values !== null
        ? (values as Record<string, unknown>)['modelSelection']
        : undefined
      if (typeof value === 'object' && value !== null) {
        return { state: value as ModelSelectionState }
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      failures.push(`getProjections: ${detail}`)
    }
  }
  const stateOf = projections.stateOf
  if (typeof stateOf === 'function') {
    try {
      const value = stateOf.call(projections, session, 'modelSelection')
      if (typeof value === 'object' && value !== null) {
        return { state: value as ModelSelectionState }
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      failures.push(`stateOf: ${detail}`)
    }
  }
  if (typeof getProjections !== 'function' && typeof stateOf !== 'function') {
    return { reason: 'sessionProjections 服务没有 getProjections(session, keys) 或 stateOf(session, key)' }
  }
  return {
    reason: failures.length > 0
      ? `读取会话投影时出错（${failures.join('; ')}）`
      : '这个会话还没有模型选择（先在本会话里发一条消息，让它跑过一轮请求）',
  }
}

/**
 * 从会话投影里读出当前模型（0.3.x 视图 `next`，旧状态 `pending`；最后回退 `lastUsed`）。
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
  const read = readProjectionState(projections, session)
  if (read.state === undefined) {
    return { reason: read.reason ?? '这个会话还没有模型选择（先在本会话里发一条消息，让它跑过一轮请求）' }
  }
  const picked = narrowSelection(read.state.next)
    ?? narrowSelection(read.state.pending)
    ?? narrowSelection(read.state.lastUsed)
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
