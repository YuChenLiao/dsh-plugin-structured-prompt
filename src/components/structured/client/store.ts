/**
 * 结构化提示词组件的会话状态（client 半边）。
 *
 * 通过 `src/acl/client/store.ts` 的 `defineScopedStore` 建库，按 `scopeKey` 缓存实例，
 * 保证入口按钮、原生右侧栏 tab、better-sidebar tab 共享同一份会话状态。
 *
 * v0.6.0 升级：
 *  - 彻底废除弹窗后移除 `open`/`close` 与 `active`；
 *  - 新增 `setView('edit' | 'preview')`、`expandSections`、`undo`；
 *  - `setForm` / `mergeForm` / `setItem` 自动对齐 `toolSlots` 长度，根治手动工具用途输入失效；
 *  - 破坏性覆盖前自动记录 `undoSnapshot`，支持一键撤销。
 */
import type { StoreHandle } from '@deepseek-ai/dsh-client-store'
import { defineScopedStore } from '../../../acl/client/store.js'
import type {
  AssistState,
  FormView,
  ListFieldKey,
  PromptForm,
  StructuredState,
} from '../shared/types.js'
import { alignToolSlots, completeForm, createEmptyForm } from '../shared/forms.js'

function emptyState(): StructuredState {
  return {
    view: 'edit',
    form: createEmptyForm(),
    collapsed: ['rules', 'tools', 'output'],
    appliedTemplate: '',
    assist: { brief: '', status: 'idle', error: '', warnings: [] },
    undoSnapshot: null,
  }
}

/** 判断表单是否含任何非空内容（空白表单覆盖前不必占快照）。 */
function hasFormContent(form: PromptForm): boolean {
  return form.role.trim() !== ''
    || form.goal.trim() !== ''
    || form.background.trim() !== ''
    || form.successCriteria.trim() !== ''
    || form.rules.some(x => x.trim() !== '')
    || form.forbidden.some(x => x.trim() !== '')
    || form.toolPolicy !== ''
    || form.callableTools.some(x => x.trim() !== '')
    || form.toolGuidance.some(x => x.trim() !== '')
    || form.toolFailure.trim() !== ''
    || form.outputSpec.trim() !== ''
    || form.outputFormat !== ''
    || form.languageTone.trim() !== ''
    || form.fields.some(x => x.trim() !== '')
    || form.fallback.trim() !== ''
    || form.examples.trim() !== ''
}

function snapshotOf(form: PromptForm): PromptForm {
  return completeForm(form)
}

/** 推算一次补丁涉及哪些可折叠分组（自动展开让用户直接看到写入的内容）。 */
export function sectionsTouchedBy(patch: Partial<PromptForm>): string[] {
  const touched: string[] = []
  if ((patch.rules?.length ?? 0) > 0 || (patch.forbidden?.length ?? 0) > 0) touched.push('rules')
  if (
    (patch.toolPolicy !== undefined && patch.toolPolicy !== '')
    || (patch.callableTools?.length ?? 0) > 0
    || (patch.toolGuidance?.length ?? 0) > 0
    || (patch.toolFailure !== undefined && patch.toolFailure.trim() !== '')
  ) touched.push('tools')
  if (
    (patch.outputFormat !== undefined && patch.outputFormat !== '')
    || (patch.outputSpec !== undefined && patch.outputSpec.trim() !== '')
    || (patch.languageTone !== undefined && patch.languageTone.trim() !== '')
    || (patch.fields?.length ?? 0) > 0
    || (patch.fallback !== undefined && patch.fallback.trim() !== '')
    || (patch.examples !== undefined && patch.examples.trim() !== '')
  ) touched.push('output')
  return touched
}

export interface StructuredActions {
  setView(draft: StructuredState, view: FormView): void
  setForm(draft: StructuredState, form: Partial<PromptForm>): void
  mergeForm(draft: StructuredState, patch: Partial<PromptForm>): void
  setField<K extends keyof PromptForm>(draft: StructuredState, key: K, value: PromptForm[K]): void
  addItem(draft: StructuredState, key: ListFieldKey, value: string): void
  setItem<K extends ListFieldKey>(draft: StructuredState, key: K, index: number, value: string): void
  removeItem(draft: StructuredState, key: ListFieldKey, index: number): void
  moveItem(draft: StructuredState, key: ListFieldKey, index: number, delta: number): void
  addTool(draft: StructuredState): void
  removeTool(draft: StructuredState, index: number): void
  toggleSection(draft: StructuredState, id: string): void
  expandSections(draft: StructuredState, ids: readonly string[]): void
  setAppliedTemplate(draft: StructuredState, id: string): void
  setAssistBrief(draft: StructuredState, brief: string): void
  patchAssist(draft: StructuredState, patch: Partial<AssistState>): void
  undo(draft: StructuredState): void
  reset(draft: StructuredState): void
}

export type StructuredInputStore = StoreHandle<StructuredState, StructuredActions>

/**
 * 声明结构化提示词的会话 store（经防腐层按 `scopeKey` 去重缓存）。
 * @returns store 句柄。
 */
export function createStructuredInputStore(): StructuredInputStore {
  return defineScopedStore<StructuredState, StructuredActions>({
    init: emptyState,
    actions: {
      setView: (draft, view) => { draft.view = view },
      setForm: (draft, form) => {
        if (hasFormContent(draft.form)) draft.undoSnapshot = snapshotOf(draft.form)
        draft.form = completeForm(form)
      },
      mergeForm: (draft, patch) => {
        if (hasFormContent(draft.form)) draft.undoSnapshot = snapshotOf(draft.form)
        Object.assign(draft.form, patch)
        draft.form.toolSlots = alignToolSlots(draft.form.callableTools, draft.form.toolSlots)
      },
      setField: (draft, key, value) => {
        draft.form[key] = value
        if (key === 'callableTools' || key === 'toolSlots') {
          draft.form.toolSlots = alignToolSlots(draft.form.callableTools, draft.form.toolSlots)
        }
      },
      addItem: (draft, key, value) => { draft.form[key].push(value) },
      setItem: (draft, key, index, value) => {
        if (index < 0) return
        if (key === 'toolSlots' && index < draft.form.callableTools.length) {
          draft.form.toolSlots = alignToolSlots(draft.form.callableTools, draft.form.toolSlots)
        }
        if (index >= draft.form[key].length) return
        draft.form[key][index] = value
      },
      removeItem: (draft, key, index) => {
        if (index < 0 || index >= draft.form[key].length) return
        draft.form[key].splice(index, 1)
      },
      moveItem: (draft, key, index, delta) => {
        const items = draft.form[key]
        const next = index + delta
        if (index < 0 || index >= items.length || next < 0 || next >= items.length) return
        const moved = items.splice(index, 1)[0]
        if (moved === undefined) return
        items.splice(next, 0, moved)
      },
      addTool: (draft) => {
        draft.form.callableTools.push('')
        draft.form.toolSlots = alignToolSlots(draft.form.callableTools, draft.form.toolSlots)
      },
      removeTool: (draft, index) => {
        const count = draft.form.callableTools.length
        if (index < 0 || index >= count) return
        draft.form.callableTools.splice(index, 1)
        draft.form.toolSlots = alignToolSlots(draft.form.callableTools, [
          ...draft.form.toolSlots.slice(0, index),
          ...draft.form.toolSlots.slice(index + 1),
        ])
      },
      toggleSection: (draft, id) => {
        const at = draft.collapsed.indexOf(id)
        if (at >= 0) draft.collapsed.splice(at, 1)
        else draft.collapsed.push(id)
      },
      expandSections: (draft, ids) => {
        if (ids.length === 0) return
        const drop = new Set(ids)
        draft.collapsed = draft.collapsed.filter(id => !drop.has(id))
      },
      setAppliedTemplate: (draft, id) => { draft.appliedTemplate = id },
      setAssistBrief: (draft, brief) => { draft.assist.brief = brief },
      patchAssist: (draft, patch) => { Object.assign(draft.assist, patch) },
      undo: (draft) => {
        if (draft.undoSnapshot === null) return
        draft.form = snapshotOf(draft.undoSnapshot)
        draft.undoSnapshot = null
        draft.appliedTemplate = ''
      },
      reset: (draft) => {
        if (hasFormContent(draft.form)) draft.undoSnapshot = snapshotOf(draft.form)
        draft.form = createEmptyForm()
        draft.appliedTemplate = ''
      },
    },
  })
}
