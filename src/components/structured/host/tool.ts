/**
 * 模型可调用的结构化提示词构建工具。
 *
 * 与客户端表单共用 `../shared/prompt.ts` 的构建逻辑，两个入口产出的提示词完全一致。
 * 所有与 DSH 宿主交互（工具注册、subagents 能力探测与前台运行）均经由 `src/acl/host/` 防腐层。
 */
import { getService, registerHostTool } from '../../../acl/host/runtime.js'
import {
  assertSubagentsCapable,
  probeSubagents,
  resolveProviderName,
  runForeground,
} from '../../../acl/host/subagents.js'
import type { HostContext, TextBlockLike, ToolHostMode } from '../../../acl/host/types.js'
import { narrowArgs, prefer } from './args.js'
import { buildFromArgs } from './build.js'
import type { StructuredPromptValue } from './build.js'
import type { StructuredPluginConfig } from './config.js'
import { TOOL_DESCRIPTION, TOOL_OUTPUT_SCHEMA, TOOL_PARAMETERS_SCHEMA } from './parameters.js'

/** 模型可见的工具名。 */
export const STRUCTURED_PROMPT_TOOL = 'build_structured_prompt'

export type TextBlock = TextBlockLike

export interface StructuredPromptOutput extends StructuredPromptValue {
  readonly delegated: string
  readonly delegation: string
}

export interface ToolRunContextLike {
  readonly agent?: unknown
  readonly signal: AbortSignal
}

export interface ToolCallViewLike {
  readonly card: 'generic'
  readonly title: string
  readonly kind: 'other'
  readonly rawInput: unknown
}

export interface ToolDefinitionLike {
  readonly name: string
  readonly description: string
  readonly parameters: Record<string, unknown>
  readonly host?: ToolHostMode
  readonly output: {
    readonly schema: Record<string, unknown>
    render(args: unknown, value: StructuredPromptOutput): TextBlock[]
  }
  execute(args: unknown, exec: ToolRunContextLike): Promise<StructuredPromptOutput>
  presentCall?(args: unknown): ToolCallViewLike | undefined
}

/**
 * 构造工具定义。
 * @param ctx - host 侧插件上下文；省略时 `delegate` 会以「服务不可用」拒绝。
 * @param config - 装载行插件配置。
 * @returns registry-ready 的工具定义。
 */
export function createStructuredPromptTool(
  ctx?: HostContext,
  config?: StructuredPluginConfig,
): ToolDefinitionLike {
  return {
    name: STRUCTURED_PROMPT_TOOL,
    description: TOOL_DESCRIPTION,
    parameters: TOOL_PARAMETERS_SCHEMA,
    host: 'independent',
    output: {
      schema: TOOL_OUTPUT_SCHEMA,
      render: (_args, value) => {
        if (value.delegation !== '') {
          const body = value.delegated === ''
            ? '(the subagent produced no text output)'
            : value.delegated
          return [{
            type: 'text',
            text: `Delegated to a subagent (${value.delegation}); the built prompt was not added to this context.\n\n---\n${body}`,
          }]
        }
        if (value.missing.length > 0) {
          return [{
            type: 'text',
            text: `${value.prompt}\n\n---\n(Required field(s) still empty: ${value.missing.join(', ')}.)`,
          }]
        }
        // 仅在宿主子代理服务确实可用时才提示可走 `delegate`，避免诱导模型去踩不可用的路径。
        const canDelegate = probeSubagents([ctx]).ok
        const tail = canDelegate
          ? '(This text is now part of your context and is replayed on every later step; calling again with `delegate` keeps the next one out of it.)'
          : '(This text is now part of your context and is replayed on every later step.)'
        return [{
          type: 'text',
          text: `${value.prompt}\n\n---\n${tail}`,
        }]
      },
    },
    async execute(args, exec) {
      const narrowed = narrowArgs(args)
      const built = buildFromArgs(narrowed)
      const delegate = narrowed.delegate
      if (delegate === undefined) return { ...built, delegated: '', delegation: '' }

      // 先经防腐层统一探测子代理启动能力，在解析 provider 之前即挡住不完整的服务句柄。
      const rawSubagents = getService(ctx, 'subagents')
      const subagents = assertSubagentsCapable(rawSubagents, 'tool')
      if (exec.agent === undefined) {
        throw new Error('cannot delegate: this call has no owning agent to act as the parent')
      }
      const providerName = resolveProviderName(
        subagents,
        prefer(delegate.provider, config?.provider),
        'tool',
      )
      const outcome = await runForeground(
        subagents,
        providerName,
        built.prompt,
        prefer(delegate.label, STRUCTURED_PROMPT_TOOL),
        exec.agent,
        exec.signal,
        'tool',
      )
      return {
        ...built,
        delegated: outcome.output,
        delegation: `${outcome.provider}/${outcome.runId} (${outcome.stopReason})`,
      }
    },
    presentCall(args) {
      const goal = typeof args === 'object' && args !== null
        ? (args as { goal?: unknown }).goal
        : undefined
      const title = typeof goal === 'string' && goal.trim() !== ''
        ? goal.trim()
        : STRUCTURED_PROMPT_TOOL
      return { card: 'generic', title, kind: 'other', rawInput: args }
    },
  }
}

/**
 * 经由防腐层向宿主注册结构化提示词工具（自动托管 disposer 释放）。
 * @param ctx - host 侧插件上下文。
 * @param config - 装载行插件配置。
 * @returns 宿主返回的取消注册句柄。
 */
export function registerStructuredPromptTool(
  ctx: HostContext,
  config?: StructuredPluginConfig,
): unknown {
  return registerHostTool(
    ctx,
    createStructuredPromptTool(ctx, config),
    'structured-prompt: build_structured_prompt tool',
  )
}
