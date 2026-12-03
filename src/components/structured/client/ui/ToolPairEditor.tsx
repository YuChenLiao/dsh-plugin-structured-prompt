/**
 * 手动策略的工具编辑：工具名与用途按索引配对增删。
 *
 * v0.6.0：窄侧栏（@container max-width: 440px）下通过 `.toolRow` 自动转为两行堆叠卡片，
 * 避免工具名与用途输入框被挤扁。
 */
import type { ReactNode } from 'react'
import type { PromptForm } from '../../shared/types.js'
import { Field, SmallButton, TextInput } from '../../../../shared/ui/base.js'
import type { FormActions } from '../actions.js'
import s from '../../../../shared/ui/panel.module.css'

export interface ToolPairEditorProps {
  readonly form: PromptForm
  readonly actions: FormActions
}

export function ToolPairEditor({ form, actions }: ToolPairEditorProps): ReactNode {
  const names = form.callableTools
  const slots = form.toolSlots
  return (
    <Field label="可调用的工具（工具名 + 用途）">
      <div className={s.listColumn}>
        {names.map((name, index) => (
          <div key={`tool-${index}`} className={s.toolRow}>
            <div className={s.toolRowTop}>
              <TextInput
                value={name}
                ariaLabel={`第 ${index + 1} 个工具名`}
                placeholder="工具名，例如 query_metrics"
                onChange={value => actions.setItem('callableTools', index, value)}
              />
              <SmallButton title="删除这一行" onClick={() => actions.removeTool(index)}>
                ×
              </SmallButton>
            </div>
            <TextInput
              value={slots[index] ?? ''}
              ariaLabel={`第 ${index + 1} 个工具的用途`}
              placeholder="用途（可留空）"
              onChange={value => actions.setItem('toolSlots', index, value)}
            />
          </div>
        ))}
        <SmallButton
          title="添加一个工具"
          className={s.listAdd}
          onClick={() => actions.addTool()}
        >
          + 添加一个工具
        </SmallButton>
        {names.length === 0
          ? (
            <div className={s.toolHint}>
              尚未点名任何工具。手动策略下模型只被允许调用这里列出的工具。
            </div>
          )
          : null}
      </div>
    </Field>
  )
}
