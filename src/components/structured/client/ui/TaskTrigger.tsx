/**
 * 「任务扩写」入口（`conversation.input.left`）：点一下将输入框草稿扩写成完整任务并回填。
 *
 * v0.6.0 加固：
 *  - 扩写中再次点击可主动取消在途请求（经 `AbortController`）；
 *  - 区分「草稿已变」（独立按钮文案）与「扩写失败」；
 *  - `sessionIdRef` 与 `mountedRef` 防护：切换会话不串写草稿，卸载后不泄漏定时器。
 */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { requestRewrite } from '../assist-task.js'
import s from '../../../../shared/ui/panel.module.css'

export interface TaskInputState {
  readonly draft: string
}

export type TaskUseInput = <T>(selector: (state: TaskInputState) => T) => T

export interface TaskInputActions {
  setDraft(text: string): void
}

export interface TaskTriggerProps {
  readonly useInput: TaskUseInput
  readonly inputActions: TaskInputActions
  readonly sessionId?: string | undefined
}

const HINT_MS = 3500

type HintKind = '' | 'failed' | 'changed'

export function TaskTrigger({ useInput, inputActions, sessionId }: TaskTriggerProps): ReactNode {
  const draft = useInput(state => state.draft)
  const [running, setRunning] = useState(false)
  const [hintKind, setHintKind] = useState<HintKind>('')
  const [hintText, setHintText] = useState('')

  const busy = useRef(false)
  const controller = useRef<AbortController | null>(null)
  const latestDraft = useRef(draft)
  latestDraft.current = draft
  const latestSession = useRef(sessionId)
  latestSession.current = sessionId
  const mounted = useRef(true)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      controller.current?.abort()
      if (timer.current !== undefined) clearTimeout(timer.current)
    }
  }, [])

  const flash = (kind: HintKind, text: string): void => {
    if (!mounted.current) return
    setHintKind(kind)
    setHintText(text)
    if (timer.current !== undefined) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      if (!mounted.current) return
      setHintKind('')
      setHintText('')
    }, HINT_MS)
  }

  const disabled = !running && (sessionId === undefined || draft.trim() === '')

  const handleClick = (): void => {
    if (running) {
      controller.current?.abort()
      return
    }
    if (busy.current || sessionId === undefined || draft.trim() === '') return
    busy.current = true
    const ac = new AbortController()
    controller.current = ac
    setRunning(true)
    setHintKind('')
    setHintText('')

    const snapshot = draft.trim()
    const targetSession = sessionId
    void requestRewrite(snapshot, targetSession, { signal: ac.signal }).then((result) => {
      if (!mounted.current) return
      if (!result.ok) {
        if (result.aborted !== true) flash('failed', result.error)
        return
      }
      if (latestSession.current !== targetSession) return
      if (latestDraft.current.trim() !== snapshot) {
        flash('changed', '草稿已改动，扩写结果未覆盖')
        return
      }
      inputActions.setDraft(result.value.text)
    }).finally(() => {
      busy.current = false
      if (controller.current === ac) controller.current = null
      if (mounted.current) setRunning(false)
    })
  }

  const label = running
    ? '取消扩写…'
    : hintKind === 'changed'
      ? '草稿已变'
      : hintKind === 'failed'
        ? '扩写失败'
        : '任务扩写'

  return (
    <button
      type="button"
      data-structured-prompt-task-trigger=""
      data-dsh-prompt-trigger=""
      data-task-status={running ? 'running' : (hintKind === '' ? 'idle' : hintKind)}
      className={running || hintKind !== '' ? `${s.trigger} ${s.triggerActive}` : s.trigger}
      title={
        running
          ? '正在扩写任务，再次点击可取消'
          : (hintText === '' ? '把输入框里的这句话扩写成可以直接发送的完整任务' : hintText)
      }
      disabled={disabled}
      onMouseDown={(event) => { event.preventDefault() }}
      onClick={handleClick}
    >
      {label}
    </button>
  )
}
