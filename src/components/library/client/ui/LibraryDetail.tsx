/**
 * 提示词库详情视图：返回按钮 + 标题与作者 + 描述 + 原文预览。
 */
import type { ReactNode } from 'react'
import type { LibraryDetail as LibraryDetailModel, LibraryStatus } from '../../shared/library.js'
import { SmallButton } from '../../../../shared/ui/base.js'
import s from '../../../../shared/ui/panel.module.css'

export interface LibraryDetailViewProps {
  readonly status: LibraryStatus
  readonly failure: string
  readonly detail: LibraryDetailModel | null
  readonly onBack: () => void
}

export function LibraryDetailView({
  status, failure, detail, onBack,
}: LibraryDetailViewProps): ReactNode {
  return (
    <>
      <div className={s.searchRow}>
        <SmallButton title="返回检索结果" onClick={onBack}>← 返回</SmallButton>
        <div className={s.detailHeading}>
          <span className={s.detailTitle}>
            {detail === null ? '' : (detail.title === '' ? '(无标题)' : detail.title)}
          </span>
          {detail !== null && detail.author !== '' ? (
            <span className={s.itemAuthor}>{`@${detail.author}`}</span>
          ) : null}
        </div>
      </div>
      {status === 'searching' ? (
        <p role="status" className={s.captionText}>读取全文…</p>
      ) : status === 'failed' ? (
        <p role="status" className={s.dangerCaption}>{failure}</p>
      ) : detail === null ? (
        <p role="status" className={s.captionText}>这条提示词没有可显示的内容</p>
      ) : (
        <>
          {detail.description === '' ? null : <p className={s.captionText}>{detail.description}</p>}
          <pre data-library-content="" className={s.libraryContent}>{detail.content}</pre>
        </>
      )}
    </>
  )
}
