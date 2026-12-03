/**
 * 提示词全高预览视图（方案 A：顶部「编辑 / 预览」双切页的预览页）。
 *
 * 与旧版埋在表单底部且限高 260px 的 `<details>` 不同，这里直接占满侧栏内容区：
 *  - 顶部汇总字数、估算 token 数与必填校验状态；
 *  - 逐段 token 占比条（一眼看出哪一段最吃上下文）；
 *  - 完整成稿正文（无嵌套滚动）。
 */
import type { ReactNode } from 'react'
import type { PromptSection } from '../../shared/prompt.js'
import { estimateTokens } from '../../shared/tokens.js'
import { SmallButton } from '../../../../shared/ui/base.js'
import s from '../../../../shared/ui/panel.module.css'

export interface PreviewProps {
  readonly prompt: string
  readonly sections: readonly PromptSection[]
  readonly missing: readonly string[]
  readonly onBackToEdit: () => void
}

export function Preview({ prompt, sections, missing, onBackToEdit }: PreviewProps): ReactNode {
  const total = estimateTokens(prompt)

  if (prompt === '') {
    return (
      <div data-preview-pane="" className={s.previewEmpty}>
        <p className={s.captionText}>
          尚未填写内容（至少填写「身份」与「目标」即可生成结构化提示词）。
        </p>
        <SmallButton title="回到编辑页填写表单" onClick={onBackToEdit}>
          ← 返回编辑
        </SmallButton>
      </div>
    )
  }

  return (
    <div data-preview-pane="" className={s.previewPane}>
      <div className={s.previewSummaryBar}>
        <span className={s.previewMeta}>
          {`${prompt.length} 字 · 约 ${total} tokens · ${sections.length} 段`}
        </span>
        {missing.length > 0 ? (
          <span className={s.dangerInline}>{`还差必填：${missing.join('、')}`}</span>
        ) : null}
      </div>

      {sections.length === 0 ? null : (
        <ul className={s.previewList}>
          {sections.map((section) => {
            const tokens = estimateTokens(`# ${section.title}\n${section.body}`)
            const percent = total === 0 ? 0 : Math.min(100, Math.round((tokens / total) * 100))
            return (
              <li key={section.title} className={s.previewItem}>
                <div className={s.previewItemRow}>
                  <span>{section.title}</span>
                  <span className={s.previewItemCount}>{`${tokens} tok (${percent}%)`}</span>
                </div>
                <div className={s.previewBarTrack} aria-hidden="true">
                  <div className={s.previewBarFill} style={{ width: `${percent}%` }} />
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <pre data-preview-text="" className={s.previewPreFull}>{prompt}</pre>
    </div>
  )
}
