/**
 * 工具的参数与输出 schema（纯数据，无逻辑）。
 *
 * 这里写的是**标准 JSON Schema**，而不是 DSH `defineTool` 的作者向 spec —— 因为本插件
 * 刻意**不 import 任何宿主包**：
 *
 * 宿主包（`@deepseek-ai/dsh-tools`）只能从 profile 的 node_modules 解析，而 `link:`
 * 安装下插件经 junction 加载，ESM 会 realpath 到源码目录，向上找不到任何 node_modules
 * → 模块加载失败 → 插件 fiber 停在未激活状态（表现为工具不注册；当时的现场里连错误都不
 * 显眼，当前的 profile 启动有最终审计会把未激活的条目连名字一起抛出来）。
 * client 半边本来就用本地类型声明避开同类问题，host 半边照做。
 *
 * 与 `tool.ts` 分开，是为了让 schema 这类纯数据与「定义 / 执行 / 卡片」的代码各归一处
 * （参数 → 表单 → 提示词的映射在 `build.ts`）。
 */
import { OUTPUT_FORMAT_SKELETONS } from '../shared/format.js'
import { TEMPLATES } from '../shared/templates.js'

/**
 * 可选的输出格式：取自构建器的骨架表，避免两份清单各自漂移。
 * @see OUTPUT_FORMAT_SKELETONS
 */
export const OUTPUT_FORMATS: string[] = Object.keys(OUTPUT_FORMAT_SKELETONS)

/** 可选的内置模板 id。 */
export const TEMPLATE_IDS: string[] = TEMPLATES.map(template => template.id)

/**
 * 模型面向的工具说明。
 *
 * 这段文字直接决定"模型会不会用它"，所以措辞按**决策点**组织，而不是按功能罗列：
 *
 *  1. 先给**该用**的识别信号 —— 模型选工具靠场景匹配，描述里没有信号就不会触发；
 *  2. 再说它比"自己随手写一段"强在哪（约束不丢、产物确定、可复用）；
 *  3. 最后才给"什么时候可以省"，而且条件要严格。
 *
 * 两条历史教训：
 *  - 上一版把「Skip it for simple delegations，直接调 subagent 更便宜」放在显要位置、前后共三次
 *    提成本，结果模型在"要不要派遣子代理"这个判断点上一律跳过它 —— 劝阻写得太靠前，等于替模型
 *    做了"不用"的决定。
 *  - 另一处是把唯一用途写成"把结果传给 subagent 工具"，而 `delegate` 在当前 DSH 版本不可用
 *    （`subagents.start` 未暴露给插件）。承诺一条断掉的路，会让模型判定这个工具没用。
 */
export const TOOL_DESCRIPTION = [
  'Build a precise, structured prompt from named fields and return it verbatim.',
  '',
  'USE IT whenever the work is handed to another agent or saved for reuse and the target',
  'needs more than one loose sentence: who it is (`role`), what counts as done (`goal` plus',
  '`success_criteria`), what it must and must not do (`rules` / `forbidden`), which tools it',
  'may touch (`tool_policy` / `callable_tools`), and how the answer must be shaped',
  '(`output_format` / `output_spec`). "Write me a prompt", "攒一个提示词", "把这件事交代给',
  '子代理" are all direct requests for this tool. The returned text is yours to use: hand it',
  'to a subagent, save it, or act on it yourself.',
  '',
  'WHY IT BEATS WRITING PROSE INLINE: every field becomes its own fixed section, so constraints',
  'stop competing inside one paragraph and none of them silently drops. The output is',
  'deterministic — identical fields always produce identical text — which is what makes a',
  'prompt reviewable, diffable and reusable later.',
  '',
  'START FROM A TEMPLATE when the task matches a known shape:',
  '`{ template: \'code-review\', goal: \'<the concrete task>\' }` — the template supplies every',
  'field it carries (including `role` and `goal`) and anything you pass overrides it. Still',
  'state the concrete task, since a template\'s goal is generic by design.',
  '',
  'SKIP IT only when the whole hand-off is genuinely one sentence with no constraint worth',
  'enforcing; otherwise the structured result is cheaper than the paraphrase you would have to',
  'write anyway.',
].join('\n')

/**
 * 参数表（标准 JSON Schema）。
 *
 * 分节顺序与客户端表单一致（身份/目标 → 规则 → 工具 → 输出/兜底），便于两边对照。
 * `additionalProperties: false` 让越界字段在 schema 边界被拒绝，而不是被静默忽略。
 */
export const TOOL_PARAMETERS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    role: {
      type: 'string',
      description: 'The identity the target agent should adopt (e.g. "a strict senior engineer"). Required, like the form — unless `template` carries it, in which case you may omit it.',
    },
    goal: {
      type: 'string',
      description: 'The task the target agent must accomplish. One or two imperative sentences. Required unless `template` carries it — but state the concrete task whenever you can: a template only carries a generic one.',
    },
    template: {
      type: 'string',
      enum: TEMPLATE_IDS,
      description: 'Start from a built-in template: its fields — including `role` and `goal` — become defaults for anything you omit, so you only fill what is task-specific. Pick by task shape — '
        + TEMPLATES.map(item => `${item.id}: ${item.whenToUse}`).join('; ') + '.',
    },
    background: {
      type: 'string',
      description: 'Context the target agent needs but cannot infer (paths, stack, prior decisions).',
    },
    success_criteria: {
      type: 'string',
      description: 'How the result will be judged — the evidence that makes the task done.',
    },
    rules: {
      type: 'array',
      items: { type: 'string' },
      description: 'Hard constraints, emitted as a numbered list. Order is preserved.',
    },
    forbidden: {
      type: 'array',
      items: { type: 'string' },
      description: 'Explicitly disallowed actions, emitted as a sub-block under the hard rules.',
    },
    tool_policy: {
      type: 'string',
      enum: ['auto', 'manual'],
      description: 'auto: let the target agent choose tools. manual: it may use only `callable_tools`.',
    },
    callable_tools: {
      type: 'array',
      items: { type: 'string' },
      description: 'With tool_policy=manual, the allowed tools. Each entry is `tool_name` or `tool_name: purpose`.',
    },
    tool_guidance: {
      type: 'array',
      items: { type: 'string' },
      description: 'Per-line rules about when and how to use tools.',
    },
    tool_failure: {
      type: 'string',
      description: 'What to do when a tool call fails (retry, fall back, report).',
    },
    output_format: {
      type: 'string',
      enum: OUTPUT_FORMATS,
      description: 'Output shape; also seeds `output_spec` with a skeleton when you omit it.',
    },
    output_spec: {
      type: 'string',
      description: 'Exact output contract — sections, keys, ordering. Overrides the format skeleton.',
    },
    language_tone: {
      type: 'string',
      description: 'Language and tone for the final answer.',
    },
    fields: {
      type: 'array',
      items: { type: 'string' },
      description: 'Per-field requirements for structured output (one line each).',
    },
    fallback: {
      type: 'string',
      description: 'What to do when the task cannot be completed as specified (e.g. insufficient data).',
    },
    examples: {
      type: 'string',
      description: 'A short input/output example when the expected shape is easier to show than to describe.',
    },
    delegate: {
      type: 'object',
      additionalProperties: false,
      properties: {
        label: {
          type: 'string',
          description: 'Short label for the delegation, shown in the child list.',
        },
        provider: {
          type: 'string',
          description: 'Subagent provider name. Normally omit it: the deployment default is used (a one-shot run unless the profile configured otherwise). Pass it only to deliberately delegate through another registered provider — e.g. one that inherits this conversation instead of working independently.',
        },
      },
      description: 'Optional — run the built prompt as a foreground subagent instead of returning it. '
        + 'Requires the host subagents service (`startActivation()` + `getProvider()`, with legacy `start()` fallback); if unavailable in the current DSH build, this argument fails with a readable error.',
    },
  },
}

/** canonical 输出值的 schema。 */
export const TOOL_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    prompt: { type: 'string', description: 'The built prompt, ready to use as-is.' },
    template: { type: 'string', description: 'Template id used as the base; empty when none.' },
    missing: {
      type: 'array',
      items: { type: 'string' },
      description: 'Required fields still empty after completion (normally empty).',
    },
    delegated: {
      type: 'string',
      description: 'The subagent\'s output when `delegate` was set; empty otherwise.',
    },
    delegation: {
      type: 'string',
      description: 'Non-empty when the prompt was actually delegated, e.g. "spawn/child-1 (completed)". Distinguishes a silent subagent (completed but produced no text) from no delegation at all.',
    },
  },
  required: ['prompt', 'template', 'missing', 'delegated', 'delegation'],
}
