/**
 * 结构化提示词组件的共享类型：表单字段与组件状态。
 *
 * v0.6.0 彻底废除弹窗后：
 *  - 移除 `active` 弹窗开关；
 *  - 新增 `view: 'edit' | 'preview'`（侧栏顶部编辑/预览双切页）与 `undoSnapshot`（破坏性覆盖前快照）。
 */

/** 工具调用策略。 */
export type ToolPolicy = '' | 'auto' | 'manual'

/** 输出格式类型。 */
export type OutputFormat = '' | 'json' | 'markdown' | 'table' | 'text'

/** 表单里所有字符串数组字段名。 */
export type ListFieldKey = 'rules' | 'forbidden' | 'toolGuidance' | 'fields' | 'callableTools' | 'toolSlots'

/** 分组内以逐条编辑器呈现的字段。 */
export type EditorFieldKey = 'rules' | 'forbidden' | 'toolGuidance' | 'fields'

/** 表单视图切页：编辑表单 / 全高预览成稿与预算。 */
export type FormView = 'edit' | 'preview'

/** 结构化提示词的全部表单字段。 */
export interface PromptForm {
  role: string
  goal: string
  background: string
  successCriteria: string
  rules: string[]
  forbidden: string[]
  toolPolicy: ToolPolicy
  callableTools: string[]
  toolSlots: string[]
  toolGuidance: string[]
  toolFailure: string
  outputSpec: string
  outputFormat: OutputFormat
  languageTone: string
  fields: string[]
  fallback: string
  examples: string
}

/** 一个会话的结构化输入状态。 */
export interface StructuredState {
  /** 当前切页（编辑 / 预览）。 */
  view: FormView
  /** 表单字段。 */
  form: PromptForm
  /** 已折叠的分组 id；基础信息永不出现于此。 */
  collapsed: string[]
  /** 当前表单套用的内置模板 id；空串表示非模板套用态。 */
  appliedTemplate: string
  /** 自动填充的输入与状态。 */
  assist: AssistState
  /** 上一次破坏性操作（清空 / 套用模板 / 导入 / 自动填充 / 库转化）前的快照，用于一键撤销。 */
  undoSnapshot: PromptForm | null
}

/** 四个分组的元数据。 */
export interface SectionMeta {
  readonly id: string
  readonly title: string
  readonly collapsible: boolean
}

/** 可逐条编辑的数组字段元数据。 */
export interface ListFieldMeta {
  readonly key: EditorFieldKey
  readonly label: string
  readonly placeholder: string
}

/** 内置模板。 */
export interface PromptTemplate {
  readonly id: string
  readonly label: string
  readonly whenToUse: string
  build(): PromptForm
}

/** 自动填充状态。 */
export interface AssistState {
  brief: string
  status: 'idle' | 'running' | 'done' | 'failed'
  error: string
  warnings: string[]
}
