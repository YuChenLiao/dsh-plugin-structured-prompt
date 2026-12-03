/**
 * 「输出与兜底」分组：格式类型 → 格式说明 → 字段级说明 → 语言语气 → 兜底 → 示例。
 *
 * v0.6.0：当手写 `outputSpec` 覆盖了所选格式类型时，在提示旁提供「重置为默认骨架」快捷按钮。
 */
import type { ReactNode } from 'react'
import type { OutputFormat, PromptForm } from '../../../shared/types.js'
import type { FormActions } from '../../actions.js'
import { ChipGroup, Field, SmallButton, TextArea, TextInput } from '../../../../../shared/ui/base.js'
import { ListEditor } from '../ListEditor.js'
import { LIST_FIELDS, OUTPUT_FORMAT_OPTIONS } from '../config.js'
import { applyFormatChoice, formatSpecStatus, resolveSkeleton } from '../../../shared/format.js'
import s from '../../../../../shared/ui/panel.module.css'

export interface OutputSectionProps {
  readonly form: PromptForm
  readonly actions: FormActions
}

export function OutputSection({ form, actions }: OutputSectionProps): ReactNode {
  const fields = LIST_FIELDS['fields']
  const shadowed = form.outputFormat !== ''
    && formatSpecStatus(form.outputSpec, form.outputFormat) === 'detached'

  const pickFormat = (value: OutputFormat): void => {
    actions.setField('outputFormat', value)
    actions.setField('outputSpec', applyFormatChoice(form.outputSpec, value))
  }

  return (
    <>
      <Field label="输出格式类型">
        <ChipGroup
          ariaLabel="输出格式类型"
          options={OUTPUT_FORMAT_OPTIONS}
          value={form.outputFormat}
          onPick={value => pickFormat(value as OutputFormat)}
        />
      </Field>
      {shadowed ? (
        <div className={s.inlineHintRow}>
          <p role="status" className={s.captionText}>
            格式类型已不生效：下面是手写的输出格式说明，它才是最终契约。
          </p>
          <SmallButton
            title="用当前所选格式的默认骨架替换手写说明"
            className={s.compactButton}
            onClick={() => actions.setField('outputSpec', resolveSkeleton(form.outputFormat))}
          >
            重置骨架
          </SmallButton>
        </div>
      ) : null}
      <Field label="输出格式说明">
        <TextArea
          value={form.outputSpec}
          ariaLabel="输出格式说明"
          placeholder="留空时：有「字段说明」则直接按所选格式生成真字段，否则用默认骨架"
          onChange={value => actions.setField('outputSpec', value)}
        />
      </Field>
      {fields === undefined ? null : (
        <ListEditor field={fields} items={form.fields} actions={actions} />
      )}
      <Field label="语言与语气">
        <TextInput
          value={form.languageTone}
          ariaLabel="语言与语气"
          placeholder="例如：中文，简洁直接，面向工程师"
          onChange={value => actions.setField('languageTone', value)}
        />
      </Field>
      <Field label="数据不足时的行为">
        <TextArea
          value={form.fallback}
          ariaLabel="数据不足时的行为"
          placeholder={'例如：若关键指标或阈值任一缺失，severity 返回 "info"，并在 data_gaps 中列出缺失项。禁止编造数值。'}
          onChange={value => actions.setField('fallback', value)}
        />
      </Field>
      <Field label="少样本示例">
        <TextArea
          value={form.examples}
          ariaLabel="少样本示例"
          placeholder="给 1-2 个输入/输出对照示例"
          onChange={value => actions.setField('examples', value)}
        />
      </Field>
    </>
  )
}
