/**
 * 提示词库侧栏面板本体（纯侧栏形态，无弹窗/遮罩）。
 */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { SendResult } from '../../../../acl/client/types.js'
import type { LibraryState } from '../../shared/library.js'
import type { LibraryComponentActions } from '../actions.js'
import { SmallButton } from '../../../../shared/ui/base.js'
import { copyText } from '../../../../shared/ui/clipboard.js'
import { fetchLibraryDetail, searchLibrary, searchPatch } from '../library.js'
import { LibraryDetailView } from './LibraryDetail.js'
import { LibraryList } from './LibraryList.js'
import { requestAssist } from '../../../../shared/assist-client.js'
import { offerFormPatch } from '../../../../shared/assist-bridge.js'
import s from '../../../../shared/ui/panel.module.css'

const NOTICE_MS = 2200
type NoticeState = { readonly kind: 'ok' | 'failed'; readonly text: string }

const searchSeqMap = new Map<string, number>()
const detailSeqMap = new Map<string, number>()
const convertSeqMap = new Map<string, number>()

function bumpSeq(map: Map<string, number>, key: string): number {
  const next = (map.get(key) ?? 0) + 1
  map.set(key, next)
  return next
}

export interface LibraryPanelProps {
  readonly library: LibraryState
  readonly actions: LibraryComponentActions
  readonly onSend: (text: string) => Promise<SendResult>
  readonly sessionId?: string | undefined
}

export function LibraryPanel({ library, actions, onSend, sessionId }: LibraryPanelProps): ReactNode {
  const [notice, setNotice] = useState<NoticeState | null>(null)
  const [sending, setSending] = useState(false)
  const [converting, setConverting] = useState(false)
  const [convertError, setConvertError] = useState('')
  const convertingRef = useRef(false)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mounted = useRef(true)
  const seqKey = sessionId ?? ''

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      bumpSeq(searchSeqMap, seqKey)
      bumpSeq(detailSeqMap, seqKey)
      bumpSeq(convertSeqMap, seqKey)
      if (noticeTimer.current !== null) clearTimeout(noticeTimer.current)
    }
  }, [seqKey])

  const showNotice = (kind: NoticeState['kind'], text: string): void => {
    if (!mounted.current) return
    setNotice({ kind, text })
    if (noticeTimer.current !== null) clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => { if (mounted.current) setNotice(null) }, NOTICE_MS)
  }

  const detail = library.detail
  const inDetail = library.selectedId !== ''
  const detailReady = library.detailStatus === 'ready' && detail !== null

  const runSearch = (): void => {
    const seq = bumpSeq(searchSeqMap, seqKey)
    bumpSeq(detailSeqMap, seqKey)
    bumpSeq(convertSeqMap, seqKey)
    setConvertError('')
    actions.patch({
      status: 'searching', failure: '', items: [], total: 0, page: 1, loadingMore: false,
      selectedId: '', detail: null, detailStatus: 'idle',
    })
    void searchLibrary(library.query, { page: 1 }).then((result) => {
      if (searchSeqMap.get(seqKey) !== seq) return
      if (result.ok) actions.patch(searchPatch(result.value, 1))
      else actions.patch({ status: 'failed', failure: result.error, items: [], total: 0, page: 1, loadingMore: false, source: '' })
    })
  }

  const loadMore = (): void => {
    if (library.loadingMore || library.status !== 'ready') return
    const nextPage = library.page + 1
    const seq = bumpSeq(searchSeqMap, seqKey)
    actions.patch({ loadingMore: true })
    void searchLibrary(library.query, { page: nextPage }).then((result) => {
      if (searchSeqMap.get(seqKey) !== seq) return
      if (!result.ok) {
        actions.patch({ loadingMore: false })
        showNotice('failed', result.error)
        return
      }
      const seen = new Set(library.items.map(item => item.id))
      const appended = result.value.items.filter(item => !seen.has(item.id))
      actions.patch({
        items: [...library.items, ...appended],
        total: Math.max(library.total, result.value.total),
        page: nextPage,
        loadingMore: false,
        source: result.value.source || library.source,
      })
    })
  }

  const openDetail = (id: string): void => {
    const seq = bumpSeq(detailSeqMap, seqKey)
    bumpSeq(convertSeqMap, seqKey)
    setConvertError('')
    setNotice(null)
    actions.patch({ selectedId: id, detail: null, detailStatus: 'searching', failure: '' })
    void fetchLibraryDetail(id).then((result) => {
      if (detailSeqMap.get(seqKey) !== seq) return
      if (result.ok) actions.patch({ detailStatus: 'ready', detail: result.value })
      else actions.patch({ detailStatus: 'failed', failure: result.error })
    })
  }

  const backToList = (): void => {
    bumpSeq(detailSeqMap, seqKey)
    bumpSeq(convertSeqMap, seqKey)
    setConvertError('')
    setNotice(null)
    actions.backToList()
  }

  const copyContent = (): void => {
    if (detail === null) return
    void copyText(detail.content).then(ok => showNotice(ok ? 'ok' : 'failed', ok ? '已复制' : '复制失败'))
  }

  const send = (): void => {
    if (detail === null || sending) return
    setSending(true)
    void onSend(detail.content).then((result) => {
      if (!mounted.current) return
      showNotice(result.ok ? 'ok' : 'failed', result.ok ? '已发送' : result.error)
    }).finally(() => { if (mounted.current) setSending(false) })
  }

  const convert = (): void => {
    if (detail === null || sessionId === undefined || convertingRef.current) return
    convertingRef.current = true
    const seq = bumpSeq(convertSeqMap, seqKey)
    setConverting(true)
    setConvertError('')
    void requestAssist({ action: 'convert', source: detail.content, title: detail.title }, sessionId)
      .then((result) => {
        if (!mounted.current || convertSeqMap.get(seqKey) !== seq) return
        if (!result.ok) { setConvertError(result.error); return }
        const delivered = offerFormPatch({
          sessionId,
          patch: result.value.patch,
          warnings: result.value.warnings,
          sourceTitle: detail.title,
        })
        if (delivered === 0) {
          setConvertError('已转化，但当前会话的结构化表单入口未挂载，无处填入')
          return
        }
        showNotice('ok', '已填入结构化表单')
      })
      .finally(() => {
        convertingRef.current = false
        if (mounted.current) setConverting(false)
      })
  }

  return (
    <div data-structured-prompt-library="" data-dsh-prompt-panel="" className={s.panel}>
      <div className={s.modalHead}>
        <span className={s.modalHint}>
          {inDetail ? '原文预览：未经本插件整理，可直接发送或转化为表单' : '检索公共提示词库'}
        </span>
      </div>
      <div data-scroll="" className={s.modalBody}>
        {inDetail ? (
          <LibraryDetailView status={library.detailStatus} failure={library.failure} detail={detail} onBack={backToList} />
        ) : (
          <LibraryList library={library} actions={actions} onSearch={runSearch} onLoadMore={loadMore} onOpen={openDetail} />
        )}
      </div>
      <div className={s.modalFoot}>
        {detailReady ? (
          <>
            <div className={s.footerPrimary}>
              {notice === null ? null : (
                <span role="status" className={notice.kind === 'ok' ? s.notice : `${s.notice} ${s.noticeFailed}`}>
                  {notice.text}
                </span>
              )}
              <SmallButton title="复制原文到剪贴板" onClick={copyContent}>复制</SmallButton>
              <SmallButton
                title="让模型把这段原文拆解成结构化字段，并打开「结构化提示词」表单"
                disabled={converting || sessionId === undefined}
                onClick={convert}
              >
                {converting ? '转化中…' : '转化为表单'}
              </SmallButton>
              <button
                type="button"
                className={s.primaryButton}
                disabled={sending}
                title="把这段原文作为一条用户消息发送进当前会话"
                onClick={send}
              >
                {sending ? '发送中…' : '发送原始提示词'}
              </button>
            </div>
            {convertError === '' ? null : <p role="status" className={s.dangerCaption}>{convertError}</p>}
          </>
        ) : (
          <span className={s.captionText}>
            {library.source === ''
              ? '来源：公共提示词库（请求由宿主代发，浏览器不直连）'
              : `来源：${library.source}（社区公开提示词库，请求由宿主代发）`}
          </span>
        )}
      </div>
    </div>
  )
}
