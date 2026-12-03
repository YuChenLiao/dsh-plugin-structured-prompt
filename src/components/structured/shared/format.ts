/**
 * 输出格式的语义：格式引导头、默认骨架、按真实字段渲染输出段、以及说明与格式类型的关系。
 *
 * v0.6.0 契约升级：
 *  - 把「格式引导头」（无占位符）与「空字段时的默认骨架」拆分；
 *  - 当用户或模板已经提供了 `fields`、且 `outputSpec` 为空或仍是未改过的默认骨架时，
 *    按所选格式直接渲染真实字段，不再残留 `- field_name: type // 说明` 或冲突的默认
 *    `## 结论 / ## 依据 / ## 后续动作` 占位结构，也不再重复输出多余的 `字段说明：` 标题；
 *  - 切回「未指定」（`''`）时，若 `outputSpec` 恰好仍是某套默认骨架，自动清空。
 */
import type { OutputFormat } from './types.js'

/** 输出格式类型到「默认编辑骨架」的映射（仅在没有 `fields` 时作为默认契约或编辑起点）。 */
export const OUTPUT_FORMAT_SKELETONS: Record<Exclude<OutputFormat, ''>, string> = {
  json: [
    '以 JSON 输出，字段如下：',
    '- field_name: type  // 说明',
  ].join('\n'),
  markdown: [
    '以 Markdown 输出，结构如下：',
    '## 结论',
    '## 依据',
    '## 后续动作',
  ].join('\n'),
  table: [
    '以 Markdown 表格输出，列如下：',
    '| 项 | 值 | 说明 |',
    '| --- | --- | --- |',
  ].join('\n'),
  text: '以纯文本输出，先给结论，再给依据，不要使用 Markdown 标记。',
}

/**
 * 取某个格式类型的默认骨架。
 * @param format - 格式类型。
 * @returns 骨架文本；空串或越界值返回空串。
 */
export function resolveSkeleton(format: OutputFormat): string {
  if (!Object.hasOwn(OUTPUT_FORMAT_SKELETONS, format)) return ''
  return OUTPUT_FORMAT_SKELETONS[format as Exclude<OutputFormat, ''>]
}

/**
 * 「输出格式说明」与所选格式类型的关系。
 * - `empty`：说明为空；
 * - `matches`：说明就是当前格式的默认骨架；
 * - `extends`：说明 = 当前格式默认骨架 + 追加内容；
 * - `detached`：说明与所选格式无关（手写说明优先）。
 */
export type FormatSpecStatus = 'empty' | 'matches' | 'extends' | 'detached'

/**
 * 判断格式说明与格式类型的关系。
 * @param spec - 格式说明。
 * @param format - 所选格式类型。
 * @returns 关系状态。
 */
export function formatSpecStatus(spec: string, format: OutputFormat): FormatSpecStatus {
  const trimmed = spec.trim()
  if (trimmed === '') return 'empty'
  const skeleton = resolveSkeleton(format)
  if (skeleton === '') return 'detached'
  if (trimmed === skeleton) return 'matches'
  if (trimmed.startsWith(skeleton)) return 'extends'
  return 'detached'
}

/** 判断一条字段描述是否适合作为 Markdown 表格的简洁列名。 */
function isSimpleTableColumn(item: string): boolean {
  return item.length <= 24 && !/[|:：\n]/.test(item)
}

/**
 * 按所选输出格式与真实 `fields` 渲染输出格式段的文本块。
 *
 * 规则：
 *  - 若 `fields` 非空且 `providedSpec` 为空或恰好等于当前格式的默认骨架：按格式直接输出真字段
 *    （无占位符、无冲突默认小节、无重复 `字段说明：`）；
 *  - 若用户手写了自定义 `outputSpec`（或在默认骨架后追加了内容）：完整保留 `providedSpec`，
 *    并在其后附 `字段说明：`；
 *  - 若 `fields` 为空：保留 `providedSpec` 或回退当前格式的默认骨架。
 * @param format - 所选输出格式类型。
 * @param providedSpec - 已清洗的 `outputSpec`。
 * @param fields - 已清洗的非空 `fields` 列表。
 * @returns 合并后的格式与字段文本块（不含「表达要求」）。
 */
export function renderFormatAndFields(
  format: OutputFormat,
  providedSpec: string,
  fields: readonly string[],
): string {
  const skeleton = resolveSkeleton(format)
  const isDefault = providedSpec === '' || (skeleton !== '' && providedSpec === skeleton)

  if (fields.length > 0 && format !== '' && isDefault && Object.hasOwn(OUTPUT_FORMAT_SKELETONS, format)) {
    switch (format) {
      case 'json':
        return ['以 JSON 输出，字段如下：', ...fields.map(item => `- ${item}`)].join('\n')
      case 'markdown':
        return ['以 Markdown 输出，结构如下：', ...fields.map(item => `## ${item}`)].join('\n')
      case 'table':
        if (fields.every(isSimpleTableColumn)) {
          const header = `| ${fields.join(' | ')} |`
          const divider = `| ${fields.map(() => '---').join(' | ')} |`
          return ['以 Markdown 表格输出，列如下：', header, divider].join('\n')
        }
        return ['以 Markdown 表格输出，列如下：', ...fields.map(item => `- ${item}`)].join('\n')
      case 'text':
        return [
          OUTPUT_FORMAT_SKELETONS.text,
          '字段说明：',
          ...fields.map(item => `- ${item}`),
        ].join('\n')
    }
  }

  return [
    providedSpec !== '' ? providedSpec : skeleton,
    fields.length === 0 ? '' : ['字段说明：', ...fields.map(item => `- ${item}`)].join('\n'),
  ].filter(text => text !== '').join('\n')
}

/**
 * 按新选的格式类型更新「输出格式说明」。
 *
 *  - 切回「未指定」（`''`）且当前恰好是某套默认骨架 → 自动清空，避免残留旧骨架；
 *  - 当前为空或恰好是某套默认骨架 → 整段替换为新骨架；
 *  - 当前以某套默认骨架开头且追加过内容 → 只替换骨架前缀、保留追加部分；
 *  - 完全手写 → 原样保留。
 * @param current - 当前的格式说明。
 * @param format - 新选的格式类型。
 * @returns 更新后的格式说明。
 */
export function applyFormatChoice(current: string, format: OutputFormat): string {
  const trimmed = current.trim()
  const known: string[] = Object.values(OUTPUT_FORMAT_SKELETONS)
  const skeleton = resolveSkeleton(format)
  if (skeleton === '') {
    return known.includes(trimmed) ? '' : current
  }
  if (trimmed === '' || known.includes(trimmed)) return skeleton
  const previous = known.find(item => trimmed.startsWith(item))
  return previous === undefined ? current : skeleton + trimmed.slice(previous.length)
}
