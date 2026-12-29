/**
 * DSH 客户端宿主防腐层：最小客户端宿主接口契约。
 *
 * 所有与 DSH Web Client 宿主（Cordis 上下文、槽位、会话发送、侧栏 tab、客户端 store）
 * 相关的类型均收敛在本文件。组件业务代码只消费本层暴露的抽象能力，不直接碰 `ctx`。
 */

/** 会话作用域上的 `conversation` 服务。 */
export interface ScopedConversation {
  /** 把提示词作为一条用户消息投递进该会话。 */
  send(text: string): Promise<void>
}

/** 会话作用域上下文（`sessions.scope(id)` 返回值）。 */
export interface SessionScope {
  get?(name: string): unknown
  /** 直接属性访问的兼容写法。 */
  readonly conversation?: ScopedConversation
}

/** `sessions` 服务最小面。 */
export interface SessionsService {
  scope?(id: string): SessionScope | undefined
}

/** 槽位注册面最小面。 */
export interface SlotsService {
  inject(key: string, callback: () => void | (() => void)): unknown
  register(options: Record<string, unknown>, component: unknown): unknown
}

/** DSH 客户端上下文最小面。 */
export interface ClientHostContext {
  effect?(factory: () => void | (() => void), label: string): unknown
  get(name: string): unknown
  inject?(deps: readonly string[], callback: (scope: ClientHostContext) => void): unknown
  slots: SlotsService
}

/** 一个槽位注册条目。 */
export interface SlotEntry {
  readonly name: string
  readonly options: Record<string, unknown>
  readonly component: (props: never) => unknown
}

/** 发送结果：让 UI 能明确呈现「已发送」或具体失败原因。 */
export type SendResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string }

/** 把文本发进指定会话的回调（业务组件只拿它，不接触宿主上下文）。 */
export type SendPrompt = (sessionId: string, prompt: string) => Promise<SendResult>

/** 当前生效的侧栏后端（彻底废除弹窗后，只有两种侧栏或不可用）。 */
export type SidebarBackend = 'better-sidebar' | 'native' | 'none'

/** 尝试打开侧栏 tab 的结果。 */
export interface SidebarOpenResult {
  readonly ok: boolean
  readonly reason?: string | undefined
}

/** 单个侧栏 tab 的通用规格（表单与提示词库共用同一套接入机制）。 */
export interface SidebarTabSpec {
  /** better-sidebar 的描述符 id（也是 `openTab({ type })` 的值）。 */
  readonly betterId: string
  /** 原生右侧栏的 tab kind（`openTab(kind)` 的入参）。 */
  readonly nativeKind: string
  /** 原生右侧栏的类型 id（同时是 `sidebar.right.pane.tab` 槽位的 `key`）。 */
  readonly nativeId: string
  /** 显示标题。 */
  readonly title: string
  /** 一句话描述（用于 better-sidebar 与原生 guide 页）。 */
  readonly description: string
  /** 排序权重。 */
  readonly order: number
  /**
   * 渲染 better-sidebar 的 tab 主体。
   * @param sessionId - 当前会话标识。
   */
  readonly renderBetter: (sessionId: string | undefined) => unknown
}

/** 接通后的侧栏通行面。 */
export interface SidebarSurface {
  /**
   * 打开（或聚焦）该 tab。永不抛错；失败时返回 `{ ok: false, reason }`。
   * @param sessionId - 目标会话（better-sidebar 靠它定位；原生忽略）。
   */
  open(sessionId?: string): SidebarOpenResult
  /** 不可用或最近一次失败的可读原因；接通且无故障时为 `undefined`。 */
  note(): string | undefined
  /** 当前生效的后端标识。 */
  backend(): SidebarBackend
}
