/**
 * 底部操作栏（适配窄侧栏，稳定紧凑布局）。
 *
 * v0.6.0 升级：
 *  - 「清空」改为两段式确认（首次点变为「确认清空？」，3 秒后自动复位），防止误触清空 17 个字段；
 *  - 支持一键「撤销」（清空 / 套用模板 / 导入 / 自动填充 / 库转化后可立即撤回）；
 *  - 发送态禁用防连点，支持 `notice` 显示「已发送 / 已复制 / 已导出 / 失败原因」。
 */
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode, RefObject } from 'react'
import type { PromptForm } from '../../shared/types.js'
import type { FormActions } from '../actions.js'
import { SmallButton } from '../../../../shared/ui/base.js'
import { TEMPLATES, findTemplate } from '../../shared/templates.js'
import { sectionsTouchedBy } from '../store.js'
import s from '../../../../shared/ui/panel.module.css'

/** 底部操作栏的一次性提示。 */
export interface Notice {
  readonly kind: 'ok' | 'failed'
  readonly text: string
}

const CONFIRM_RESET_MS = 3000

export interface ModalFooterProps {
  readonly actions: FormActions
  readonly canUndo: boolean
  readonly onUndo: () => void
  readonly onExport: () => void
  readonly onImportClick: () => void
  readonly importRef: RefObject<HTMLInputElement | null>
  readonly onImportChange: (event: ChangeEvent<HTMLInputElement>) => void
  readonly onCopy: () => void
  readonly notice: Notice | null
  readonly onSend: () => void
  readonly canSend: boolean
  readonly sending: boolean
  readonly onAppliedTemplate?: (label: string) => void
}

export function ModalFooter({
  actions,
  canUndo,
  onUndo,
  onExport,
  onImportClick,
  importRef,
  onImportChange,
  onCopy,
  notice,
  onSend,
  canSend,
  sending,
  onAppliedTemplate,
}: ModalFooterProps): ReactNode {
  const [confirmReset, setConfirmReset] = useState(false)
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (resetTimer.current !== null) clearTimeout(resetTimer.current)
  }, [])

  const handleResetClick = (): void => {
    if (!confirmReset) {
      setConfirmReset(true)
      if (resetTimer.current !== null) clearTimeout(resetTimer.current)
      resetTimer.current = setTimeout(() => setConfirmReset(false), CONFIRM_RESET_MS)
      return
    }
    if (resetTimer.current !== null) clearTimeout(resetTimer.current)
    setConfirmReset(false)
    actions.reset()
  }

  return (
    <div className={s.modalFoot}>
      <div className={s.footerTools}>
        <select
          className={s.templateSelect}
          value=""
          title="用内置模板填充表单"
          aria-label="用内置模板填充表单"
          onChange={(event) => {
            const picked = findTemplate(event.target.value)
            event.target.value = ''
            if (picked === undefined) return
            const built = picked.build()
            actions.setForm(built as Partial<PromptForm>)
            actions.setAppliedTemplate(picked.id)
            actions.expandSections(sectionsTouchedBy(built))
            onAppliedTemplate?.(picked.label)
          }}
        >
          <option value="">模板…</option>
          {TEMPLATES.map(item => (
            <option key={item.id} value={item.id} title={item.whenToUse}>
              {`${item.label} · ${item.whenToUse}`}
            </option>
          ))}
        </select>
        <SmallButton
          title="从 JSON 导入表单（也接受无版本号的旧导出文件）"
          className={s.compactButton}
          onClick={onImportClick}
        >
          导入
        </SmallButton>
        <input
          ref={importRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={onImportChange}
        />
        <SmallButton
          title="导出当前表单为 JSON（含 schema 版本号）"
          className={s.compactButton}
          onClick={onExport}
        >
          导出
        </SmallButton>
        <SmallButton
          title={confirmReset ? '再次点击将清空全部字段（清空后仍可撤销）' : '清空全部字段'}
          className={confirmReset ? `${s.compactButton} ${s.dangerButton}` : s.compactButton}
          onClick={handleResetClick}
        >
          {confirmReset ? '确认清空？' : '清空'}
        </SmallButton>
        {canUndo ? (
          <SmallButton
            title="撤销上一次清空、模板套用、导入或填充操作"
            className={s.compactButton}
            onClick={onUndo}
          >
            撤销
          </SmallButton>
        ) : null}
      </div>

      <div className={s.footerPrimary}>
        {notice === null ? null : (
          <span
            role="status"
            className={notice.kind === 'ok' ? s.notice : `${s.notice} ${s.noticeFailed}`}
          >
            {notice.text}
          </span>
        )}
        <SmallButton
          title={canSend ? '复制构建好的提示词到剪贴板' : '身份与目标为必填'}
          disabled={!canSend}
          onClick={onCopy}
        >
          复制
        </SmallButton>
        <button
          type="button"
          className={s.primaryButton}
          disabled={!canSend || sending}
          title={canSend ? '把提示词投递进当前会话（Ctrl/Cmd + Enter）' : '身份与目标为必填'}
          onClick={onSend}
        >
          {sending ? '发送中…' : '发送'}
        </button>
      </div>
    </div>
  )
}
