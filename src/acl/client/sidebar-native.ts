/**
 * DSH 客户端宿主防腐层：DSH 宿主原生右侧栏（`sidebarRightTabs` + `sidebarRight`）适配器。
 *
 * 通用化支持任意 `SidebarTabSpec`（表单与提示词库共用）：
 *  - 注册类型时附带 `guide` 入口，保证原生右侧栏的发现性与 `dsh-better-sidebar` 对等；
 *  - 升级到 `dsh-better-sidebar` 前关闭**所有**匹配该 `nativeKind` 的原生 tab（不只关当前激活的
 *    一个，优先用 `list()`/`tabs()`，不可用时回退 `active()`），避免残留「内容不可用」空壳。
 */
import { serviceOf } from './probe.js'
import type { ClientHostContext, SidebarTabSpec } from './types.js'

/** 宿主原生右侧栏类型注册表最小面。 */
export interface NativeTabsService {
  register(definition: Record<string, unknown>): unknown
}

/** 单个原生 tab 记录的最小形状。 */
export interface NativeTabRecord {
  readonly id: string
  readonly kind?: string | undefined
}

/** 宿主原生右侧栏操作面最小面。 */
export interface NativeRightService {
  openTab(kind: string): void
  /** DSH 0.4.x：按指定会话打开 tab；该会话视图未就绪时返回 undefined。 */
  openTabIn?(sessionId: string, kind: string): unknown
  /** DSH 0.3.x：当前主列显示的会话快照（undefined 表示没有可见会话）。 */
  readonly mounted?: { getSnapshot?: () => unknown }
  /** DSH 0.3.x 具体 controller 的按会话 tab 读取入口。 */
  tabsIn?(sessionId: string): readonly NativeTabRecord[]
  active?(): NativeTabRecord | undefined
  list?(): readonly NativeTabRecord[]
  tabs?(): readonly NativeTabRecord[]
  close?(tabId: string): void
  /** DSH 0.4.x：关闭指定会话的 tab（不限于当前在屏会话）。 */
  closeIn?(sessionId: string, tabId: string): void
}

/** 原生右侧栏一对服务。 */
export interface NativeSidebarServices {
  readonly tabs: NativeTabsService
  readonly right: NativeRightService
}

/**
 * 探测宿主原生右侧栏。
 * @param ctx - 客户端宿主上下文。
 * @returns 两个服务均具备时返回，否则 `undefined`。
 */
export function probeNative(ctx: ClientHostContext | undefined): NativeSidebarServices | undefined {
  const tabs = serviceOf<NativeTabsService>(ctx, 'sidebarRightTabs', 'register')
  if (tabs === undefined) return undefined
  const right = serviceOf<NativeRightService>(ctx, 'sidebarRight', 'openTab')
  if (right === undefined) return undefined
  return { tabs, right }
}

/**
 * 判断两组原生服务是否指向同一对底层实例（按成员引用比对，避免外层包装对象恒不等）。
 * @param a - 已有服务对。
 * @param b - 新探测到的服务对。
 * @returns 是否完全相同。
 */
export function sameNativeServices(
  a: NativeSidebarServices | undefined,
  b: NativeSidebarServices | undefined,
): boolean {
  return a !== undefined && b !== undefined && a.tabs === b.tabs && a.right === b.right
}

/**
 * 向宿主原生右侧栏注册 tab 类型，并返回幂等反注册函数。
 * @param ctx - 客户端宿主上下文。
 * @param tabs - 类型注册表。
 * @param spec - tab 规格。
 * @returns 幂等反注册函数。
 */
export function registerNativeType(
  ctx: ClientHostContext,
  tabs: NativeTabsService,
  spec: SidebarTabSpec,
): () => void {
  const raw = tabs.register({
    id: spec.nativeId,
    kind: spec.nativeKind,
    priority: 'extension',
    title: () => spec.title,
    guide: [{
      id: spec.nativeId,
      order: spec.order,
      title: () => spec.title,
      description: () => spec.description,
    }],
  })
  let released = false
  const release = (): void => {
    if (released) return
    released = true
    if (typeof raw === 'function') (raw as () => void)()
  }
  try {
    ctx.effect?.(() => release, `structured-prompt: 原生右侧栏 tab（${spec.nativeKind}）`)
  } catch {
    console.warn(`[structured-prompt] 原生 tab 类型未挂上 fiber 释放（${spec.nativeKind}）`)
  }
  return release
}

/**
 * 关闭宿主原生右侧栏里所有匹配该 `nativeKind` 的已打开 tab（防止反注册后变成「内容不可用」空壳）。
 * @param services - 原生服务对。
 * @param nativeKind - tab kind。
 * @param sessionId - 可选目标会话；0.3.x 可借此用 `tabsIn()` 关闭非激活/后台 tab。
 */
export function closeNativeTabsOfKind(
  services: NativeSidebarServices | undefined,
  nativeKind: string,
  sessionId?: string,
): void {
  const right = services?.right
  if (right === undefined || (typeof right.close !== 'function' && typeof right.closeIn !== 'function')) return
  const seen = new Set<string>()
  const collect = (records: readonly NativeTabRecord[] | undefined): void => {
    if (!Array.isArray(records)) return
    for (const rec of records) {
      if (rec !== undefined && rec.kind === nativeKind && typeof rec.id === 'string') {
        seen.add(rec.id)
      }
    }
  }
  let mountedSession: unknown
  try {
    mountedSession = typeof right.mounted?.getSnapshot === 'function'
      ? right.mounted.getSnapshot()
      : undefined
  } catch {
    mountedSession = undefined
  }
  const targetSession = sessionId ?? (typeof mountedSession === 'string' ? mountedSession : undefined)
  if (targetSession !== undefined) collect(right.tabsIn?.(targetSession))
  collect(right.list?.())
  collect(right.tabs?.())
  const active = right.active?.()
  if (active !== undefined && active.kind === nativeKind && typeof active.id === 'string') {
    seen.add(active.id)
  }
  for (const id of seen) {
    try {
      if (targetSession !== undefined && typeof right.closeIn === 'function') {
        right.closeIn(targetSession, id)
      } else if (typeof right.close === 'function') {
        right.close(id)
      }
    } catch (error) {
      console.warn(`[structured-prompt] 关闭原生 tab 失败（${id}）：`, error)
    }
  }
}

/**
 * 打开（或聚焦）原生右侧栏 tab。
 * @param services - 原生服务对。
 * @param spec - tab 规格。
 * @param sessionId - 可选目标会话；0.4.x 可借此优先走 `openTabIn()`。
 */
export function openNative(
  services: NativeSidebarServices,
  spec: SidebarTabSpec,
  sessionId?: string,
): void {
  const right = services.right
  if (sessionId !== undefined && typeof right.openTabIn === 'function') {
    const opened = right.openTabIn(sessionId, spec.nativeKind)
    if (opened !== undefined) return
  }
  if (typeof right.mounted?.getSnapshot === 'function') {
    const mountedSession = right.mounted.getSnapshot()
    if (mountedSession === undefined || mountedSession === null) {
      throw new Error('当前没有可见会话，无法打开原生右侧栏')
    }
  }
  right.openTab(spec.nativeKind)
}
