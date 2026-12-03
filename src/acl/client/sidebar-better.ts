/**
 * DSH 客户端宿主防腐层：`dsh-better-sidebar` 适配器。
 *
 * 通用化支持任意 `SidebarTabSpec`（表单与提示词库共用）：
 *  - `registerBetter` 注册 `single: true` 的 tab 描述符并返回幂等反注册函数；
 *  - `openBetter` 调用前做三重自证（未被禁用 / 已进注册表 / 有目标会话），
 *    防止 better-sidebar 静默 no-op 导致入口按钮变成「按了没反应」。
 */
import { serviceOf } from './probe.js'
import type { ClientHostContext, SidebarTabSpec } from './types.js'

/** `getSnapshot()` 中用到的部分。 */
interface BetterSnapshot {
  readonly sessionId?: string | undefined
}

/** `ctx.betterSidebar` 服务的最小面。 */
export interface BetterSidebarService {
  registerTab(descriptor: Record<string, unknown>): unknown
  openTab(seed: { type: string }, scope?: { sessionId: string }): void
  isTabEnabled?(id: string): boolean
  getTab?(id: string): unknown
  getSnapshot?(): BetterSnapshot
}

/**
 * 探测 `ctx.betterSidebar` 服务。
 * @param ctx - 客户端宿主上下文。
 * @returns 服务实例，或未安装时 `undefined`。
 */
export function probeBetter(ctx: ClientHostContext | undefined): BetterSidebarService | undefined {
  return serviceOf<BetterSidebarService>(ctx, 'betterSidebar', 'registerTab', 'openTab')
}

/**
 * 向 `dsh-better-sidebar` 注册一个 tab 类型。
 * @param service - better-sidebar 服务。
 * @param spec - tab 规格。
 * @returns 幂等反注册函数。
 */
export function registerBetter(service: BetterSidebarService, spec: SidebarTabSpec): () => void {
  const raw = service.registerTab({
    id: spec.betterId,
    title: () => spec.title,
    description: () => spec.description,
    single: true,
    order: spec.order,
    component: (props: { scope?: { sessionId?: string } }) => spec.renderBetter(props.scope?.sessionId),
  })
  let released = false
  return () => {
    if (released) return
    released = true
    if (typeof raw === 'function') (raw as () => void)()
  }
}

/**
 * 在 `dsh-better-sidebar` 中打开（或聚焦）指定 tab。
 * @param service - better-sidebar 服务。
 * @param spec - tab 规格。
 * @param sessionId - 目标会话（不传时回退侧栏快照里的激活会话）。
 * @throws 若类型被禁用、不在注册表、无可用会话或宿主抛错时抛出。
 */
export function openBetter(
  service: BetterSidebarService,
  spec: SidebarTabSpec,
  sessionId: string | undefined,
): void {
  if (service.isTabEnabled !== undefined && !service.isTabEnabled(spec.betterId)) {
    throw new Error(`「${spec.title}」在 dsh-better-sidebar 设置里已被禁用`)
  }
  if (service.getTab !== undefined && service.getTab(spec.betterId) === undefined) {
    throw new Error(`「${spec.title}」未进入 dsh-better-sidebar 注册表`)
  }
  const target = sessionId ?? service.getSnapshot?.().sessionId
  if (target === undefined) throw new Error('没有可用的会话作用域')
  service.openTab({ type: spec.betterId }, { sessionId: target })
}
