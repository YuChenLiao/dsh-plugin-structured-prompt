/**
 * 提示词库组件（client 半边）的槽位注册与侧栏规格。
 *
 * v0.6.0 彻底废除弹窗：
 *  - 不再注册 `conversation.input.dock` 弹窗槽位；
 *  - 与结构化表单完全同构：优先挂 `dsh-better-sidebar`，自动降级到 DSH 原生右侧栏 `sidebar.right.pane.tab`；
 *  - 工具栏入口 `order: 22`（紧跟 20 结构化输入任务、21 任务扩写，消除旧版与 21 的冲突）。
 */
import { createElement } from 'react'
import { SIDEBAR_TAB_SLOT } from '../../acl/client/slots.js'
import type { SendPrompt, SidebarSurface, SidebarTabSpec, SlotEntry } from '../../acl/client/types.js'
import { createLibraryStore } from './client/store.js'
import type { LibraryStore } from './client/store.js'
import { LibraryBetterTab } from './client/ui/BetterTab.js'
import { LibrarySidebarPanel } from './client/ui/SidebarLibrary.js'
import { LibraryTrigger } from './client/ui/Trigger.js'

/** better-sidebar 的描述符 id。 */
export const LIBRARY_BETTER_TAB_ID = 'dsh-plugin-structured-prompt:library'

/** 原生右侧栏的 tab kind。 */
export const LIBRARY_NATIVE_KIND = 'structured-prompt-library'

/** 原生右侧栏的类型 id（同时是 `sidebar.right.pane.tab` 槽位 key）。 */
export const LIBRARY_NATIVE_TAB_ID = 'dsh-plugin-structured-prompt/structured-prompt-library'

/**
 * 构造提示词库的侧栏 tab 规格（交给防腐层 `mountSidebarTab`）。
 * @param store - 提示词库 store 句柄。
 * @param send - 会话发送链路。
 * @returns 侧栏规格。
 */
export function createLibraryTabSpec(store: LibraryStore, send: SendPrompt): SidebarTabSpec {
  return {
    betterId: LIBRARY_BETTER_TAB_ID,
    nativeKind: LIBRARY_NATIVE_KIND,
    nativeId: LIBRARY_NATIVE_TAB_ID,
    title: '提示词库',
    description: '检索公开提示词库，预览、发送或转化为结构化表单',
    order: 61,
    renderBetter: sessionId => createElement(LibraryBetterTab, { store, send, sessionId }),
  }
}

/**
 * 提示词库组件的槽位注册清单（无弹窗槽位）。
 * @param sendPrompt - 发送回调。
 * @param surface - 侧栏通行面。
 * @param store - store 句柄。
 * @returns 槽位注册清单：入口一条 + 原生右侧栏 tab 主体一条。
 */
export function librarySlotEntries(
  sendPrompt: SendPrompt,
  surface?: SidebarSurface,
  store?: LibraryStore,
): SlotEntry[] {
  const handle = store ?? createLibraryStore()
  const open = surface === undefined ? undefined : (sessionId?: string) => surface.open(sessionId)
  return [
    {
      name: 'conversation.input.left',
      options: {
        name: 'conversation.input.left',
        id: 'prompt-library',
        order: 22,
        store: handle,
        ...(open === undefined ? {} : { inject: () => ({ open }) }),
      },
      component: LibraryTrigger as SlotEntry['component'],
    },
    {
      name: SIDEBAR_TAB_SLOT,
      options: {
        name: SIDEBAR_TAB_SLOT,
        key: LIBRARY_NATIVE_TAB_ID,
        store: handle,
        inject: (sessionId: string) => ({ sessionId, send: sendPrompt }),
      },
      component: LibrarySidebarPanel as SlotEntry['component'],
    },
  ]
}
