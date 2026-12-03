/**
 * 结构化提示词组件（client 半边）的槽位注册与侧栏规格。
 *
 * v0.6.0 彻底废除弹窗：
 *  - 不再注册 `conversation.input.dock` 弹窗槽位；
 *  - 表单只挂侧栏 tab（优先 `dsh-better-sidebar`，自动降级到 DSH 原生右侧栏 `sidebar.right.pane.tab`）；
 *  - 输入区左工具栏保留两条入口：`order: 20`（结构化输入任务）与 `order: 21`（任务扩写）。
 */
import { createElement } from 'react'
import { SIDEBAR_TAB_SLOT } from '../../acl/client/slots.js'
import type { SendPrompt, SidebarSurface, SidebarTabSpec, SlotEntry } from '../../acl/client/types.js'
import { createStructuredInputStore } from './client/store.js'
import type { StructuredInputStore } from './client/store.js'
import { StructuredBetterTab } from './client/ui/BetterTab.js'
import { StructuredSidebarForm } from './client/ui/SidebarForm.js'
import { TaskTrigger } from './client/ui/TaskTrigger.js'
import { StructuredInputTrigger } from './client/ui/Trigger.js'

/** better-sidebar 的描述符 id。 */
export const STRUCTURED_BETTER_TAB_ID = 'dsh-plugin-structured-prompt:form'

/** 原生右侧栏的 tab kind。 */
export const STRUCTURED_NATIVE_KIND = 'structured-prompt-form'

/** 原生右侧栏的类型 id（同时是 `sidebar.right.pane.tab` 槽位 key）。 */
export const STRUCTURED_NATIVE_TAB_ID = 'dsh-plugin-structured-prompt/structured-prompt-form'

/**
 * 构造结构化表单的侧栏 tab 规格（交给防腐层 `mountSidebarTab`）。
 * @param store - 结构化表单 store 句柄。
 * @param send - 会话发送链路。
 * @returns 侧栏规格。
 */
export function createStructuredTabSpec(
  store: StructuredInputStore,
  send: SendPrompt,
): SidebarTabSpec {
  return {
    betterId: STRUCTURED_BETTER_TAB_ID,
    nativeKind: STRUCTURED_NATIVE_KIND,
    nativeId: STRUCTURED_NATIVE_TAB_ID,
    title: '结构化提示词',
    description: '把一句话任务拼成结构化提示词',
    order: 60,
    renderBetter: sessionId => createElement(StructuredBetterTab, { store, send, sessionId }),
  }
}

/**
 * 结构化组件的槽位注册清单（无弹窗槽位）。
 * @param sendPrompt - 发送回调。
 * @param surface - 侧栏通行面。
 * @param store - store 句柄。
 * @returns 槽位注册清单：入口两条 + 原生右侧栏 tab 主体一条。
 */
export function structuredSlotEntries(
  sendPrompt: SendPrompt,
  surface?: SidebarSurface,
  store?: StructuredInputStore,
): SlotEntry[] {
  const handle = store ?? createStructuredInputStore()
  const open = surface === undefined ? undefined : (sessionId?: string) => surface.open(sessionId)
  return [
    {
      name: 'conversation.input.left',
      options: {
        name: 'conversation.input.left',
        id: 'structured-prompt',
        order: 20,
        store: handle,
        ...(open === undefined ? {} : { inject: () => ({ open }) }),
      },
      component: StructuredInputTrigger as SlotEntry['component'],
    },
    {
      name: 'conversation.input.left',
      options: { name: 'conversation.input.left', id: 'structured-prompt-task', order: 21 },
      component: TaskTrigger as SlotEntry['component'],
    },
    {
      name: SIDEBAR_TAB_SLOT,
      options: {
        name: SIDEBAR_TAB_SLOT,
        key: STRUCTURED_NATIVE_TAB_ID,
        store: handle,
        inject: (sessionId: string) => ({ sessionId, send: sendPrompt }),
      },
      component: StructuredSidebarForm as SlotEntry['component'],
    },
  ]
}
