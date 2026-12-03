/**
 * DSH 服务端宿主防腐层：直投子代理的**运行**部分（`startActivation` 契约）。
 *
 * 探测与 provider 选择在 `subagents-probe.ts`；这里只负责启动、等结果、释放，并把
 * 终态、诊断与部分输出翻译成可读错误。调用方仍从这个文件 import 全套能力。
 */
import { assertSubagentsCapable } from './subagents-probe.js'
import type {
  DelegationOutcome,
  SubagentActivationLike,
  SubagentCaller,
  SubagentResultLike,
  SubagentsServiceLike,
} from './subagents-types.js'
import type { TextBlockLike } from './types.js'

export {
  assertSubagentsCapable,
  isProviderKnown,
  listProviderNames,
  listServiceMethods,
  probeSubagents,
  probeSubagentsService,
  resolveProviderName,
} from './subagents-probe.js'
export type {
  DelegationOutcome,
  SubagentActivationLike,
  SubagentActivationSpecLike,
  SubagentCaller,
  SubagentResultLike,
  SubagentsProbe,
  SubagentsServiceLike,
} from './subagents-types.js'

/**
 * 把终态翻译成错误信息；`completed` 返回 `undefined`。
 * @param stopReason - 终态。
 * @returns 可读错误，或 `undefined`。
 */
function stopReasonError(stopReason: string): string | undefined {
  switch (stopReason) {
    case 'completed': return undefined
    case 'aborted': return 'subagent run was cancelled'
    case 'error': return 'subagent run failed'
    case 'max-tokens': return 'subagent run hit its token limit before finishing'
    case 'refusal': return 'subagent declined the task'
    default: return `subagent run ended abnormally (${stopReason})`
  }
}

/**
 * 抽出内容块里的文本。
 * @param blocks - 内容块。
 * @returns 拼接后的文本。
 */
function textOf(blocks: readonly unknown[]): string {
  return blocks
    .filter((block): block is TextBlockLike =>
      typeof block === 'object' && block !== null
      && (block as { type?: unknown }).type === 'text'
      && typeof (block as { text?: unknown }).text === 'string')
    .map(block => block.text)
    .join('')
}

function toOutcome(
  provider: string,
  activation: SubagentActivationLike,
  result: SubagentResultLike,
): DelegationOutcome {
  const runId = activation.name !== undefined && activation.name !== ''
    ? activation.name
    : activation.childId
  return {
    provider,
    runId,
    output: textOf(result.output),
    stopReason: result.stopReason,
    ...(result.diagnostic === undefined ? {} : { diagnostic: result.diagnostic }),
  }
}

/**
 * 启动一次前台委托，等待结果终态后串行 `dispose()` 释放；
 * 若执行与释放双双失败则抛 `AggregateError`，避免清理异常掩盖真正的执行错误。
 *
 * 对现行契约走 `startActivation({ delivery: 'caller' })`；对旧契约（只有 `start()`）做兼容。
 * @param subagents - 子代理服务。
 * @param providerName - 生效的 provider 名。
 * @param prompt - 提示词正文。
 * @param label - 任务短标签。
 * @param parent - 父级 agent。
 * @param signal - 取消信号。
 * @param caller - 调用方身份。
 * @returns 委托结果。
 */
export async function runForeground(
  subagents: SubagentsServiceLike,
  providerName: string,
  prompt: string,
  label: string,
  parent: unknown,
  signal: AbortSignal,
  caller: SubagentCaller = 'tool',
): Promise<DelegationOutcome> {
  const verified = assertSubagentsCapable(subagents, caller)
  const message = [{ type: 'text' as const, text: prompt }]

  const activation: SubagentActivationLike = typeof verified.startActivation === 'function'
    ? await verified.startActivation({
      provider: providerName,
      label,
      delivery: 'caller',
      signal,
      parent,
      prompt: message,
    })
    : await verified.start!(providerName, {
      label,
      prompt: message,
      parent,
      signal,
    })

  const [execution] = await Promise.allSettled([
    activation.result.then((result) => {
      const failure = stopReasonError(result.stopReason)
      if (failure === undefined) return toOutcome(providerName, activation, result)
      const outcome = toOutcome(providerName, activation, result)
      const diagnostic = outcome.diagnostic === undefined ? '' : `\nDiagnostic: ${outcome.diagnostic}`
      const partial = outcome.output === '' ? '' : `\nPartial output before the run ended:\n${outcome.output}`
      throw new Error(`${failure}${diagnostic}${partial}`)
    }),
  ])
  const [disposal] = await Promise.allSettled([Promise.resolve().then(() => activation.dispose())])

  if (execution.status === 'rejected') {
    if (disposal.status === 'rejected') {
      throw new AggregateError(
        [execution.reason, disposal.reason],
        `subagent run failed: ${String(execution.reason)}; dispose failed: ${String(disposal.reason)}`,
      )
    }
    throw execution.reason
  }
  if (disposal.status === 'rejected') throw disposal.reason
  return execution.value
}
