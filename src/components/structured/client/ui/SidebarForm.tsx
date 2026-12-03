/**
 * 右侧栏 tab 里的结构化表单容器（DSH 原生右侧栏与 `dsh-better-sidebar` 共用）。
 */
import type { ReactNode } from 'react'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-store'
import type { SendPrompt } from '../../../../acl/client/types.js'
import type { StructuredState } from '../../shared/types.js'
import type { FormActions } from '../actions.js'
import { findTemplate } from '../../shared/templates.js'
import { FormPanel } from './FormPanel.js'
import { useAssistRunner } from './panel-hooks.js'

export interface StructuredSidebarFormProps {
  readonly useStore: SnapshotSelectorHook<StructuredState>
  readonly actions: FormActions
  readonly send: SendPrompt
  readonly sessionId?: string | undefined
}

export function StructuredSidebarForm({
  useStore, actions, send, sessionId,
}: StructuredSidebarFormProps): ReactNode {
  const view = useStore(state => state.view)
  const form = useStore(state => state.form)
  const collapsed = useStore(state => state.collapsed)
  const appliedTemplate = useStore(state => state.appliedTemplate)
  const assist = useStore(state => state.assist)
  const canUndo = useStore(state => state.undoSnapshot !== null)
  const applied = findTemplate(appliedTemplate)
  const runAssist = useAssistRunner({ form, assist, actions, sessionId })

  if (sessionId === undefined) return null

  return (
    <FormPanel
      view={view}
      onChangeView={next => actions.setView(next)}
      form={form}
      collapsed={collapsed}
      applied={applied}
      canUndo={canUndo}
      actions={actions}
      onSend={prompt => send(sessionId, prompt)}
      assist={assist}
      onBriefChange={brief => actions.setAssistBrief(brief)}
      onAssist={runAssist}
    />
  )
}
