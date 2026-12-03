/**
 * 结构化表单本体（纯侧栏形态，彻底废除弹窗）。
 * 顶部双切页切换编辑/全高预览 + 唯一滚动内容区 + 紧凑底栏。
 */
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent, ReactNode } from 'react'
import type { SendResult } from '../../../../acl/client/types.js'
import type { AssistState, FormView, PromptForm, PromptTemplate } from '../../shared/types.js'
import type { FormActions } from '../actions.js'
import { CollapsibleSection } from './CollapsibleSection.js'
import { FormHeader } from './FormHeader.js'
import { ModalFooter } from './ModalFooter.js'
import type { Notice } from './ModalFooter.js'
import { Preview } from './Preview.js'
import { copyText } from '../../../../shared/ui/clipboard.js'
import { SECTIONS } from './config.js'
import { BasicSection } from './sections/BasicSection.js'
import { OutputSection } from './sections/OutputSection.js'
import { RulesSection } from './sections/RulesSection.js'
import { ToolsSection } from './sections/ToolsSection.js'
import { parseFormDocument, serializeForm } from '../../shared/forms.js'
import { buildSystemPromptSections, renderPrompt, validateForm } from '../../shared/prompt.js'
import { estimateTokens } from '../../shared/tokens.js'
import { sectionsTouchedBy } from '../store.js'
import { AssistRow } from './AssistRow.js'
import s from '../../../../shared/ui/panel.module.css'

const NOTICE_MS = 2200
const REVOKE_URL_DELAY_MS = 1000

/** 为各分组计算折叠态摘要徽标（让用户折叠时也能一眼看清已填内容）。 */
export function sectionBadgeOf(sectionId: string, form: PromptForm): string {
  if (sectionId === 'rules') {
    const count = form.rules.filter(x => x.trim() !== '').length
      + form.forbidden.filter(x => x.trim() !== '').length
    return count > 0 ? `${count} 条` : ''
  }
  if (sectionId === 'tools') {
    const parts: string[] = []
    if (form.toolPolicy === 'auto') parts.push('自动')
    else if (form.toolPolicy === 'manual') {
      const n = form.callableTools.filter(x => x.trim() !== '').length
      parts.push(n > 0 ? `手动 · ${n} 工具` : '手动')
    }
    const g = form.toolGuidance.filter(x => x.trim() !== '').length
    if (g > 0) parts.push(`${g} 策略`)
    return parts.join(' / ')
  }
  if (sectionId === 'output') {
    const parts: string[] = []
    if (form.outputFormat !== '') parts.push(form.outputFormat.toUpperCase())
    const f = form.fields.filter(x => x.trim() !== '').length
    if (f > 0) parts.push(`${f} 字段`)
    if (parts.length === 0 && form.outputSpec.trim() !== '') parts.push('已自定义')
    return parts.join(' · ')
  }
  return ''
}

export interface FormPanelProps {
  readonly view: FormView
  readonly onChangeView: (view: FormView) => void
  readonly form: PromptForm
  readonly collapsed: readonly string[]
  readonly applied: PromptTemplate | undefined
  readonly canUndo: boolean
  readonly actions: FormActions
  readonly onSend: (prompt: string) => Promise<SendResult>
  readonly assist: AssistState
  readonly onBriefChange: (brief: string) => void
  readonly onAssist: () => void
}

export function FormPanel({
  view, onChangeView, form, collapsed, applied, canUndo, actions, onSend,
  assist, onBriefChange, onAssist,
}: FormPanelProps): ReactNode {
  const [notice, setNotice] = useState<Notice | null>(null)
  const [sending, setSending] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (noticeTimer.current !== null) clearTimeout(noticeTimer.current)
    }
  }, [])

  const sections = buildSystemPromptSections(form)
  const prompt = renderPrompt(sections)
  const totalTokens = estimateTokens(prompt)
  const missing = validateForm(form)
  const canSend = missing.length === 0 && prompt !== ''

  const showNotice = (kind: Notice['kind'], text: string): void => {
    if (!mounted.current) return
    setNotice({ kind, text })
    if (noticeTimer.current !== null) clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => {
      if (mounted.current) setNotice(null)
    }, NOTICE_MS)
  }

  const copyPrompt = (): void => {
    void copyText(prompt).then((ok) => {
      showNotice(ok ? 'ok' : 'failed', ok ? '已复制' : '复制失败')
    })
  }

  const send = (): void => {
    if (!canSend || sending) return
    setSending(true)
    void onSend(prompt).then((result) => {
      if (!mounted.current) return
      showNotice(result.ok ? 'ok' : 'failed', result.ok ? '已发送' : result.error)
    }).finally(() => {
      if (mounted.current) setSending(false)
    })
  }

  const exportForm = (): void => {
    try {
      const text = JSON.stringify(serializeForm(form), null, 2)
      const blob = new Blob([text], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'structured-prompt-form.json'
      anchor.click()
      setTimeout(() => { URL.revokeObjectURL(url) }, REVOKE_URL_DELAY_MS)
      showNotice('ok', '已导出')
    } catch (error) {
      console.error('[structured-prompt] 导出表单失败：', error)
      showNotice('failed', '导出失败')
    }
  }

  const importForm = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file === undefined) return
    void file.text().then((text: string) => {
      if (!mounted.current) return
      try {
        const parsed = parseFormDocument(text)
        if (Object.keys(parsed.patch).length === 0) {
          showNotice('failed', '文件里没有可识别的字段，表单未改动')
          return
        }
        actions.setForm(parsed.patch)
        actions.setAppliedTemplate('')
        actions.expandSections(sectionsTouchedBy(parsed.patch))
        if (parsed.warnings.length > 0) {
          console.warn('[structured-prompt] 导入时忽略了部分内容：', parsed.warnings)
          showNotice('ok', `已导入（忽略 ${parsed.warnings.length} 项）`)
        } else {
          showNotice('ok', '已导入')
        }
      } catch (error) {
        console.error('[structured-prompt] 导入表单失败：', error)
        showNotice('failed', `导入失败：${error instanceof Error ? error.message : String(error)}`)
      }
    }).catch((error: unknown) => {
      console.error('[structured-prompt] 读取文件失败：', error)
      showNotice('failed', '读取文件失败')
    })
  }

  const handlePanelKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {
      if (canSend && !sending) {
        event.preventDefault()
        send()
      }
    }
  }

  const renderers: Record<string, () => ReactNode> = {
    basic: () => <BasicSection form={form} actions={actions} />,
    rules: () => <RulesSection form={form} actions={actions} />,
    tools: () => <ToolsSection form={form} actions={actions} />,
    output: () => <OutputSection form={form} actions={actions} />,
  }

  return (
    <div data-dsh-prompt-panel="" data-form-view={view} className={s.panel} onKeyDown={handlePanelKeyDown}>
      <FormHeader
        view={view}
        onChangeView={onChangeView}
        totalTokens={totalTokens}
        charCount={prompt.length}
        missing={missing}
      />

      <div data-scroll="" className={s.modalBody}>
        {view === 'preview' ? (
          <Preview
            prompt={prompt}
            sections={sections}
            missing={missing}
            onBackToEdit={() => onChangeView('edit')}
          />
        ) : (
          <>
            <AssistRow assist={assist} onBriefChange={onBriefChange} onAssist={onAssist} />
            {applied === undefined ? null : (
              <p role="note" data-applied-template="" className={s.modalNote}>
                {`已套用模板「${applied.label}」：${applied.whenToUse}。请把本次具体任务写进「目标」。`}
              </p>
            )}
            {SECTIONS.map((section) => {
              const render = renderers[section.id]
              if (render === undefined) return null
              return (
                <CollapsibleSection
                  key={section.id}
                  meta={section}
                  badge={sectionBadgeOf(section.id, form)}
                  collapsed={collapsed.includes(section.id)}
                  onToggle={() => actions.toggleSection(section.id)}
                >
                  {render()}
                </CollapsibleSection>
              )
            })}
          </>
        )}
      </div>

      <ModalFooter
        actions={actions}
        canUndo={canUndo}
        onUndo={() => {
          actions.undo()
          showNotice('ok', '已撤销')
        }}
        onExport={exportForm}
        onImportClick={() => importRef.current?.click()}
        importRef={importRef}
        onImportChange={importForm}
        onCopy={copyPrompt}
        notice={notice}
        onSend={send}
        canSend={canSend}
        sending={sending}
        onAppliedTemplate={label => showNotice('ok', `已套用「${label}」`)}
      />
    </div>
  )
}
