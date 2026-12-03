/**
 * 提示词库的入口按钮（`conversation.input.left`，`order: 22`）。
 *
 * v0.6.0 彻底废除弹窗：
 *  - 点击经防腐层 `open(sessionId)` 在右侧栏打开提示词库 tab（优先 `dsh-better-sidebar`，
 *    自动降级到 DSH 原生右侧栏）；
 *  - 若当前宿主无侧栏能力或打开失败，在按钮上短暂提示原因（不退回遮罩弹窗）。
 */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import type { SidebarOpenResult } from '../../../../acl/client/types.js'
import type { LibraryState } from '../../shared/library.js'
import type { LibraryComponentActions } from '../actions.js'
import s from '../../../../shared/ui/panel.module.css'

const ERROR_HINT_MS = 3500

export interface LibraryTriggerProps {
  readonly useStore: SnapshotSelectorHook<LibraryState>
  readonly actions: LibraryComponentActions
  readonly sessionId?: string | undefined
  readonly open?: ((sessionId?: string) => SidebarOpenResult) | undefined
}

export function LibraryTrigger({
  useStore, sessionId, open,
}: LibraryTriggerProps): ReactNode {
  const hasResults = useStore(state => state.items.length > 0)
  const [errorHint, setErrorHint] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (timer.current !== undefined) clearTimeout(timer.current)
    }
  }, [])

  const flashError = (reason: string): void => {
    if (!mounted.current) return
    setErrorHint(reason)
    if (timer.current !== undefined) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      if (mounted.current) setErrorHint('')
    }, ERROR_HINT_MS)
  }

  const disabled = sessionId === undefined

  return (
    <button
      type="button"
      data-structured-prompt-library-trigger=""
      data-dsh-prompt-trigger=""
      className={errorHint !== '' || hasResults ? `${s.trigger} ${s.triggerActive}` : s.trigger}
      title={errorHint !== '' ? errorHint : '提示词库：在右侧栏检索公开提示词'}
      disabled={disabled}
      onMouseDown={(event) => { event.preventDefault() }}
      onClick={() => {
        if (open === undefined) {
          flashError('侧栏服务未接入，无法打开提示词库')
          return
        }
        const result = open(sessionId)
        if (!result.ok) {
          flashError(result.reason ?? '无法打开右侧栏提示词库')
        } else {
          setErrorHint('')
        }
      }}
    >
      {errorHint !== '' ? '侧栏不可用' : '提示词库'}
    </button>
  )
}
