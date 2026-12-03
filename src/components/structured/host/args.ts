/**
 * 工具参数的处理：收窄、默认值回退、以及工具名/用途的配对拆分。
 *
 * v0.6.0 加固：
 *  - 明确拒绝数组与未知顶层键（与 `TOOL_PARAMETERS_SCHEMA` 的 `additionalProperties: false` 对齐）；
 *  - 枚举字段校验前先 `trim`；
 *  - `splitCallableTools` 使用 `[\s\S]*` 支持跨行用途说明。
 */
import { OUTPUT_FORMAT_SKELETONS } from '../shared/format.js'
import { TEMPLATES } from '../shared/templates.js'

/** 需要按「字符串数组」读取的字段名。 */
export const ARRAY_FIELDS = ['rules', 'forbidden', 'callable_tools', 'tool_guidance', 'fields'] as const

/** 需要按「字符串」读取的非必填字段名。 */
export const STRING_FIELDS = [
  'template', 'background', 'success_criteria', 'tool_policy', 'tool_failure',
  'output_format', 'output_spec', 'language_tone', 'fallback', 'examples',
] as const

const KNOWN_TOP_LEVEL_KEYS = new Set<string>([
  'role', 'goal', 'delegate', ...STRING_FIELDS, ...ARRAY_FIELDS,
])

const ENUM_FIELDS: Record<string, readonly string[]> = {
  output_format: Object.keys(OUTPUT_FORMAT_SKELETONS),
  tool_policy: ['auto', 'manual'],
  template: TEMPLATES.map(template => template.id),
}

export interface ToolArgs extends Record<string, unknown> {
  role?: unknown
  goal?: unknown
}

export interface DelegateArgs {
  readonly label?: string
  readonly provider?: string
}

export interface NarrowedArgs {
  role?: string
  goal?: string
  delegate?: DelegateArgs
  [field: string]: string | string[] | DelegateArgs | undefined
}

/**
 * 把模型传入的参数收窄成可用形状。
 * @param raw - 模型传入的参数。
 * @returns 收窄后的参数。
 * @throws {Error} 字段类型不符、未知键、枚举越界，或「未指模板且缺 role/goal」时。
 */
export function narrowArgs(raw: unknown): NarrowedArgs {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('arguments must be an object')
  }
  const args = raw as ToolArgs
  const problems: string[] = []

  for (const key of Object.keys(args)) {
    if (!KNOWN_TOP_LEVEL_KEYS.has(key)) {
      problems.push(`unknown argument "${key}"`)
    }
  }

  const usesTemplate = typeof args['template'] === 'string' && args['template'].trim() !== ''
  for (const field of ['role', 'goal'] as const) {
    const value = args[field]
    if (value !== undefined && typeof value !== 'string') {
      problems.push(`${field} must be a string`)
      continue
    }
    if (typeof value === 'string' && value.trim() !== '') continue
    if (usesTemplate) continue
    problems.push(
      `${field} is required and must be a non-empty string `
      + '(or pass `template`: every built-in template carries a role and a goal)',
    )
  }
  for (const field of STRING_FIELDS) {
    const value = args[field]
    if (value !== undefined && typeof value !== 'string') problems.push(`${field} must be a string`)
  }
  for (const field of ARRAY_FIELDS) {
    const value = args[field]
    if (value === undefined) continue
    if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
      problems.push(`${field} must be an array of strings`)
    }
  }
  for (const [field, allowed] of Object.entries(ENUM_FIELDS)) {
    const value = args[field]
    if (value === undefined) continue
    if (typeof value === 'string' && value.trim() === '') continue
    if (typeof value !== 'string' || !allowed.includes(value.trim())) {
      problems.push(`${field} must be one of: ${allowed.join(', ')}`)
    }
  }
  const rawDelegate = args['delegate']
  let delegate: DelegateArgs | undefined
  if (rawDelegate !== undefined) {
    if (typeof rawDelegate !== 'object' || rawDelegate === null || Array.isArray(rawDelegate)) {
      problems.push('delegate must be an object')
    } else {
      const record = rawDelegate as Record<string, unknown>
      for (const [key, value] of Object.entries(record)) {
        if (key !== 'label' && key !== 'provider') {
          problems.push(`delegate.${key} is not a supported field`)
        } else if (typeof value !== 'string') {
          problems.push(`delegate.${key} must be a string`)
        }
      }
      const label = record['label']
      const provider = record['provider']
      delegate = {
        ...(typeof label === 'string' ? { label } : {}),
        ...(typeof provider === 'string' ? { provider } : {}),
      }
    }
  }
  if (problems.length > 0) throw new Error(`invalid arguments: ${problems.join('; ')}`)

  const narrowed: NarrowedArgs = {}
  for (const field of ['role', 'goal'] as const) {
    const value = args[field]
    if (typeof value === 'string' && value.trim() !== '') narrowed[field] = value.trim()
  }
  if (delegate !== undefined) narrowed['delegate'] = delegate
  for (const field of STRING_FIELDS) {
    const value = args[field]
    if (typeof value === 'string') {
      narrowed[field] = Object.hasOwn(ENUM_FIELDS, field) ? value.trim() : value
    }
  }
  for (const field of ARRAY_FIELDS) {
    const value = args[field]
    if (Array.isArray(value)) narrowed[field] = value as string[]
  }
  return narrowed
}

function isBlankItem(item: unknown): boolean {
  return typeof item === 'string' && item.trim() === ''
}

export function prefer<T>(provided: T | undefined, fallback: T): T {
  if (provided === undefined) return fallback
  if (isBlankItem(provided)) return fallback
  if (Array.isArray(provided) && provided.every(isBlankItem)) return fallback
  return provided
}

export function isProvidedList(items: readonly string[] | undefined): boolean {
  return items !== undefined && !items.every(isBlankItem)
}

export function splitCallableTools(entries: readonly string[]): { tools: string[]; slots: string[] } {
  const tools: string[] = []
  const slots: string[] = []
  for (const entry of entries) {
    const matched = /^([^：:]*)[：:]([\s\S]*)$/.exec(entry)
    if (matched === null) {
      tools.push(entry.trim())
      slots.push('')
    } else {
      tools.push((matched[1] ?? '').trim())
      slots.push((matched[2] ?? '').trim())
    }
  }
  return { tools, slots }
}
