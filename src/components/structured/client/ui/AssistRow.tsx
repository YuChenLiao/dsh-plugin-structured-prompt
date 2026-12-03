/**
 * 自动填充的一行：一句话需求 + 触发按钮 + 状态说明。
 *
 * v0.6.0：支持在需求输入框按 `Enter` 直接发起自动填充（避开输入法组合态），并在成功完成时给出明确反馈。
 */
import type { KeyboardEvent, ReactNode } from 'react'
import type { AssistState } from '../../shared/types.js'
import { SmallButton, TextInput } from '../../../../shared/ui/base.js'
import s from '../../../../shared/ui/panel.module.css'

export interface AssistRowProps {
  readonly assist: AssistState
  readonly onBriefChange: (brief: string) => void
  readonly onAssist: () => void
}

export function AssistRow({ assist, onBriefChange, onAssist }: AssistRowProps): ReactNode {
  const running = assist.status === 'running'
  const canRun = !running && assist.brief.trim() !== ''
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    if (!canRun) return
    event.preventDefault()
    onAssist()
  }

  return (
    <>
      <div className={s.row} data-assist-status={assist.status}>
        <div className={s.grow}>
          <TextInput
            value={assist.brief}
            ariaLabel="一句话需求（自动填充）"
            placeholder="一句话描述要做的事，回车即可自动填充…"
            onKeyDown={onKeyDown}
            onChange={onBriefChange}
          />
        </div>
        <SmallButton
          title="调用模型把这句话扩写成表单字段（不进入对话上下文）"
          disabled={!canRun}
          onClick={onAssist}
        >
          {running ? '生成中…' : '自动填充'}
        </SmallButton>
      </div>
      {assist.error === '' ? null : (
        <p role="status" className={s.dangerCaption}>{assist.error}</p>
      )}
      {assist.warnings.length > 0 ? (
        <p role="note" className={s.captionText}>
          {`已填充；忽略了 ${assist.warnings.length} 处不合法内容：${assist.warnings.join('；')}`}
        </p>
      ) : assist.status === 'done' ? (
        <p role="status" className={s.captionText}>
          已按需求更新表单字段（可在下方核对或点底栏撤销）
        </p>
      ) : null}
    </>
  )
}
