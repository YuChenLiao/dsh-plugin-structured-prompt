/**
 * 结构化表单的共享副作用：自动填充执行器 + 会话隔离的「库 → 表单」交接。
 *
 * v0.6.0 升级：
 *  - 网络调用统一指向共享层 `src/shared/assist-client.ts`（恢复两组件零互引）；
 *  - `commitAssistResult` 自动展开补丁涉及的折叠分组；
 *  - 抽出纯函数 `applyFormPatchOffer`，严格按 `sessionId` 过滤（防止多会话串写），
 *    保留 `warnings` 并自动打开/聚焦表单侧栏 tab。
 */
import { useEffect } from 'react'
import type { SidebarOpenResult } from '../../../../acl/client/types.js'
import type { AssistState, PromptForm } from '../../shared/types.js'
import type { FormActions } from '../actions.js'
import { requestAssist } from '../../../../shared/assist-client.js'
import type { AssistResult } from '../../../../shared/assist-client.js'
import { onFormPatch } from '../../../../shared/assist-bridge.js'
import type { FormPatchOffer } from '../../../../shared/assist-bridge.js'
import { sectionsTouchedBy } from '../store.js'

/** 打开/聚焦侧栏表单的通路。 */
export type OpenSidebar = (sessionId?: string) => SidebarOpenResult

const assistSeq = new Map<string, number>()

export function nextAssistSeq(sessionId: string | undefined): number {
  const key = sessionId ?? ''
  const next = (assistSeq.get(key) ?? 0) + 1
  assistSeq.set(key, next)
  return next
}

export function isLatestAssist(sessionId: string | undefined, seq: number): boolean {
  return assistSeq.get(sessionId ?? '') === seq
}

/**
 * 把一次成功的扩写结果落进表单并自动展开涉及的折叠分组。
 * @param actions - store 动作。
 * @param value - 补丁与告警。
 */
export function commitAssistResult(actions: FormActions, value: AssistResult): void {
  actions.mergeForm(value.patch)
  actions.setAppliedTemplate('')
  actions.expandSections(sectionsTouchedBy(value.patch))
  actions.patchAssist({ status: 'done', error: '', warnings: [...value.warnings] })
}

export interface AssistRunnerOptions {
  readonly form: PromptForm
  readonly assist: AssistState
  readonly actions: FormActions
  readonly sessionId: string | undefined
}

export interface AssistSeams {
  readonly request?: typeof requestAssist
  readonly nextSeq?: (sessionId: string | undefined) => number
  readonly latest?: (sessionId: string | undefined, seq: number) => boolean
}

/**
 * 跑一次自动填充，把结果落进表单（进行中不重发、空需求不发、旧序号丢弃）。
 * @param actions - store 动作。
 * @param options - 表单与会话信息。
 * @param seams - 可注入的测试接缝。
 */
export function runAssist(
  actions: FormActions,
  { form, assist, sessionId }: AssistRunnerOptions,
  seams: AssistSeams = {},
): Promise<void> {
  const request = seams.request ?? requestAssist
  const nextSeq = seams.nextSeq ?? nextAssistSeq
  const latest = seams.latest ?? isLatestAssist
  if (assist.status === 'running') return Promise.resolve()
  const brief = assist.brief.trim()
  if (brief === '' || sessionId === undefined) return Promise.resolve()
  const mine = nextSeq(sessionId)
  actions.patchAssist({ status: 'running', error: '', warnings: [] })
  return request({ action: 'expand', brief, current: form }, sessionId).then((result) => {
    if (!latest(sessionId, mine)) return
    if (!result.ok) {
      actions.patchAssist({ status: 'failed', error: result.error })
      return
    }
    commitAssistResult(actions, result.value)
  })
}

export function useAssistRunner(options: AssistRunnerOptions): () => void {
  return () => {
    void runAssist(options.actions, options)
  }
}

/**
 * 处理一条来自提示词库的「转化为表单」交接载荷（纯逻辑，便于离线断言）。
 * @param actions - 当前会话的 store 动作。
 * @param offer - 交接载荷（必须带 `sessionId`）。
 * @param sessionId - 当前订阅者所属的会话标识。
 * @param open - 打开侧栏表单 tab 的回调。
 * @returns `true` 表示命中当前会话并已消费；`false` 表示不属于当前会话。
 */
export function applyFormPatchOffer(
  actions: FormActions,
  offer: FormPatchOffer,
  sessionId: string | undefined,
  open?: OpenSidebar,
): boolean {
  if (sessionId === undefined || offer.sessionId !== sessionId) return false
  actions.mergeForm(offer.patch)
  actions.setAppliedTemplate('')
  actions.setView('edit')
  actions.expandSections(sectionsTouchedBy(offer.patch))
  actions.patchAssist({
    status: 'done',
    error: '',
    warnings: [...offer.warnings],
  })
  open?.(sessionId)
  return true
}

/**
 * 在常驻会话入口（`StructuredInputTrigger`）上订阅跨组件交接事件。
 * @param actions - 当前会话的 store 动作。
 * @param open - 打开侧栏表单的通路。
 * @param sessionId - 当前会话标识。
 */
export function useFormPatch(
  actions: FormActions,
  open?: OpenSidebar,
  sessionId?: string,
): void {
  useEffect(
    () => onFormPatch(offer => applyFormPatchOffer(actions, offer, sessionId, open)),
    [actions, open, sessionId],
  )
}
