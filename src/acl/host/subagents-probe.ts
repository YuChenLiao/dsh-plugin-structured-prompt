/**
 * 子代理能力探测与 provider 选择。
 *
 * DSH 某个版本把子代理服务从 `list() + start()` 改成了 `startActivation(spec)`，并且
 * **不再枚举全部 provider 名**（随包 upgrade-guide 原话："Use `getProvider(name)` to check
 * known provider names. The service no longer enumerates all registered names."）。
 *
 * 本文件只做"能不能用 / 用哪个"的判断，不启动任何东西 —— 调用前就把不可用的路径挡成可读错误，
 * 避免用户看到 `subagents.list is not a function` 这类天书。
 */
import { firstService } from './runtime.js'
import type { LookupContext } from './types.js'
import type {
  SubagentCaller,
  SubagentsProbe,
  SubagentsServiceLike,
} from './subagents-types.js'

/** 默认 provider（一次性独立子代理）。 */
const PREFERRED_PROVIDER = 'spawn'

/**
 * 枚举对象自身及原型链上所有可见方法名（排除 `constructor` 与 `Object.prototype`）。
 * @param target - 候选服务对象。
 * @returns 去重排序后的方法名列表。
 */
export function listServiceMethods(target: unknown): string[] {
  if (typeof target !== 'object' || target === null) return []
  const names = new Set<string>()
  let cursor: object | null = target
  while (cursor !== null && cursor !== Object.prototype) {
    for (const key of Object.getOwnPropertyNames(cursor)) {
      if (key === 'constructor') continue
      try {
        if (typeof (target as Record<string, unknown>)[key] === 'function') names.add(key)
      } catch {
        // 某些 getter 可能抛错，跳过
      }
    }
    cursor = Object.getPrototypeOf(cursor) as object | null
  }
  return [...names].sort()
}

/** 现行与旧契约里"能启动子代理"的方法名。 */
function startMethodOf(record: Record<string, unknown>): 'startActivation' | 'start' | undefined {
  if (typeof record['startActivation'] === 'function') return 'startActivation'
  if (typeof record['start'] === 'function') return 'start'
  return undefined
}

/**
 * 探测 `subagents` 服务是否具备启动能力。
 * @param candidate - 直接拿到的服务对象。
 * @returns 探测结果。
 */
export function probeSubagentsService(candidate: unknown): SubagentsProbe {
  if (typeof candidate !== 'object' || candidate === null) {
    return { ok: false, kind: 'missing', missing: ['startActivation'], available: [] }
  }
  const record = candidate as Record<string, unknown>
  if (startMethodOf(record) === undefined) {
    return {
      ok: false,
      kind: 'incomplete',
      missing: ['startActivation'],
      available: listServiceMethods(candidate),
    }
  }
  return { ok: true, service: candidate as SubagentsServiceLike }
}

/**
 * 从上下文列表探测可用的 `subagents` 服务。
 * @param contexts - 上下文列表（作用域在前、外层在后）。
 * @returns 探测结果。
 */
export function probeSubagents(contexts: readonly (LookupContext | undefined)[]): SubagentsProbe {
  return probeSubagentsService(firstService(contexts, 'subagents'))
}

/**
 * 断言 `subagents` 服务可启动子代理，否则抛出可读错误。
 * @param subagents - 候选服务对象。
 * @param caller - 调用方（决定建议措辞）。
 * @returns 通过校验的服务句柄。
 * @throws {Error} 缺失服务或缺少启动方法时抛出可读诊断。
 */
export function assertSubagentsCapable(
  subagents: unknown,
  caller: SubagentCaller = 'tool',
): SubagentsServiceLike {
  const probe = probeSubagentsService(subagents)
  if (probe.ok) return probe.service
  const advice = caller === 'assist'
    ? 'use a single llm call instead (configure assistProvider + assistModel or ensure the session model is available)'
    : 'call without `delegate` to get the built prompt directly'
  if (probe.kind === 'missing') {
    throw new Error(
      `cannot delegate: the "subagents" service is not available in this composition; ${advice}`,
    )
  }
  const availableText = probe.available.join(', ') || '(none)'
  throw new Error(
    `cannot delegate: the subagent service in this DSH build does not expose startActivation() `
    + `(available methods: ${availableText}); ${advice}`,
  )
}

/**
 * 读出旧版 `list()` 给出的 provider 名（没有或抛错时为空数组）。
 * @param service - 子代理服务。
 * @returns 去空白后的名字列表。
 */
export function listProviderNames(service: SubagentsServiceLike): string[] {
  if (typeof service.list !== 'function') return []
  try {
    return service.list().map(name => name.trim()).filter(name => name !== '')
  } catch {
    return []
  }
}

/**
 * 校验一个 provider 名是否已注册。
 *
 * 旧版 `list()` 是完整枚举，优先用；现行契约只有 `getProvider(name)`，按名单点查。
 * @param service - 子代理服务。
 * @param name - provider 名。
 * @returns 是否已注册。
 */
export function isProviderKnown(service: SubagentsServiceLike, name: string): boolean {
  const names = listProviderNames(service)
  if (names.length > 0) return names.includes(name)
  if (typeof service.getProvider === 'function') {
    try {
      const found = service.getProvider(name)
      return found !== undefined && found !== null
    } catch {
      return false
    }
  }
  // 两者都没有：无法判断，交给 startActivation 自己报错。
  return true
}

/**
 * 选出要用的 provider（先做能力守卫，再按名字校验）。
 * @param subagents - 子代理服务。
 * @param requested - 调用方指定的 provider 名（空串按未指定处理）。
 * @param caller - 调用方身份。
 * @returns 生效的 provider 名。
 */
export function resolveProviderName(
  subagents: SubagentsServiceLike,
  requested: string | undefined,
  caller: SubagentCaller = 'tool',
): string {
  const verified = assertSubagentsCapable(subagents, caller)
  const wanted = (requested ?? '').trim()
  if (wanted !== '') {
    if (!isProviderKnown(verified, wanted)) {
      const names = listProviderNames(verified)
      const suffix = names.length > 0 ? `; registered: ${names.join(', ')}` : ''
      throw new Error(`unknown subagent provider "${wanted}"${suffix}`)
    }
    return wanted
  }
  // 未指定：优先 spawn；旧版能用 list() 枚举时退回第一个已注册的。
  const names = listProviderNames(verified)
  if (names.length > 0) {
    return names.includes(PREFERRED_PROVIDER) ? PREFERRED_PROVIDER : (names[0] as string)
  }
  if (!isProviderKnown(verified, PREFERRED_PROVIDER)) {
    throw new Error(
      `no subagent provider is registered in this composition (tried "${PREFERRED_PROVIDER}"); cannot delegate`,
    )
  }
  return PREFERRED_PROVIDER
}
