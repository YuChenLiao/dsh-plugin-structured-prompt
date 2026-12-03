/**
 * 提示词库组件（host 半边）的装载入口。
 *
 * 所有宿主访问经由 `src/acl/host/` 防腐层完成；本组件没有硬依赖。
 */
import type { HostContext } from '../../acl/host/types.js'
import { registerLibraryRoute } from './host/library.js'
import { narrowConfig } from './host/config.js'

/** host 侧依赖：本组件不需要任何硬依赖。 */
export const inject = [] as const

export { Config } from './host/config.js'

/**
 * 组件主体。
 * @param ctx - host 上下文。
 * @param config - 装载行配置。
 */
export function apply(ctx: HostContext, config?: unknown): void {
  registerLibraryRoute(ctx, narrowConfig(config))
}
