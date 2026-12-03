/**
 * 可折叠分组容器：标题行 + 内容。
 *
 * v0.6.0 升级：
 *  - `collapsible: false` 时渲染语义 `<div>` 而非无反应的 `<button>`（修复 A11y）；
 *  - 支持 `badge` 非空摘要徽标（如 `3 项` / `JSON · 6 字段`），折叠态下也能一眼看到已填内容。
 */
import type { ReactNode } from 'react'
import type { SectionMeta } from '../../shared/types.js'
import s from '../../../../shared/ui/panel.module.css'

export interface CollapsibleSectionProps {
  readonly meta: SectionMeta
  readonly collapsed: boolean
  readonly onToggle: () => void
  readonly badge?: string | undefined
  readonly children: ReactNode
}

export function CollapsibleSection({
  meta, collapsed, onToggle, badge, children,
}: CollapsibleSectionProps): ReactNode {
  const open = meta.collapsible !== true || !collapsed
  const titleNode = (
    <span className={s.sectionTitleGroup}>
      <span>{meta.title}</span>
      {badge !== undefined && badge !== '' ? <span className={s.sectionBadge}>{badge}</span> : null}
    </span>
  )
  return (
    <div className={s.section}>
      {meta.collapsible === true ? (
        <button
          type="button"
          className={s.sectionHead}
          aria-expanded={open}
          onClick={onToggle}
        >
          {titleNode}
          <span className={s.sectionToggleMark}>{open ? '▾' : '▸'}</span>
        </button>
      ) : (
        <div className={s.sectionHeadStatic}>{titleNode}</div>
      )}
      {open ? <div className={s.sectionBody}>{children}</div> : null}
    </div>
  )
}
