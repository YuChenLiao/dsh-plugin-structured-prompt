/**
 * 结构化组件与提示词库组件之间的**会话隔离一次性交接**。
 *
 * 用于提示词库把「从原文转化出的字段补丁」交给结构化表单，随后聚焦/打开表单侧栏 tab。
 *
 * v0.6.0 升级：
 *  - 载荷必须带 `sessionId`，订阅者只消费属于自己会话的交接（防止多会话保活时串写）；
 *  - 同步透传 `warnings` 与 `sourceTitle`，转化告警不再被静默丢弃；
 *  - 派发时使用 `[...listeners]` 快照并隔离单个监听者异常，防止链式中断。
 */
import type { PromptForm } from '../components/structured/shared/types.js'

/** 一次交接载荷。 */
export interface FormPatchOffer {
  /** 目标会话标识（必填，用于多会话隔离）。 */
  readonly sessionId: string
  /** 结构化字段补丁。 */
  readonly patch: Partial<PromptForm>
  /** 转化过程中被丢弃/改写的告警。 */
  readonly warnings: readonly string[]
  /** 原条目标题（可选，用于提示文案）。 */
  readonly sourceTitle?: string
}

/** 交接监听回调。返回 `true` 表示该监听者承接了本次交接（匹配到了目标会话）。 */
export type FormPatchListener = (offer: FormPatchOffer) => boolean | void

const listeners = new Set<FormPatchListener>()

/**
 * 订阅交接事件。
 * @param listener - 监听回调。
 * @returns 退订函数（幂等）。
 */
export function onFormPatch(listener: FormPatchListener): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/**
 * 发起一次会话隔离的表单补丁交接。
 * @param offer - 带 `sessionId` 的交接载荷。
 * @returns 实际承接本次交接的订阅者数量（未返回 `false` 即视为承接）。
 */
export function offerFormPatch(offer: FormPatchOffer): number {
  let delivered = 0
  for (const listener of [...listeners]) {
    try {
      const handled = listener(offer)
      if (handled !== false) delivered += 1
    } catch (error) {
      console.error('[structured-prompt] 处理跨组件补丁交接时出错：', error)
    }
  }
  return delivered
}

/** 清空所有订阅者（测试用）。 */
export function resetFormPatchListeners(): void {
  listeners.clear()
}
