/**
 * 输入框底部工具栏里的「结构化输入任务」入口按钮（`conversation.input.left`）。
 *
 * v0.6.0 彻底废除弹窗：
 *  - 点击直接经由防腐层 `open(sessionId)` 在右侧栏打开表单（优先 `dsh-better-sidebar`，
 *    自动降级到 DSH 原生右侧栏）；
 *  - 若当前宿主既无 `dsh-better-sidebar` 也无原生右侧栏（或打开失败），在按钮上明确展示
 *    可读提示（3.5 秒后复位），不静默吞错、不再退回遮罩弹窗；
 *  - 作为会话内常驻组件，同时承接「提示词库 → 转化为表单」的会话隔离补丁交接。
 */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import type { SidebarOpenResult } from '../../../../acl/client/types.js'
import type { StructuredState } from '../../shared/types.js'
import type { FormActions } from '../actions.js'
import { useFormPatch } from './panel-hooks.js'
import s from '../../../../shared/ui/panel.module.css'

const ERROR_HINT_MS = 3500

export interface StructuredInputTriggerProps {
  readonly useStore: SnapshotSelectorHook<StructuredState>
  readonly actions: FormActions
  readonly sessionId?: string | undefined
  readonly open?: ((sessionId?: string) => SidebarOpenResult) | undefined
}

export function StructuredInputTrigger({
  useStore, actions, sessionId, open,
}: StructuredInputTriggerProps): ReactNode {
  // 订阅当前表单必填状态仅作轻微就绪反馈；同时保证 useStore 座位被正常消费。
  const hasContent = useStore(state => state.form.role.trim() !== '' || state.form.goal.trim() !== '')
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

  // 常驻会话级入口，承接来自提示词库侧栏的「转化为表单」交接并拉起表单侧栏。
  useFormPatch(actions, open, sessionId)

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
      data-structured-prompt-trigger=""
      data-dsh-prompt-trigger=""
      className={errorHint !== '' || hasContent ? `${s.trigger} ${s.triggerActive}` : s.trigger}
      title={errorHint !== '' ? errorHint : '结构化输入任务：在右侧栏打开表单'}
      disabled={disabled}
      onMouseDown={(event) => { event.preventDefault() }}
      onClick={() => {
        if (open === undefined) {
          flashError('侧栏服务未接入，无法打开结构化表单')
          return
        }
        const result = open(sessionId)
        if (!result.ok) {
          flashError(result.reason ?? '无法打开右侧栏表单')
        } else {
          setErrorHint('')
        }
      }}
    >
      {errorHint !== '' ? '侧栏不可用' : '结构化输入任务'}
    </button>
  )
}
