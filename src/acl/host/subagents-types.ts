/**
 * 子代理适配层的类型：与 DSH 宿主 `SubagentActivationSpec` / `SubagentActivation` /
 * `SubagentResult` 同形的最小契约。
 *
 * 单独一个文件是为了让探测、运行两个实现文件都只依赖它（不互相 import）。
 */
import type { TextBlockLike } from './types.js'

/** 调用方身份：决定报错里给出的下一步建议。 */
export type SubagentCaller = 'tool' | 'assist'

/** 子代理结果（与宿主 `SubagentResult` 同形）。 */
export interface SubagentResultLike {
  readonly output: readonly unknown[]
  readonly structured?: unknown
  readonly diagnostic?: string
  readonly stopReason: string
}

/** 一次激活（与宿主 `SubagentActivation` 同形）。 */
export interface SubagentActivationLike {
  readonly childId: string
  readonly name: string
  readonly messageId?: string
  readonly result: Promise<SubagentResultLike>
  dispose(): Promise<void>
}

/** 激活请求（与宿主 `SubagentActivationSpec` 同形的最小面）。 */
export interface SubagentActivationSpecLike {
  readonly provider: string
  readonly label: string
  readonly name?: string
  readonly signal: AbortSignal
  readonly delivery: 'parent' | 'caller'
  readonly prompt: readonly TextBlockLike[]
  readonly parent: unknown
  readonly agentPreset?: string
  readonly cwd?: string
}

/** 宿主 `subagents` 服务的最小面。 */
export interface SubagentsServiceLike {
  startActivation(spec: SubagentActivationSpecLike): Promise<SubagentActivationLike>
  /** 现行契约：按名检查 provider 是否已注册（不再枚举全部名字）。 */
  getProvider?(name: string): unknown
  /** 旧契约遗留：部分版本仍提供枚举。 */
  list?(): string[]
  /** 旧契约遗留：部分版本用 `start()` 而非 `startActivation()`。 */
  start?(name: string, request: Record<string, unknown>): Promise<SubagentActivationLike>
}

/** 能力探测结果。 */
export type SubagentsProbe =
  | { readonly ok: true; readonly service: SubagentsServiceLike }
  | {
    readonly ok: false
    readonly kind: 'missing' | 'incomplete'
    readonly missing: readonly string[]
    readonly available: readonly string[]
  }

/** 一次委托的结果。 */
export interface DelegationOutcome {
  readonly provider: string
  readonly runId: string
  readonly output: string
  readonly stopReason: string
  readonly diagnostic?: string
}
