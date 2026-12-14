/**
 * DSH 服务端宿主防腐层：会话 / Agent 查找（兼容 0.2.x 与 0.3.x）。
 *
 * 优先走 DSH 0.3.x 的活跃 Agent 注册表（`ctx.agents.get(sessionId)`）；旧宿主没有
 * `agents` 服务（或没有 `get` 方法）时，回退到原来的 `sessions.get / scope` 查找。
 * 一旦宿主提供了 `agents.get`，查询返回 undefined 就表示当前没有活跃 Agent，不再
 * 拿 Session 冒充 parent —— 0.3.0 的 `subagents.startActivation` 会校验二者身份。
 */
import { firstService } from './runtime.js'
import type { LookupContext } from './types.js'

/** 归一化上下文列表（兼容单上下文入参）。 */
export function normalizeContexts(contexts: readonly LookupContext[] | LookupContext): LookupContext[] {
  const list = Array.isArray(contexts) ? contexts : [contexts]
  return list.filter((item): item is LookupContext => item !== undefined && item !== null)
}

/**
 * Session 鸭子类型判据（旧宿主回退用）。
 * @param value - 候选值。
 * @returns 是否像一个可作为父级的 Session。
 */
export function isSessionLike(value: unknown): boolean {
  return typeof value === 'object' && value !== null
    && typeof (value as { append?: unknown }).append === 'function'
}

/**
 * 按 id 从上下文列表探测出 Session（所有宿主调用均包 `try/catch`）。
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
 * 查找可作为子代理 parent 的活跃 Agent；旧宿主没有 `agents` 入口时回退到 Session。
 *
 * - 新宿主：`ctx.agents.get(sessionId)` 返回 Agent；查询不到就是没有活跃 Agent，不伪造。
 * - 旧宿主：没有 `agents` 服务或没有 `get` 方法，继续使用原来的 `findSession`。
 * @param contexts - 上下文列表。
 * @param sessionId - 目标会话。
 * @returns Agent（或旧宿主的 Session），取不到时为 `undefined`。
 */
export function findAgent(
  contexts: readonly LookupContext[] | LookupContext,
  sessionId: string,
): unknown {
  const live = normalizeContexts(contexts)
  const agents = firstService<Record<string, unknown>>(live, 'agents')
  const get = agents?.['get']
  if (agents !== undefined && typeof get === 'function') {
    try {
      const value = (get as (id: string) => unknown).call(agents, sessionId)
      if (typeof value === 'object' && value !== null) return value
    } catch {
      // 活跃 Agent 查询抛错：不回退到 Session，由调用方返回可读失败
    }
    return undefined
  }
  return findSession(live, sessionId)
}
