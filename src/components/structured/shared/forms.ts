/**
 * 表单的构造、校验与序列化工具。
 *
 * v0.6.0 拆分与加固：
 *  - 拆出纯函数 `validateFormPatch(record)`，供自动填充 / 转化直接校验模型返回的裸对象，
 *    不再经过导出文档的版本号检查（根治每次自动填充误报「旧导出文件」警告与潜在 500）；
 *  - 使用 `Object.hasOwn(FIELD_SHAPES, key)` 防原型键污染；
 *  - `completeForm` 深拷贝数组字段并自动对齐 `toolSlots` 长度，避免外部修改污染模板单例，
 *    也避免导入/填充 `callableTools` 后「用途」输入框写入失效。
 */
import { OUTPUT_FORMAT_SKELETONS } from './format.js'
import type { PromptForm, ToolPolicy } from './types.js'

/** 导出文档的当前 schema 版本。 */
export const FORM_DOCUMENT_VERSION = 1

/** 导出/导入的 JSON 文档形状。 */
export interface FormDocument {
  version: number
  form: PromptForm
}

const TOOL_POLICY_VALUES = ['', 'auto', 'manual'] as const satisfies readonly ToolPolicy[]
const OUTPUT_FORMAT_VALUES: readonly string[] = ['', ...Object.keys(OUTPUT_FORMAT_SKELETONS)]

/** 每个字段的运行时形状（`PromptForm` 增删字段时编译期强制对齐）。 */
export const FIELD_SHAPES = {
  role: 'string',
  goal: 'string',
  background: 'string',
  successCriteria: 'string',
  rules: 'string[]',
  forbidden: 'string[]',
  toolPolicy: 'tool-policy',
  callableTools: 'string[]',
  toolSlots: 'string[]',
  toolGuidance: 'string[]',
  toolFailure: 'string',
  outputSpec: 'string',
  outputFormat: 'output-format',
  languageTone: 'string',
  fields: 'string[]',
  fallback: 'string',
  examples: 'string',
} as const satisfies Record<keyof PromptForm, string>

/**
 * 空白表单。
 * @returns 全新的空白表单。
 */
export function createEmptyForm(): PromptForm {
  return {
    role: '',
    goal: '',
    background: '',
    successCriteria: '',
    rules: [],
    forbidden: [],
    toolPolicy: '',
    callableTools: [],
    toolSlots: [],
    toolGuidance: [],
    toolFailure: '',
    outputSpec: '',
    outputFormat: '',
    languageTone: '',
    fields: [],
    fallback: '',
    examples: '',
  }
}

/**
 * 将 `toolSlots` 长度对齐到 `callableTools`（不足补空串，多余截断）。
 * @param tools - 工具名列表。
 * @param slots - 原用途列表。
 * @returns 与 `tools` 等长的用途列表副本。
 */
export function alignToolSlots(
  tools: readonly string[],
  slots: readonly string[],
): string[] {
  return tools.map((_, index) => slots[index] ?? '')
}

/**
 * 用片段补全成完整表单（深拷贝数组并对齐 `toolSlots` 长度）。
 * @param patch - 部分字段。
 * @returns 完整表单。
 */
export function completeForm(patch: Partial<PromptForm>): PromptForm {
  const merged: PromptForm = {
    ...createEmptyForm(),
    ...patch,
    rules: [...(patch.rules ?? [])],
    forbidden: [...(patch.forbidden ?? [])],
    callableTools: [...(patch.callableTools ?? [])],
    toolSlots: [...(patch.toolSlots ?? [])],
    toolGuidance: [...(patch.toolGuidance ?? [])],
    fields: [...(patch.fields ?? [])],
  }
  merged.toolSlots = alignToolSlots(merged.callableTools, merged.toolSlots)
  return merged
}

/**
 * 把表单序列化成带版本号的导出文档。
 * @param form - 表单字段。
 * @returns 可写进文件的文档对象。
 */
export function serializeForm(form: PromptForm): FormDocument {
  return { version: FORM_DOCUMENT_VERSION, form }
}

/** 解析结果：通过校验的字段片段 + 被忽略内容的说明。 */
export interface ParsedForm {
  patch: Partial<PromptForm>
  warnings: string[]
}

/**
 * 按声明的形状校验一个字段值。
 * @param value - 待校验的值。
 * @param shape - 期望形状。
 * @returns 是否合法。
 */
export function matchesShape(value: unknown, shape: string): boolean {
  if (shape === 'string') return typeof value === 'string'
  if (shape === 'string[]') {
    return Array.isArray(value) && value.every(item => typeof item === 'string')
  }
  if (shape === 'tool-policy') return TOOL_POLICY_VALUES.includes(value as ToolPolicy)
  if (shape === 'output-format') return OUTPUT_FORMAT_VALUES.includes(value as string)
  return false
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 校验一个原始字段对象，只保留已知字段并拷贝数组值。
 *
 * 供自动填充 / 提示词库转化直接复用（不走导出文档的 `version` 检查）。
 * @param source - 原始字段键值对。
 * @returns 校验后的片段与告警列表。
 */
export function validateFormPatch(source: Record<string, unknown>): ParsedForm {
  const warnings: string[] = []
  const patch: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(source)) {
    if (!Object.hasOwn(FIELD_SHAPES, key)) {
      warnings.push(`忽略未知字段 ${key}`)
      continue
    }
    const shape = FIELD_SHAPES[key as keyof PromptForm]
    if (!matchesShape(value, shape)) {
      warnings.push(`忽略字段 ${key}：取值不符合 ${shape}`)
      continue
    }
    patch[key] = Array.isArray(value) ? [...value] : value
  }
  return { patch: patch as Partial<PromptForm>, warnings }
}

/**
 * 解析导入的表单文档（兼容带版本号文档与旧版裸表单）。
 * @param text - 文件内容。
 * @returns 表单片段与被忽略内容的说明。
 * @throws {Error} 内容不是合法 JSON、顶层不是对象或版本号非法时。
 */
export function parseFormDocument(text: string): ParsedForm {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('不是合法的 JSON')
  }
  if (!isPlainObject(raw)) {
    throw new Error('顶层必须是对象')
  }

  const warnings: string[] = []
  let source: Record<string, unknown> = raw

  if ('version' in raw) {
    const version = raw['version']
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
      throw new Error('version 必须是正整数')
    }
    if (version > FORM_DOCUMENT_VERSION) {
      warnings.push(`文档版本 ${version} 比本插件支持的 ${FORM_DOCUMENT_VERSION} 新，未识别的字段会被忽略`)
    }
    const inner = raw['form']
    if (!isPlainObject(inner)) {
      throw new Error('form 必须是对象')
    }
    source = inner
  } else if (isPlainObject(raw['form'])) {
    warnings.push('缺少版本号：已按 form 字段的内容解析')
    source = raw['form']
  } else {
    warnings.push('这是没有版本号的旧导出文件，已按最初版本解析')
  }

  const validated = validateFormPatch(source)
  return {
    patch: validated.patch,
    warnings: [...warnings, ...validated.warnings],
  }
}
