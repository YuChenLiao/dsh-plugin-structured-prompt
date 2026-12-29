/**
 * DSH 客户端宿主防腐层：通用侧栏 tab 接入器（**dsh-better-sidebar → DSH 原生右侧栏**）。
 *
 * 彻底废除弹窗降级：两个组件（结构化提示词表单、提示词库）均通过本模块挂载到侧栏 tab：
 *  1. 优先接 `dsh-better-sidebar`（`ctx.betterSidebar`）；
 *  2. 未安装或被禁用/不可用时自动降级到 DSH 原生右侧栏（`sidebarRightTabs` + `sidebarRight`）；
 *  3. 两者均不可用或打开失败时，永不抛错，返回 `{ ok: false, reason }`，由入口按钮明确提示原因。
 *
 * 关键鲁棒性保证：
 *  - 顺序无关：apply 期探测 → `ctx.inject` 等待迟到服务 → `open()` 运行期再次探测与实例热替换感知；
 *  - 按服务实例身份判等（`better === service`、`sameNativeServices(native, found)`），支持插件重载；
 *  - better-sidebar 晚到升级时先关闭同类原生 tab 再撤原生类型，不留「内容不可用」空壳；
 *  - 若 better-sidebar 打开被禁用或失败，自动尝试降级原生右侧栏（当原生服务可用时）而不是直接放弃。
 */
import { describeServices } from './probe.js'
import { openBetter, probeBetter, registerBetter } from './sidebar-better.js'
import type { BetterSidebarService } from './sidebar-better.js'
import {
  closeNativeTabsOfKind,
  openNative,
  probeNative,
  registerNativeType,
  sameNativeServices,
} from './sidebar-native.js'
import type { NativeSidebarServices } from './sidebar-native.js'
import type {
  ClientHostContext,
  SidebarBackend,
  SidebarOpenResult,
  SidebarSurface,
  SidebarTabSpec,
} from './types.js'

type FailureStage = 'probe' | 'register' | 'open'

function formatNote(
  ctx: ClientHostContext,
  stage: FailureStage | undefined,
  detail: string,
  title: string,
): string | undefined {
  if (stage === undefined) return undefined
  if (stage === 'register') return `「${title}」侧栏 tab 注册失败（${detail || '未知原因'}）。`
  if (stage === 'open') return `无法打开「${title}」侧栏 tab（${detail || '未知原因'}）。`
  const seen = describeServices(ctx, [
    ['betterSidebar', 'registerTab', 'openTab'],
    ['sidebarRightTabs', 'register'],
    ['sidebarRight', 'openTab'],
  ])
  return `当前宿主未提供右侧栏 tab 能力（${seen}），无法打开「${title}」。`
}

/**
 * 为指定 tab 规格接入双级侧栏链路（`dsh-better-sidebar → DSH 原生右侧栏`）。
 * @param ctx - 客户端宿主上下文。
 * @param spec - tab 规格。
 * @returns 侧栏通行面。
 */
export function mountSidebarTab(ctx: ClientHostContext, spec: SidebarTabSpec): SidebarSurface {
  let backend: SidebarBackend = 'none'
  let failure: FailureStage | undefined = 'probe'
  let detail = ''
  let better: BetterSidebarService | undefined
  let betterRelease: (() => void) | undefined
  let native: NativeSidebarServices | undefined
  let nativeDispose: (() => void) | undefined

  const disposeNative = (): void => {
    if (nativeDispose === undefined) return
    try {
      closeNativeTabsOfKind(native, spec.nativeKind)
    } catch (error) {
      console.warn(`[structured-prompt] 关闭原生 tab 失败（${spec.nativeKind}）：`, error)
    }
    try {
      nativeDispose()
    } catch (error) {
      console.warn(`[structured-prompt] 反注册原生 tab 类型失败（${spec.nativeKind}）：`, error)
    }
    nativeDispose = undefined
    native = undefined
  }

  const disposeBetter = (): void => {
    if (betterRelease === undefined) return
    try {
      betterRelease()
    } catch (error) {
      console.warn(`[structured-prompt] 释放 better-sidebar tab 类型失败（${spec.betterId}）：`, error)
    }
    betterRelease = undefined
    better = undefined
  }

  const wireBetter = (service: BetterSidebarService): boolean => {
    if (backend === 'better-sidebar' && better === service) return true
    if (backend === 'better-sidebar') {
      disposeBetter()
      backend = 'none'
    }
    try {
      const release = registerBetter(service, spec)
      betterRelease = release
      try {
        ctx.effect?.(() => release, `structured-prompt: better-sidebar tab（${spec.betterId}）`)
      } catch {
        console.warn(`[structured-prompt] better-sidebar tab 未挂上 fiber 释放（${spec.betterId}）`)
      }
    } catch (error) {
      failure = 'register'
      detail = error instanceof Error ? error.message : String(error)
      console.error(`[structured-prompt] better-sidebar 注册失败，尝试原生侧栏：`, error)
      return false
    }
    better = service
    backend = 'better-sidebar'
    failure = undefined
    disposeNative()
    return true
  }

  const wireNative = (found: NativeSidebarServices, force = false): boolean => {
    if (!force && backend === 'better-sidebar') return true
    if (backend === 'native' && sameNativeServices(native, found)) return true
    if (backend === 'native') {
      disposeNative()
      backend = 'none'
    }
    try {
      nativeDispose = registerNativeType(ctx, found.tabs, spec)
    } catch (error) {
      failure = 'register'
      detail = error instanceof Error ? error.message : String(error)
      console.error('[structured-prompt] 原生右侧栏 tab 注册失败：', error)
      return false
    }
    native = found
    backend = 'native'
    failure = undefined
    return true
  }

  /** 按优先级解析并感知服务热替换。 */
  const resolve = (): SidebarBackend => {
    const liveBetter = probeBetter(ctx)
    if (liveBetter !== undefined && wireBetter(liveBetter)) return backend
    if (liveBetter === undefined && backend === 'better-sidebar') {
      disposeBetter()
      backend = 'none'
    }
    const liveNative = probeNative(ctx)
    if (liveNative !== undefined && wireNative(liveNative)) return backend
    if (liveNative === undefined && backend === 'native') {
      disposeNative()
      backend = 'none'
    }
    return backend
  }

  // 1) apply 期立即探测
  const initial = resolve()
  // 2) 迟到与热替换监听：better-sidebar 与原生右侧栏均监听，确保后到升级与重载都能感知
  try {
    ctx.inject?.(['betterSidebar'], (scope) => {
      const service = probeBetter(scope) ?? probeBetter(ctx)
      if (service !== undefined) wireBetter(service)
    })
  } catch (error) {
    console.warn('[structured-prompt] 无法等待 better-sidebar，将在打开时探测：', error)
  }
  if (initial === 'none') {
    try {
      ctx.inject?.(['sidebarRightTabs', 'sidebarRight'], (scope) => {
        const found = probeNative(scope) ?? probeNative(ctx)
        if (found !== undefined) wireNative(found)
      })
    } catch (error) {
      console.warn('[structured-prompt] 无法等待原生右侧栏，将在打开时探测：', error)
    }
  }

  const note = (): string | undefined => formatNote(ctx, failure, detail, spec.title)

  return {
    backend: () => backend,
    note,
    open(sessionId?: string): SidebarOpenResult {
      let which: SidebarBackend
      try {
        which = resolve()
      } catch (error) {
        failure = 'probe'
        detail = error instanceof Error ? error.message : String(error)
        return { ok: false, reason: note() }
      }

      if (which === 'better-sidebar' && better !== undefined) {
        try {
          openBetter(better, spec, sessionId)
          failure = undefined
          return { ok: true }
        } catch (betterError) {
          // better-sidebar 打开被拒绝（如用户禁用该 tab）时，自动尝试降级原生右侧栏！
          const fallback = probeNative(ctx)
          if (fallback !== undefined && wireNative(fallback, true)) {
            try {
              openNative(fallback, spec, sessionId)
              failure = undefined
              return { ok: true }
            } catch (nativeError) {
              failure = 'open'
              detail = nativeError instanceof Error ? nativeError.message : String(nativeError)
              return { ok: false, reason: note() }
            }
          }
          failure = 'open'
          detail = betterError instanceof Error ? betterError.message : String(betterError)
          return { ok: false, reason: note() }
        }
      }

      if (which === 'native' && native !== undefined) {
        try {
          openNative(native, spec, sessionId)
          failure = undefined
          return { ok: true }
        } catch (error) {
          failure = 'open'
          detail = error instanceof Error ? error.message : String(error)
          return { ok: false, reason: note() }
        }
      }

      failure = 'probe'
      return { ok: false, reason: note() }
    },
  }
}
