/**
 * 插件 client 半边聚合入口：经由 `src/acl/client/` 防腐层装配两个组件的侧栏与槽位。
 *
 * v0.6.0 架构：
 *  - 彻底废除弹窗（不再注册 `conversation.input.dock`）；
 *  - 两个组件（结构化表单、提示词库）均通过防腐层 `mountSidebarTab` 走统一的双级侧栏链路：
 *    `dsh-better-sidebar → DSH 原生右侧栏`；
 *  - 所有对 DSH 宿主（`slots`、`sessions.scope`、`betterSidebar`、`sidebarRightTabs`、`sidebarRight`）
 *    的直接调用全部收口在 `src/acl/client/`。
 */
import { mountSidebarTab } from '../acl/client/sidebar.js'
import { bindSender, mountSlots } from '../acl/client/slots.js'
import type { ClientHostContext, SendPrompt, SidebarSurface, SlotEntry } from '../acl/client/types.js'
import { createLibraryTabSpec, librarySlotEntries } from '../components/library/client.js'
import { createLibraryStore } from '../components/library/client/store.js'
import { createStructuredTabSpec, structuredSlotEntries } from '../components/structured/client.js'
import { createStructuredInputStore } from '../components/structured/client/store.js'
import '../shared/ui/panel.css'

/** 插件硬依赖：只需要槽位注册面（侧栏服务全部可选探测 + `ctx.inject` 等待）。 */
export const inject = ['slots'] as const

/** 聚合两个组件的全部槽位注册清单。 */
export function slotEntries(
  send: SendPrompt,
  surfaces?: { readonly structured?: SidebarSurface; readonly library?: SidebarSurface },
  stores?: {
    readonly structured?: ReturnType<typeof createStructuredInputStore>
    readonly library?: ReturnType<typeof createLibraryStore>
  },
): SlotEntry[] {
  return [
    ...structuredSlotEntries(send, surfaces?.structured, stores?.structured),
    ...librarySlotEntries(send, surfaces?.library, stores?.library),
  ]
}

/**
 * 客户端插件主体。
 * @param ctx - Web Client 宿主上下文。
 */
export function apply(ctx: ClientHostContext): void {
  const send = bindSender(ctx)
  const structuredStore = createStructuredInputStore()
  const libraryStore = createLibraryStore()

  const structuredSurface = mountSidebarTab(ctx, createStructuredTabSpec(structuredStore, send))
  const librarySurface = mountSidebarTab(ctx, createLibraryTabSpec(libraryStore, send))

  mountSlots(
    ctx,
    slotEntries(
      send,
      { structured: structuredSurface, library: librarySurface },
      { structured: structuredStore, library: libraryStore },
    ),
  )
}
