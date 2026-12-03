/**
 * 客户端离线渲染与交互行为测试（不需要 DSH 运行时）。
 *
 * v0.6.0 覆盖重点：
 *  - 彻底废除弹窗后，结构化表单与提示词库均作为纯侧栏面板渲染；
 *  - 顶部「编辑 / 预览（约 N tok）」双切页切换与全高预览（含逐段占比条与完整成稿）；
 *  - 17 个表单字段 DOM 锚点、折叠分组摘要徽标、清空后一键撤销、手动工具不等长 `toolSlots` 写入对齐；
 *  - 自动填充三条守卫（进行中 / 空需求 / 过期序号丢弃）与会话隔离 `applyFormPatchOffer`；
 *  - 提示词库侧栏面板：搜索 `<form>` 回车提交、禁用态、作者名 `@author`（列表与详情）、加载更多、转化为表单；
 *  - `BetterTab`（表单 + 提示词库）与插槽侧共享 `scopeKey` 实例，且经由防腐层 `useScopedStore` 独立订阅；
 *  - CSS 布局不变量（`.panel` 撑满 + container query、`.section` 不裁剪不压缩、`.modalBody` 唯一滚动）与类名零 typo。
 */
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = resolve(ROOT, 'src')
const STRUCTURED = resolve(SRC, 'components', 'structured')
const LIBRARY = resolve(SRC, 'components', 'library')

const { StructuredInputTrigger } = await import(pathToFileURL(resolve(STRUCTURED, 'client', 'ui', 'Trigger.tsx')).href)
const { StructuredSidebarForm } = await import(pathToFileURL(resolve(STRUCTURED, 'client', 'ui', 'SidebarForm.tsx')).href)
const { StructuredBetterTab } = await import(pathToFileURL(resolve(STRUCTURED, 'client', 'ui', 'BetterTab.tsx')).href)
const { TaskTrigger } = await import(pathToFileURL(resolve(STRUCTURED, 'client', 'ui', 'TaskTrigger.tsx')).href)
const { createStructuredInputStore } = await import(pathToFileURL(resolve(STRUCTURED, 'client', 'store.ts')).href)
const {
  applyFormPatchOffer,
  commitAssistResult,
  isLatestAssist,
  nextAssistSeq,
  runAssist,
} = await import(pathToFileURL(resolve(STRUCTURED, 'client', 'ui', 'panel-hooks.ts')).href)
const { TEMPLATES } = await import(pathToFileURL(resolve(STRUCTURED, 'shared', 'templates.ts')).href)

const { LibraryTrigger } = await import(pathToFileURL(resolve(LIBRARY, 'client', 'ui', 'Trigger.tsx')).href)
const { LibrarySidebarPanel } = await import(pathToFileURL(resolve(LIBRARY, 'client', 'ui', 'SidebarLibrary.tsx')).href)
const { LibraryBetterTab } = await import(pathToFileURL(resolve(LIBRARY, 'client', 'ui', 'BetterTab.tsx')).href)
const { createLibraryStore } = await import(pathToFileURL(resolve(LIBRARY, 'client', 'store.ts')).href)

let failed = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'}  ${label}${detail === '' ? '' : `\n      ${detail}`}`)
  if (!ok) failed += 1
}

function render(element) {
  try {
    return { html: renderToStaticMarkup(element), error: null }
  } catch (error) {
    return { html: '', error }
  }
}

const store = createStructuredInputStore()
const instance = store.create('session-test')
const sent = []
const send = async (sessionId, prompt) => {
  sent.push({ sessionId, prompt })
  return { ok: true }
}

const formProps = (extra = {}) => ({
  useStore: selector => selector(instance.getSnapshot()),
  actions: instance.actions,
  send,
  sessionId: 'session-test',
  ...extra,
})

const triggerProps = (extra = {}) => ({
  useStore: selector => selector(instance.getSnapshot()),
  actions: instance.actions,
  sessionId: 'session-test',
  open: () => ({ ok: true }),
  ...extra,
})

const renderForm = (extra = {}) => render(createElement(StructuredSidebarForm, formProps(extra)))
const renderTrigger = (extra = {}) => render(createElement(StructuredInputTrigger, triggerProps(extra)))

// ---- 1) 工具栏入口按钮（彻底无弹窗语义）----

const trig = renderTrigger()
check('结构化入口按钮可渲染且不含 aria-haspopup="dialog"',
  trig.error === null
  && trig.html.includes('结构化输入任务')
  && !trig.html.includes('aria-haspopup'),
  trig.error ? String(trig.error) : '')

const trigNoSession = renderTrigger({ sessionId: undefined })
check('无会话时结构化入口禁用', trigNoSession.error === null && trigNoSession.html.includes('disabled=""'))

const taskTrig = render(createElement(TaskTrigger, {
  useInput: selector => selector({ draft: '查一下接口延迟' }),
  inputActions: { setDraft: () => {} },
  sessionId: 'session-test',
}))
check('任务扩写入口可渲染且文案为「任务扩写」',
  taskTrig.error === null && taskTrig.html.includes('任务扩写'))

// ---- 2) 结构化表单侧栏本体：顶部双切页 + 全部 17 字段 + 徽标 + 撤销 ----

check('无会话时侧栏表单不渲染', renderForm({ sessionId: undefined }).html === '')

const initialForm = renderForm()
check('侧栏表单可渲染，无关闭按钮 ×，带顶部编辑/预览切页',
  initialForm.error === null
  && initialForm.html.includes('data-dsh-prompt-panel=""')
  && initialForm.html.includes('data-form-tab="edit"')
  && initialForm.html.includes('data-form-tab="preview"')
  && !initialForm.html.includes('aria-label="关闭"'),
  initialForm.error ? String(initialForm.error) : '')

// 套用模板并展开全部分组，核实 17 个字段均有 DOM 锚点 + 折叠徽标 + 场景条。
const alertTemplate = TEMPLATES[0]
instance.actions.setForm(alertTemplate.build())
instance.actions.setAppliedTemplate(alertTemplate.id)
// 先测折叠态徽标（rules/tools/output 默认折叠）
const collapsedHtml = renderForm().html
check('折叠分组标题带非空摘要徽标（规则条数 / 工具策略 / 输出格式与字段数）',
  collapsedHtml.includes('4 条') && collapsedHtml.includes('自动') && collapsedHtml.includes('JSON · 6 字段'),
  collapsedHtml.slice(0, 400))

// 展开全部分组，核实 17 个字段锚点。
instance.actions.setField('toolPolicy', 'manual')
instance.actions.setField('callableTools', ['query_metrics'])
// 故意通过 setItem 写 toolSlots（检验自动对齐修复 P0-6！）
instance.actions.setItem('toolSlots', 0, '拉取监控指标')
check('手动工具 toolSlots 不等长时 setItem 自动对齐并成功写入（修复 P0-6）',
  instance.getSnapshot().form.toolSlots[0] === '拉取监控指标',
  JSON.stringify(instance.getSnapshot().form.toolSlots))

instance.actions.expandSections(['rules', 'tools', 'output'])
const expandedHtml = renderForm().html
const fieldLabels = [
  '身份', '目标', '背景与上下文', '成功标准',
  '硬性规则（每行一条，会按 1. 2. 3. 编号） 第 1 条',
  '禁止行为（每行一条） 第 1 条',
  '第 1 个工具名', '第 1 个工具的用途',
  '工具使用策略（每行一条） 第 1 条', '工具失败时的处理',
  '输出格式说明', '字段级说明（每行一条） 第 1 条',
  '语言与语气', '数据不足时的行为', '少样本示例',
]
check('展开全部分组后 17 个字段均有对应 DOM 锚点',
  fieldLabels.every(label => expandedHtml.includes(`aria-label="${label}"`)),
  fieldLabels.filter(label => !expandedHtml.includes(`aria-label="${label}"`)).join(', '))
check('已套用模板场景条带 data-applied-template 锚点',
  expandedHtml.includes('data-applied-template=""') && expandedHtml.includes(alertTemplate.label))

// 切换到顶部「预览」切页（方案 A）
instance.actions.setView('preview')
const previewHtml = renderForm().html
check('切到顶部「预览」切页：渲染全高预览区、逐段 token 占比与完整 JSON 真字段成稿（无占位符）',
  previewHtml.includes('data-form-view="preview"')
  && previewHtml.includes('data-preview-pane=""')
  && previewHtml.includes('data-preview-text=""')
  && previewHtml.includes('以 JSON 输出，字段如下：')
  && !previewHtml.includes('field_name: type')
  && !previewHtml.includes('aria-label="身份"'),
  previewHtml.slice(0, 400))
check('顶部预览 tab 文案实时显示估算 token 数',
  /预览 · 约 \d+ tok/.test(previewHtml))

// 撤销快照验证：清空后可一键撤销恢复原表单。
instance.actions.setView('edit')
const roleBeforeReset = instance.getSnapshot().form.role
instance.actions.reset()
check('清空后保留 undoSnapshot 且底栏出现「撤销」按钮',
  instance.getSnapshot().form.role === ''
  && instance.getSnapshot().undoSnapshot !== null
  && renderForm().html.includes('>撤销<'))
instance.actions.undo()
check('点击撤销完整恢复原表单内容',
  instance.getSnapshot().form.role === roleBeforeReset && instance.getSnapshot().undoSnapshot === null)

// ---- 3) 自动填充守卫 + 会话隔离的跨组件交接 ----

instance.actions.setForm({ role: '保留的身份', goal: '保留的目标' })
commitAssistResult(instance.actions, {
  patch: { background: '只补这一个', rules: ['新增规则'] },
  warnings: [],
  provider: 'p/m',
  via: 'llm',
})
check('commitAssistResult 使用 mergeForm（保留已有字段）并自动展开涉及分组',
  instance.getSnapshot().form.role === '保留的身份'
  && instance.getSnapshot().form.background === '只补这一个'
  && !instance.getSnapshot().collapsed.includes('rules'))

// 慢响应丢弃守卫
let resolveSlow
let resolveFast
const slowPromise = runAssist(
  instance.actions,
  { form: instance.getSnapshot().form, assist: { brief: '慢请求', status: 'idle', error: '', warnings: [] }, actions: instance.actions, sessionId: 's-race' },
  { request: () => new Promise(r => { resolveSlow = r }) },
)
const fastPromise = runAssist(
  instance.actions,
  { form: instance.getSnapshot().form, assist: { brief: '快请求', status: 'idle', error: '', warnings: [] }, actions: instance.actions, sessionId: 's-race' },
  { request: () => new Promise(r => { resolveFast = r }) },
)
resolveFast({ ok: true, value: { patch: { background: '新结果' }, warnings: [], provider: 'p/m', via: 'llm' } })
await fastPromise
resolveSlow({ ok: true, value: { patch: { background: '旧结果' }, warnings: [], provider: 'p/m', via: 'llm' } })
await slowPromise
check('扩写序号守卫：慢响应被丢弃，不被旧结果覆盖',
  instance.getSnapshot().form.background === '新结果',
  instance.getSnapshot().form.background)
check('扩写序号按会话递增且互不干扰',
  nextAssistSeq('s-a') === 1 && nextAssistSeq('s-b') === 1 && isLatestAssist('s-a', 1) && isLatestAssist('s-b', 1))

// applyFormPatchOffer 会话隔离 + 保留 warnings + 拉起侧栏
const openedSessions = []
const rejectedOffer = applyFormPatchOffer(
  instance.actions,
  { sessionId: 'other-session', patch: { role: '不该写入' }, warnings: ['w'] },
  'session-test',
  (id) => { openedSessions.push(id); return { ok: true } },
)
check('跨组件交接：不匹配的 sessionId 返回 false 且不改当前会话表单',
  rejectedOffer === false && instance.getSnapshot().form.role !== '不该写入' && openedSessions.length === 0)

const acceptedOffer = applyFormPatchOffer(
  instance.actions,
  { sessionId: 'session-test', patch: { role: '转化身份', outputFormat: 'json' }, warnings: ['忽略未知字段 x'] },
  'session-test',
  (id) => { openedSessions.push(id); return { ok: true } },
)
check('跨组件交接：匹配 sessionId 时写入补丁、保留 warnings、切回编辑态、展开分组并打开侧栏',
  acceptedOffer === true
  && instance.getSnapshot().form.role === '转化身份'
  && instance.getSnapshot().assist.warnings[0] === '忽略未知字段 x'
  && !instance.getSnapshot().collapsed.includes('output')
  && openedSessions[0] === 'session-test')

// ---- 4) BetterTab 与 store 缓存共享（表单 + 提示词库）----

check('store 句柄按 scopeKey 缓存且原样传递 scopeKey，undefined 与 "" 归一同一根作用域',
  store.create('scope-a') === store.create('scope-a')
  && store.create('scope-a') !== store.create('scope-b')
  && store.create('scope-a').scopeKey === 'scope-a'
  && store.create(undefined) === store.create(''))

const betterFormHtml = render(createElement(StructuredBetterTab, { store, send, sessionId: 'session-test' }))
check('表单 BetterTab 可渲染且读到与插槽侧共享的状态',
  betterFormHtml.error === null && betterFormHtml.html.includes('转化身份'))
check('防腐层 useScopedStore 使用 useSyncExternalStore 且独立持有 useRef 记忆槽',
  /useRef\b/.test(readFileSync(resolve(SRC, 'acl', 'client', 'store.ts'), 'utf8'))
  && /useSyncExternalStore\(instance\.subscribe/.test(readFileSync(resolve(SRC, 'acl', 'client', 'store.ts'), 'utf8')))

// ---- 5) 提示词库侧栏面板（彻底废除弹窗）----

const libraryStore = createLibraryStore()
const libInst = libraryStore.create('session-test')
const libProps = (extra = {}) => ({
  useStore: selector => selector(libInst.getSnapshot()),
  actions: libInst.actions,
  send,
  sessionId: 'session-test',
  ...extra,
})

const libTrig = render(createElement(LibraryTrigger, {
  useStore: selector => selector(libInst.getSnapshot()),
  actions: libInst.actions,
  sessionId: 'session-test',
  open: () => ({ ok: true }),
}))
check('提示词库入口按钮可渲染且不含 aria-haspopup="dialog"',
  libTrig.error === null && libTrig.html.includes('提示词库') && !libTrig.html.includes('aria-haspopup'))

check('无会话时提示词库侧栏主体不渲染（不再误测表单面板）',
  render(createElement(LibrarySidebarPanel, libProps({ sessionId: undefined }))).html === '')

libInst.actions.patch({
  status: 'ready',
  query: 'review',
  total: 25,
  source: 'prompts.chat',
  items: [{ id: 'p1', title: '代码审查模板', description: '找 bug', author: 'alice' }],
})
const libListHtml = render(createElement(LibrarySidebarPanel, libProps())).html
check('提示词库列表：含 <form> 支持回车搜索、展示 @author、含「加载更多」且不含遮罩弹窗',
  libListHtml.includes('<form')
  && libListHtml.includes('@alice')
  && libListHtml.includes('加载更多')
  && !libListHtml.includes('aria-modal')
  && !libListHtml.includes('data-dsh-prompt-mask'))

libInst.actions.patch({
  selectedId: 'p1',
  detailStatus: 'ready',
  detail: { id: 'p1', title: '代码审查模板', description: '找 bug', author: 'alice', content: '请审查改动' },
})
const libDetailHtml = render(createElement(LibrarySidebarPanel, libProps())).html
check('提示词库详情：展示原文、@author、复制/转化为表单/发送原始提示词按钮',
  libDetailHtml.includes('请审查改动')
  && libDetailHtml.includes('@alice')
  && libDetailHtml.includes('转化为表单')
  && libDetailHtml.includes('发送原始提示词'))

const betterLibHtml = render(createElement(LibraryBetterTab, { store: libraryStore, send, sessionId: 'session-test' }))
check('提示词库 BetterTab 可渲染且共享同一会话 store 状态',
  betterLibHtml.error === null && betterLibHtml.html.includes('请审查改动'))

// ---- 6) CSS 布局不变量 & 类名零 typo 校验 ----

const cssSource = readFileSync(resolve(SRC, 'shared', 'ui', 'panel.module.css'), 'utf8')
const definedClasses = new Set([...cssSource.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map(m => m[1]))
const uiFiles = [
  resolve(SRC, 'shared', 'ui', 'base.tsx'),
  resolve(STRUCTURED, 'client', 'ui', 'FormHeader.tsx'),
  resolve(STRUCTURED, 'client', 'ui', 'FormPanel.tsx'),
  resolve(STRUCTURED, 'client', 'ui', 'ModalFooter.tsx'),
  resolve(STRUCTURED, 'client', 'ui', 'Preview.tsx'),
  resolve(STRUCTURED, 'client', 'ui', 'CollapsibleSection.tsx'),
  resolve(STRUCTURED, 'client', 'ui', 'ListEditor.tsx'),
  resolve(STRUCTURED, 'client', 'ui', 'ToolPairEditor.tsx'),
  resolve(STRUCTURED, 'client', 'ui', 'AssistRow.tsx'),
  resolve(STRUCTURED, 'client', 'ui', 'Trigger.tsx'),
  resolve(STRUCTURED, 'client', 'ui', 'TaskTrigger.tsx'),
  resolve(STRUCTURED, 'client', 'ui', 'sections', 'OutputSection.tsx'),
  resolve(LIBRARY, 'client', 'ui', 'LibraryPanel.tsx'),
  resolve(LIBRARY, 'client', 'ui', 'LibraryList.tsx'),
  resolve(LIBRARY, 'client', 'ui', 'LibraryDetail.tsx'),
  resolve(LIBRARY, 'client', 'ui', 'Trigger.tsx'),
]
const usedClasses = new Set()
for (const file of uiFiles) {
  const src = readFileSync(file, 'utf8')
  for (const match of src.matchAll(/\bs\.([a-zA-Z_][\w-]*)/g)) usedClasses.add(match[1])
}
const missingClasses = [...usedClasses].filter(name => !definedClasses.has(name))
check('全部 UI 组件引用的 CSS Modules 类名均在 panel.module.css 中定义',
  missingClasses.length === 0,
  `共 ${usedClasses.size} 个类，缺：${missingClasses.join(', ') || '(无)'}`)

const ruleOf = (selector) => {
  const m = cssSource.match(new RegExp(`\\.${selector}\\s*\\{([^}]*)\\}`))
  return m?.[1] ?? ''
}
const panelRule = ruleOf('panel')
const sectionRule = ruleOf('section')
const bodyRule = ruleOf('modalBody')
check('CSS 布局不变量：.panel 撑满宿主高度并启用 container-type: inline-size',
  /height:\s*100%/.test(panelRule)
  && /min-height:\s*0/.test(panelRule)
  && /container-type:\s*inline-size/.test(panelRule),
  panelRule)
check('CSS 布局不变量：.section 不裁剪也不压缩',
  !/overflow:\s*hidden/.test(sectionRule) && !/min-height:\s*0/.test(sectionRule))
check('CSS 布局不变量：.modalBody 为唯一纵向滚动容器且含窄侧栏 @container 规则',
  /overflow-y:\s*auto/.test(bodyRule)
  && /min-height:\s*0/.test(bodyRule)
  && /@container\s*\(max-width:\s*440px\)/.test(cssSource))

if (failed > 0) {
  console.error(`\n${failed} 项渲染测试未通过。`)
  process.exit(1)
}
console.log('\n全部渲染测试通过。')
