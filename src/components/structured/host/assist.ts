/**
 * 自动填充 / 提示词库转化路由（host 半边）。
 *
 * 所有宿主访问（路由注册、`llm.stream`、`sessions`/`modelSelection`、`subagents`）均走
 * `src/acl/host/` 防腐层：
 *  - 直接使用 `validateFormPatch` 校验模型输出，不再借道导出文档解析（无「旧导出文件」误报）；
 *  - 保留单次 LLM 调用的真实异常；客户端取消返回 499，超时返回 504，不带已 aborted 的 signal 回退；
 *  - 路由通过 `mountFetchRoute` 注册（自动 `scoped.effect` + `register.call` + `requestBody: 'buffered'`）。
 */
import { generateText, resolveLlmService } from '../../../acl/host/llm.js'
import { findSession, resolveModelRoute } from '../../../acl/host/model.js'
import { jsonResponse, mountFetchRoute } from '../../../acl/host/runtime.js'
import { probeSubagents, resolveProviderName, runForeground } from '../../../acl/host/subagents.js'
import type { HostContext, LookupContext } from '../../../acl/host/types.js'
import { validateFormPatch } from '../shared/forms.js'
import type { PromptForm } from '../shared/types.js'
import type { StructuredPluginConfig } from './config.js'
import { buildConvertPrompt } from './assist-convert-prompt.js'
import { extractJsonObject, parseAssistRequest } from './assist-input.js'
export { extractJsonObject, findSession, isSessionLike, narrowCurrent } from './assist-input.js'
import { buildAssistPrompt } from './assist-prompt.js'

/** 同源路由路径。 */
export const ASSIST_ROUTE_PATH = '/api/structured-prompt/assist'

/** 扩写 / 转化单次等待上限（毫秒）。 */
export const ASSIST_TIMEOUT_MS = 90_000

/** 一句话需求的最大长度（字符）。 */
const MAX_BRIEF_LENGTH = 2_000

/** 扩写 / 转化成功结果。 */
export interface AssistOutcome {
  readonly patch: Partial<PromptForm>
  readonly warnings: readonly string[]
  readonly provider: string
  readonly via: 'llm' | 'subagent'
}

/** 失败结果。 */
export interface AssistFailure {
  readonly error: string
  readonly status: number
}

/**
 * 执行一次自动填充或提示词库转化。
 * @param ctx - 作用域上下文。
 * @param request - Fetch Request。
 * @param config - 装载行配置。
 * @param outer - 外层上下文（服务查找兜底）。
 * @returns 补丁结果或可展示失败。
 */
export async function runAssist(
  ctx: LookupContext,
  request: Request,
  config: StructuredPluginConfig = {},
  outer?: LookupContext,
): Promise<AssistOutcome | AssistFailure> {
  const parsed = await parseAssistRequest(request, { maxBrief: MAX_BRIEF_LENGTH })
  if (!parsed.ok) return parsed.failure
  const req = parsed.request

  const contexts: LookupContext[] = outer === undefined ? [ctx] : [ctx, outer]
  const lookup = resolveModelRoute(contexts, req.sessionId, config)
  const llm = resolveLlmService(contexts)
  const subProbe = probeSubagents(contexts)

  if (lookup.route === undefined && !subProbe.ok) {
    return {
      error: `读不到可用的模型（${lookup.reason ?? '原因未知'}）；也没有配置 assistProvider / assistModel`,
      status: 501,
    }
  }
  if (llm === undefined && !subProbe.ok) {
    return {
      error: '当前宿主既没有暴露 llm.stream，也无法使用子代理回退，无法执行自动填充',
      status: 501,
    }
  }

  const timeoutSignal = AbortSignal.timeout(ASSIST_TIMEOUT_MS)
  const signal = AbortSignal.any([request.signal, timeoutSignal])
  const prompt = req.action === 'convert'
    ? buildConvertPrompt(req.source, req.title)
    : buildAssistPrompt(req.brief, req.current)

  let output: string | undefined
  let provider = ''
  let via: 'llm' | 'subagent' | undefined
  let llmError: string | undefined

  if (lookup.route !== undefined && llm !== undefined) {
    try {
      output = await generateText(llm, { ...lookup.route, prompt, signal })
      provider = `${lookup.route.provider}/${lookup.route.model}`
      via = 'llm'
    } catch (error) {
      if (request.signal.aborted) return { error: '请求已取消', status: 499 }
      if (timeoutSignal.aborted) {
        return { error: `扩写在 ${ASSIST_TIMEOUT_MS / 1000} 秒内没有完成`, status: 504 }
      }
      llmError = error instanceof Error ? error.message : String(error)
      output = undefined
    }
  }

  if (output === undefined) {
    if (!subProbe.ok) {
      const reason = llmError ?? lookup.reason ?? 'llm 服务不可用'
      return { error: `单次模型调用失败：${reason}`, status: 502 }
    }
    const parent = findSession(contexts, req.sessionId)
    if (parent === undefined) {
      return { error: '取不到当前会话，无法启动子代理', status: 409 }
    }
    let providerName: string
    try {
      providerName = resolveProviderName(subProbe.service, config.provider, 'assist')
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error), status: 501 }
    }
    try {
      const label = req.action === 'convert'
        ? 'structured-prompt:convert'
        : 'structured-prompt:autofill'
      const outcome = await runForeground(
        subProbe.service, providerName, prompt, label, parent, signal, 'assist',
      )
      output = outcome.output
      provider = providerName
      via = 'subagent'
    } catch (error) {
      if (request.signal.aborted) return { error: '请求已取消', status: 499 }
      if (timeoutSignal.aborted) {
        return { error: `扩写在 ${ASSIST_TIMEOUT_MS / 1000} 秒内没有完成`, status: 504 }
      }
      return {
        error: error instanceof Error ? error.message : String(error),
        status: 502,
      }
    }
  }

  const parsedOutput = extractJsonObject(output)
  if (parsedOutput === undefined) {
    return { error: `模型没有返回可解析的 JSON：${output.slice(0, 200)}`, status: 502 }
  }

  const { patch, warnings } = validateFormPatch(parsedOutput)
  if (Object.keys(patch).length === 0) {
    return {
      error: `模型的输出没有可用字段${warnings.length === 0 ? '' : `（${warnings.join('; ')}）`}`,
      status: 502,
    }
  }
  return { patch, warnings, provider, via: via ?? 'subagent' }
}

/**
 * 经由防腐层注册自动填充 / 转化同源路由。
 * @param ctx - 宿主上下文。
 * @param config - 装载行配置。
 */
export function registerAssistRoute(ctx: HostContext, config: StructuredPluginConfig): void {
  mountFetchRoute(ctx, {
    path: ASSIST_ROUTE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    label: 'structured-prompt: assist route',
    async handle(request, contexts) {
      const [scoped, outer] = contexts
      const result = await runAssist(scoped ?? ctx, request, config, outer)
      return 'error' in result
        ? jsonResponse({ error: result.error }, result.status)
        : jsonResponse(result, 200)
    },
  })
}
