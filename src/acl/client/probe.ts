/**
 * DSH 客户端宿主防腐层：可选服务探测。
 *
 * 探测永不抛错（`ctx.get` 在未挂载时可能返回 `undefined` 或抛错），并给出供诊断文案
 * 展示的「服务可用性摘要」。
 */
import type { ClientHostContext } from './types.js'

/**
 * 从上下文里取一个「必须带指定方法」的服务。
 * @param ctx - 客户端宿主上下文。
 * @param name - 服务名。
 * @param methods - 必须为函数的成员名。
 * @returns 满足条件的服务实例，否则 `undefined`。
 */
export function serviceOf<T>(
  ctx: ClientHostContext | undefined,
  name: string,
  ...methods: readonly string[]
): T | undefined {
  if (ctx === undefined || ctx === null || typeof ctx.get !== 'function') return undefined
  let value: unknown
  try {
    value = ctx.get(name)
  } catch {
    return undefined
  }
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  for (const method of methods) {
    if (typeof record[method] !== 'function') return undefined
  }
  return value as T
}

/**
 * 把一组可选服务的探测状态压成一句可读证据（例如 `betterSidebar=无 / sidebarRightTabs=有`）。
 * @param ctx - 客户端宿主上下文。
 * @param entries - `[服务名, 必需方法...]` 清单。
 * @returns 摘要文本。
 */
export function describeServices(
  ctx: ClientHostContext | undefined,
  entries: readonly (readonly [string, ...string[]])[],
): string {
  return entries
    .map(([name, ...methods]) => `${name}=${serviceOf(ctx, name, ...methods) === undefined ? '无' : '有'}`)
    .join(' / ')
}
