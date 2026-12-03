/**
 * 表单顶部栏：双页签「编辑 / 预览（约 N tok）」+ 必填缺失提示。
 *
 * 表单现在完全运行在侧栏 tab 里，tab 自身已展示「结构化提示词」标题，因此头部不再重复
 * 占一行大标题，而是把最黄金的位置交给「编辑 / 预览」切换，彻底解决长表单要滚到底看预览的痛点。
 */
import type { ReactNode } from 'react'
import type { FormView } from '../../shared/types.js'
import s from '../../../../shared/ui/panel.module.css'

export interface FormHeaderProps {
  readonly view: FormView
  readonly onChangeView: (view: FormView) => void
  readonly totalTokens: number
  readonly charCount: number
  readonly missing: readonly string[]
}

export function FormHeader({
  view, onChangeView, totalTokens, charCount, missing,
}: FormHeaderProps): ReactNode {
  const previewLabel = charCount === 0 ? '预览' : `预览 · 约 ${totalTokens} tok`
  return (
    <div className={s.modalHead}>
      <div className={s.segmented} role="tablist" aria-label="表单视图">
        <button
          type="button"
          role="tab"
          data-form-tab="edit"
          aria-selected={view === 'edit'}
          className={view === 'edit' ? `${s.segmentBtn} ${s.segmentBtnActive}` : s.segmentBtn}
          onClick={() => onChangeView('edit')}
        >
          编辑
        </button>
        <button
          type="button"
          role="tab"
          data-form-tab="preview"
          aria-selected={view === 'preview'}
          className={view === 'preview' ? `${s.segmentBtn} ${s.segmentBtnActive}` : s.segmentBtn}
          onClick={() => onChangeView('preview')}
        >
          {previewLabel}
        </button>
      </div>
      {missing.length > 0 ? (
        <span className={s.modalHint} title={`还差必填：${missing.join('、')}`}>
          {`还差：${missing.join('、')}`}
        </span>
      ) : null}
    </div>
  )
}
