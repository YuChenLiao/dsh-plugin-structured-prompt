/**
 * 右侧栏 tab 里的提示词库容器（DSH 原生右侧栏与 `dsh-better-sidebar` 共用）。
 */
import type { ReactNode } from 'react'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import type { SendPrompt } from '../../../../acl/client/types.js'
import type { LibraryState } from '../../shared/library.js'
import type { LibraryComponentActions } from '../actions.js'
import { LibraryPanel } from './LibraryPanel.js'

export interface LibrarySidebarPanelProps {
  readonly useStore: SnapshotSelectorHook<LibraryState>
  readonly actions: LibraryComponentActions
  readonly send: SendPrompt
  readonly sessionId?: string | undefined
}

export function LibrarySidebarPanel({
  useStore, actions, send, sessionId,
}: LibrarySidebarPanelProps): ReactNode {
  const library = useStore(state => state)
  if (sessionId === undefined) return null
  return (
    <LibraryPanel
      library={library}
      actions={actions}
      onSend={text => send(sessionId, text)}
      sessionId={sessionId}
    />
  )
}
