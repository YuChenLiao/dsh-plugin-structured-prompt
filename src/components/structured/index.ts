/**
 * 结构化提示词组件（host 半边）的装载入口。
 *
 * 所有与 DSH 宿主的交互经由 `src/acl/host/` 防腐层完成，本文件只保留瘦入口装配。
 */
import type { HostContext } from '../../acl/host/types.js'
import { registerStructuredPromptTool } from './host/tool.js'
import { registerAssistRoute } from './host/assist.js'
import { registerTaskRewriteRoute } from './host/assist-task.js'
import { narrowConfig } from './host/config.js'

/** host 侧硬依赖：工具注册面。 */
export const inject = ['tools'] as const

export { Config } from './host/config.js'

/**
 * 组件主体。
 * @param ctx - host 上下文。
 * @param config - 装载行配置。
 */
export function apply(ctx: HostContext, config?: unknown): void {
  const narrowed = narrowConfig(config)
  registerStructuredPromptTool(ctx, narrowed)
  registerAssistRoute(ctx, narrowed)
  registerTaskRewriteRoute(ctx, narrowed)
}
