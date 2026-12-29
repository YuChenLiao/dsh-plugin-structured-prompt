/**
 * DSH 客户端宿主防腐层：槽位批量注册与会话消息发送。
 *
 * 将 `ctx.slots` 与 `sessions.scope(id) -> conversation.send` 收口在此：
 *  - 发送返回 `Promise<SendResult>`（不再静默吞掉失败），让界面能反馈「已发送」或错误；
 *  - 兼容 `scoped.get('conversation')` 与 `scoped.conversation` 两种宿主形态。
 */
import type {
  ClientHostContext,
  ScopedConversation,
  SendPrompt,
  SendResult,
  SessionsService,
  SlotEntry,
} from './types.js'

/** 宿主原生右侧栏的键控 tab 主体槽位键。 */
export const SIDEBAR_TAB_SLOT = 'sidebar.right.pane.tab'

/**
 * 把一组槽位描述统一注册到宿主。
 * @param ctx - 客户端宿主上下文。
 * @param entries - 槽位清单。
 */
export function mountSlots(ctx: ClientHostContext, entries: readonly SlotEntry[]): void {
  for (const entry of entries) {
    ctx.slots.inject(entry.name, () => {
      const dispose = ctx.slots.register(entry.options, entry.component)
      return typeof dispose === 'function' ? (dispose as () => void) : undefined
    })
  }
}

/**
 * 把提示词作为一条用户消息投递进指定会话。
 *
 * 永不向上抛错：缺失服务或发送失败均收敛为 `{ ok: false, error }` 并记录日志。
 * @param ctx - 客户端宿主上下文。
 * @param sessionId - 目标会话标识。
 * @param prompt - 提示词正文。
 * @returns 发送结果。
 */
export async function sendPrompt(
  ctx: ClientHostContext,
  sessionId: string,
  prompt: string,
): Promise<SendResult> {
  try {
    const sessions = ctx.get('sessions') as SessionsService | undefined
    const scoped = sessions?.scope?.(sessionId)
    const conversation = (scoped?.get?.('conversation') ?? scoped?.conversation) as ScopedConversation | undefined
    if (conversation === undefined || typeof conversation.send !== 'function') {
      console.error('[structured-prompt] 无法发送：当前作用域取不到 conversation 服务', { sessionId })
      return { ok: false, error: '当前会话不可发送（取不到 conversation 服务）' }
    }
    await conversation.send(prompt)
    return { ok: true }
  } catch (error) {
    console.error('[structured-prompt] 发送提示词失败：', error)
    const detail = error instanceof Error ? error.message : String(error)
    return { ok: false, error: `发送失败：${detail}` }
  }
}

/**
 * 绑定上下文，生成业务组件可直接消费的 `SendPrompt` 回调。
 * @param ctx - 客户端宿主上下文。
 * @returns 绑定后的发送函数。
 */
export function bindSender(ctx: ClientHostContext): SendPrompt {
  return (sessionId, prompt) => sendPrompt(ctx, sessionId, prompt)
}
