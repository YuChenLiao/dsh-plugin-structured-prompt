/**
 * `dsh-better-sidebar` 里结构化表单 tab 的薄包装：
 * 通过防腐层 `useStoreHookFor` 拿到独立 `eq` 记忆槽的 `useStore`，再交给共享的 `StructuredSidebarForm`。
 */
import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { useStoreHookFor } from '../../../../acl/client/store.js'
import type { SendPrompt } from '../../../../acl/client/types.js'
import type { StructuredInputStore } from '../store.js'
import { StructuredSidebarForm } from './SidebarForm.js'

export interface StructuredBetterTabProps {
  readonly store: StructuredInputStore
  readonly send: SendPrompt
  readonly sessionId?: string | undefined
}

export function StructuredBetterTab({ store, send, sessionId }: StructuredBetterTabProps): ReactNode {
  const instance = useMemo(() => store.create(sessionId), [store, sessionId])
  const useStore = useStoreHookFor(instance)
  return (
    <StructuredSidebarForm
      useStore={useStore}
      actions={instance.actions}
      send={send}
      sessionId={sessionId}
    />
  )
}
