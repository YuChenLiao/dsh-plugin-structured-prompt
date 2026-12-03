/**
 * 提示词库组件的会话状态（经防腐层 `defineScopedStore` 按 `scopeKey` 去重缓存）。
 *
 * v0.6.0 彻底废除弹窗后，移除 `open` / `close` 与 `active`，由侧栏 tab 自身管理开合；
 * 缓存实例保证入口按钮、原生右侧栏 tab、better-sidebar tab 共享同一份检索状态。
 */
import type { StoreHandle } from '@deepseek-ai/dsh-client-store'
import { defineScopedStore } from '../../../acl/client/store.js'
import { createLibraryState } from '../shared/library.js'
import type { LibraryState } from '../shared/library.js'

export interface LibraryComponentActionsDecl {
  /** 局部更新状态：请求开始 / 结果 / 分页 / 失败都经它落下。 */
  patch(draft: LibraryState, patch: Partial<LibraryState>): void
  /** 回到列表视图。 */
  backToList(draft: LibraryState): void
}

export type LibraryStore = StoreHandle<LibraryState, LibraryComponentActionsDecl>

export function createLibraryStore(): LibraryStore {
  return defineScopedStore<LibraryState, LibraryComponentActionsDecl>({
    init: createLibraryState,
    actions: {
      patch: (draft, patch) => { Object.assign(draft, patch) },
      backToList: (draft) => {
        draft.selectedId = ''
        draft.detail = null
        draft.detailStatus = 'idle'
        draft.failure = ''
      },
    },
  })
}
