/**
 * `dsh-better-sidebar` 里提示词库 tab 的薄包装：
 * 通过防腐层 `useStoreHookFor` 拿到独立 `eq` 记忆槽的 `useStore`，交给 `LibrarySidebarPanel`。
 */
import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { useStoreHookFor } from '../../../../acl/client/store.js'
import type { SendPrompt } from '../../../../acl/client/types.js'
import type { LibraryStore } from '../store.js'
import { LibrarySidebarPanel } from './SidebarLibrary.js'

export interface LibraryBetterTabProps {
  readonly store: LibraryStore
  readonly send: SendPrompt
  readonly sessionId?: string | undefined
}

export function LibraryBetterTab({ store, send, sessionId }: LibraryBetterTabProps): ReactNode {
  const instance = useMemo(() => store.create(sessionId), [store, sessionId])
  const useStore = useStoreHookFor(instance)
  return (
    <LibrarySidebarPanel
      useStore={useStore}
      actions={instance.actions}
      send={send}
      sessionId={sessionId}
    />
  )
}
