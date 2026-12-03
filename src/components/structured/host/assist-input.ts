/**
 * 自动填充的**输入解析**：模型输出 JSON 提取与请求体校验。
 *
 * v0.6.0 加固：
 *  - `extractJsonObject` 优先提取 ```` ```json ```` 代码围栏，并循环扫描所有 `{` 尝试配对解析，
 *    不再因为前言里出现 `{`（例如提及 `{{变量}}`）就提前放弃；
 *  - `narrowCurrent` 复用 `matchesShape`，严格校验 `toolPolicy` / `outputFormat` 枚举；
 *  - `parseAssistRequest` 对 `sessionId` 做 trim、拒绝未知 `action`、给 `convert.source` 加 413 上限。
 */
import { FIELD_SHAPES, matchesShape } from '../shared/forms.js'
import type { PromptForm } from '../shared/types.js'
export { findSession, isSessionLike } from '../../../acl/host/model.js'

/** `convert` 原文请求体的硬上限（字符），防超大请求打爆内存。 */
const CONVERT_MAX_REQUEST_CHARS = 200_000

/** 从指定 `{` 起点按括号配对尝试解析一个 JSON 对象。 */
function tryParseObjectAt(text: string, start: number): Record<string, unknown> | undefined {
  let depth = 0
  let inString = false
  let escaped = false
  for (let index = start; index < text.length; index += 1) {
    const char = text[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') { inString = true; continue }
    if (char === '{') { depth += 1; continue }
    if (char !== '}') continue
    depth -= 1
    if (depth > 0) continue
    try {
      const parsed: unknown = JSON.parse(text.slice(start, index + 1))
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      return undefined
    }
    return undefined
  }
  return undefined
}

/**
 * 从模型输出中提取第一个合法的 JSON 对象。
 *
 * 先尝试提取 ```json / ``` 代码围栏内部，若未命中则逐个扫描文本中的 `{` 尝试括号配对解析。
 * 不做任何启发式 JSON 修补，避免掩盖语法错误。
 * @param text - 模型输出。
 * @returns 解析出的普通对象；找不到或解析失败时为 `undefined`。
 */
export function extractJsonObject(text: string): Record<string, unknown> | undefined {
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi
  let fenceMatch: RegExpExecArray | null
  while ((fenceMatch = fenceRegex.exec(text)) !== null) {
    const body = (fenceMatch[1] ?? '').trim()
    const brace = body.indexOf('{')
    if (brace >= 0) {
      const parsed = tryParseObjectAt(body, brace)
      if (parsed !== undefined) return parsed
    }
  }

  let cursor = text.indexOf('{')
  while (cursor >= 0) {
    const parsed = tryParseObjectAt(text, cursor)
    if (parsed !== undefined) return parsed
    cursor = text.indexOf('{', cursor + 1)
  }
  return undefined
}

/**
 * 按 {@link FIELD_SHAPES} 严格收窄表单当前值（用于回传给模型参考）。
 * @param raw - 请求里的 `current`。
 * @returns 只含已知字段且通过形状/枚举校验的部分。
 */
export function narrowCurrent(raw: unknown): Partial<PromptForm> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  const record = raw as Record<string, unknown>
  const narrowed: Record<string, unknown> = {}
  for (const [key, shape] of Object.entries(FIELD_SHAPES)) {
    const value = record[key]
    if (value === undefined) continue
    if (!matchesShape(value, shape)) continue
    narrowed[key] = Array.isArray(value) ? [...value] : value
  }
  return narrowed as Partial<PromptForm>
}

export type AssistAction = 'expand' | 'convert'

export interface AssistRequest {
  readonly action: AssistAction
  readonly brief: string
  readonly source: string
  readonly title: string
  readonly sessionId: string
  readonly current: Partial<PromptForm>
}

export interface AssistRequestFailure {
  readonly error: string
  readonly status: number
}

export type ParsedAssistRequest =
  | { readonly ok: true; readonly request: AssistRequest }
  | { readonly ok: false; readonly failure: AssistRequestFailure }

/**
 * 解析并校验自动填充 / 转化请求体。
 * @param request - Fetch Request。
 * @param limits - 长度上限。
 * @returns 校验结果。
 */
export async function parseAssistRequest(
  request: Request,
  limits: { readonly maxBrief: number },
): Promise<ParsedAssistRequest> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return { ok: false, failure: { error: '请求体不是 JSON', status: 400 } }
  }
  const record = (typeof body === 'object' && body !== null && !Array.isArray(body) ? body : {}) as Record<string, unknown>

  const rawAction = record['action']
  if (rawAction !== undefined && rawAction !== 'expand' && rawAction !== 'convert') {
    return { ok: false, failure: { error: `不支持的 action：${String(rawAction)}`, status: 400 } }
  }
  const action: AssistAction = rawAction === 'convert' ? 'convert' : 'expand'

  const sessionId = typeof record['sessionId'] === 'string' ? record['sessionId'].trim() : ''
  if (sessionId === '') {
    return { ok: false, failure: { error: '缺少 sessionId', status: 400 } }
  }

  if (action === 'convert') {
    const source = typeof record['source'] === 'string' ? record['source'] : ''
    if (source.trim() === '') {
      return { ok: false, failure: { error: '没有可转化的原文', status: 400 } }
    }
    if (source.length > CONVERT_MAX_REQUEST_CHARS) {
      return { ok: false, failure: { error: `原文太长（上限 ${CONVERT_MAX_REQUEST_CHARS} 字）`, status: 413 } }
    }
    return {
      ok: true,
      request: {
        action,
        source,
        title: typeof record['title'] === 'string' ? record['title'] : '',
        sessionId,
        brief: '',
        current: {},
      },
    }
  }

  const brief = typeof record['brief'] === 'string' ? record['brief'].trim() : ''
  if (brief === '') return { ok: false, failure: { error: '请先写一句需求', status: 400 } }
  if (brief.length > limits.maxBrief) {
    return { ok: false, failure: { error: `需求太长（上限 ${limits.maxBrief} 字）`, status: 413 } }
  }
  return {
    ok: true,
    request: { action, brief, source: '', title: '', sessionId, current: narrowCurrent(record['current']) },
  }
}
