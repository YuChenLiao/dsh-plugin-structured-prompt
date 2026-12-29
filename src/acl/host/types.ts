/**
 * DSH 服务端宿主防腐层：最小宿主接口契约。
 *
 * 本文件是插件服务端与 DSH 宿主交互的**唯一类型边界**。刻意不 import 任何 `@deepseek-ai/*`
 * 包（link: 安装模式下宿主包不在插件源码树的 node_modules 里），只声明本插件实际消费的最小面。
 * DSH 宿主版本发生破坏性变更时，只需集中修改 `src/acl/host/` 下的适配器，业务代码无需感知。
 */

/** 注册类调用返回的清理函数。 */
export type Disposer = () => void

/** 只需按名读取服务的最小上下文（scoped 与外层上下文均满足）。 */
export interface LookupContext {
  /** 按服务名读取；缺失时返回 `undefined`。 */
  readonly get?: (name: string) => unknown
}

/** 服务端宿主上下文的最小面。 */
export interface HostContext extends LookupContext {
  /** 注册随当前 fiber 释放的副作用。 */
  readonly effect?: (factory: () => unknown, label: string) => unknown
  /** 等待可选服务就绪后执行回调。 */
  readonly inject?: (deps: readonly string[], callback: (scoped: HostContext) => void) => unknown
  /** 工具注册面（可选；结构化组件通过 `inject: ['tools']` 声明硬依赖）。 */
  readonly tools?: {
    register(definition: unknown): unknown
  }
}

/** 同源 Fetch 路由规格（宿主 `connection.fetch.register` 的最小面）。 */
export interface FetchRouteSpec {
  /** 路由路径，例如 `/api/structured-prompt/assist`。 */
  readonly path: string
  /** 允许的 HTTP 方法。 */
  readonly methods: readonly ('GET' | 'POST')[]
  /** 诊断标签（挂进 `scoped.effect`）。 */
  readonly label: string
  /** 是否需要宿主预先缓冲请求体（含 `POST` 时默认 `'buffered'`，未指定时也用 `'buffered'`）。 */
  readonly requestBody?: 'buffered' | 'streaming'
  /**
   * 路由处理器。
   * @param request - Fetch Request。
   * @param contexts - 作用域与外层上下文（优先作用域，兜底外层）。
   * @returns HTTP Response。
   */
  readonly handle: (
    request: Request,
    contexts: readonly LookupContext[],
  ) => Promise<Response>
}

/** 宿主 `llm` 服务的最小面。 */
export interface LlmServiceLike {
  /** 发起一次流式补全。 */
  stream(options: Record<string, unknown>): AsyncIterable<unknown>
}

/** 一次单次 LLM 补全请求。 */
export interface LlmCallRequest {
  /** provider 路由名。 */
  readonly provider: string
  /** 模型 id。 */
  readonly model: string
  /** 完整提示词。 */
  readonly prompt: string
  /** 推理强度（可选）。 */
  readonly reasoningEffort?: string
  /** 取消信号。 */
  readonly signal: AbortSignal
}

/** 模型路由信息。 */
export interface ModelRoute {
  /** provider 路由名。 */
  readonly provider: string
  /** 模型 id。 */
  readonly model: string
  /** 推理强度（可选）。 */
  readonly reasoningEffort?: string
}

/** 模型路由解析结果。 */
export interface ModelRouteLookup {
  /** 解析出的路由。 */
  readonly route?: ModelRoute
  /** 解析失败原因。 */
  readonly reason?: string
}

/** 内容块（本插件只处理文本块）。 */
export interface TextBlockLike {
  readonly type: 'text'
  readonly text: string
}

/** 子代理终态结果。 */
export interface SubagentResultLike {
  readonly output: readonly unknown[]
  readonly diagnostic?: string
  readonly stopReason: string
}

/** 一次子代理运行句柄。 */
export interface SubagentRunLike {
  readonly id: string
  readonly result: Promise<SubagentResultLike>
  dispose(): Promise<void>
}

/** 子代理启动请求。 */
export interface SubagentStartRequestLike {
  readonly label: string
  readonly prompt: readonly TextBlockLike[]
  readonly parent: unknown
  readonly signal: AbortSignal
}

/** 工具与执行主机的关系（DSH 0.3.0-rc.3+ / 0.4.0 `ToolDefinition.host`）。 */
export type ToolHostMode = 'bound' | 'explicit' | 'independent'

/** 宿主 `subagents` 服务的最小面。 */
export interface SubagentsServiceLike {
  list(): string[]
  getProvider?(name: string): { readonly name: string } | undefined
  start(name: string, request: SubagentStartRequestLike): Promise<SubagentRunLike>
}
