/**
 * 逐条编辑控件：数组字段的增、删、改、上下移序。
 *
 * v0.6.0：支持在条目里按 `Enter` 快速追加下一条（避开输入法组合态），并在窄侧栏下保持布局紧凑不裁切。
 */
import type { KeyboardEvent, ReactNode } from 'react'
import type { ListFieldMeta } from '../../shared/types.js'
import { Field, SmallButton, TextInput } from '../../../../shared/ui/base.js'
import type { FormActions } from '../actions.js'
import s from '../../../../shared/ui/panel.module.css'

export interface ListEditorProps {
  readonly field: ListFieldMeta
  readonly items: readonly string[]
  readonly actions: FormActions
}

export function ListEditor({ field, items, actions }: ListEditorProps): ReactNode {
  const onEnter = (index: number) => (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    if (index !== items.length - 1) return
    event.preventDefault()
    actions.addItem(field.key, '')
  }

  return (
    <Field label={field.label}>
      <div className={s.listColumn}>
        {items.map((item, index) => (
          <div key={`item-${index}`} className={s.listRow}>
            <TextInput
              value={item}
              ariaLabel={`${field.label} 第 ${index + 1} 条`}
              placeholder={field.placeholder}
              onKeyDown={onEnter(index)}
              onChange={value => actions.setItem(field.key, index, value)}
            />
            <div className={s.listRowActions}>
              <SmallButton
                title="上移"
                className={s.compactButton}
                disabled={index === 0}
                onClick={() => actions.moveItem(field.key, index, -1)}
              >
                ↑
              </SmallButton>
              <SmallButton
                title="下移"
                className={s.compactButton}
                disabled={index === items.length - 1}
                onClick={() => actions.moveItem(field.key, index, 1)}
              >
                ↓
              </SmallButton>
              <SmallButton
                title="删除这一条"
                className={s.compactButton}
                onClick={() => actions.removeItem(field.key, index)}
              >
                ×
              </SmallButton>
            </div>
          </div>
        ))}
        <SmallButton
          title="添加一条"
          className={s.listAdd}
          onClick={() => actions.addItem(field.key, '')}
        >
          + 添加一条
        </SmallButton>
      </div>
    </Field>
  )
}
