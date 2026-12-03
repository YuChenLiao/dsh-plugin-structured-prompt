/**
 * 提示词库列表视图：搜索表单（支持回车检索）+ 状态行 + 结果列表 + 加载更多。
 */
import type { FormEvent, ReactNode } from 'react'
import type { LibraryState } from '../../shared/library.js'
import type { LibraryComponentActions } from '../actions.js'
import { SmallButton, TextInput } from '../../../../shared/ui/base.js'
import s from '../../../../shared/ui/panel.module.css'

export interface LibraryListProps {
  readonly library: LibraryState
  readonly actions: LibraryComponentActions
  readonly onSearch: () => void
  readonly onLoadMore: () => void
  readonly onOpen: (id: string) => void
}

export function LibraryList({
  library, actions, onSearch, onLoadMore, onOpen,
}: LibraryListProps): ReactNode {
  const searching = library.status === 'searching'
  const canLoadMore = library.status === 'ready'
    && !library.loadingMore
    && library.items.length > 0
    && library.total > library.items.length

  const statusLine = (() => {
    if (searching) return '检索中…'
    if (library.status === 'failed') return library.failure
    if (library.status !== 'ready') return '输入关键词按回车或点「检索」；留空可列出最新提示词'
    if (library.items.length === 0) return '没有命中任何提示词'
    return library.total > library.items.length
      ? `共 ${library.total} 条，已显示 ${library.items.length} 条`
      : `命中 ${library.items.length} 条`
  })()

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (!searching) onSearch()
  }

  return (
    <>
      <form className={s.searchRow} onSubmit={handleSubmit}>
        <div className={s.grow}>
          <TextInput
            value={library.query}
            ariaLabel="检索提示词"
            placeholder="例如：code review、文章大纲、SQL 优化"
            onChange={value => actions.patch({ query: value })}
          />
        </div>
        <button
          type="submit"
          className={s.button}
          title="检索提示词库"
          disabled={searching}
        >
          {searching ? '检索中…' : '检索'}
        </button>
      </form>
      <p
        role="status"
        className={library.status === 'failed' ? s.dangerCaption : s.captionText}
      >
        {statusLine}
      </p>
      <div data-library-list="" className={s.libraryList}>
        {library.items.map(item => (
          <button
            key={item.id}
            type="button"
            data-library-item={item.id}
            className={s.itemButton}
            title="查看全文"
            onClick={() => onOpen(item.id)}
          >
            <span className={s.itemTitle}>
              {item.title === '' ? '(无标题)' : item.title}
            </span>
            {item.description === '' ? null : (
              <span className={s.itemDescription}>
                {item.description}
              </span>
            )}
            {item.author === '' ? null : (
              <span className={s.itemAuthor}>
                {`@${item.author}`}
              </span>
            )}
          </button>
        ))}
      </div>
      {canLoadMore || library.loadingMore ? (
        <SmallButton
          title="加载下一页提示词"
          className={s.listAdd}
          disabled={library.loadingMore}
          onClick={onLoadMore}
        >
          {library.loadingMore ? '加载中…' : '加载更多'}
        </SmallButton>
      ) : null}
    </>
  )
}
