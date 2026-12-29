/**
 * 插件客户端注册契约测试（不需要 DSH 运行时）。
 *
 * v0.6.0 契约：
 *  - 彻底废除弹窗（零 `conversation.input.dock` 注册）；
 *  - 共 5 条槽位：工具栏 3 个入口（order 20 / 21 / 22 互不冲突）+ 2 个原生右侧栏 tab 主体；
 *  - 表单与提示词库共用防腐层双级侧栏链路：`dsh-better-sidebar → DSH 原生右侧栏`；
 *  - 覆盖服务早到、晚到、热替换、非激活原生 tab 清理、better 被禁用自动降级原生、双双不可用返可读错误。
 */
import { pathToFileURL } from 'node:url'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src')

let failed = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'}  ${label}${detail === '' ? '' : `\n      ${detail}`}`)
  if (!ok) failed += 1
}

function installDocumentStub() {
  const head = { children: [], appendChild(node) { this.children.push(node) } }
  globalThis.document = {
    head,
    querySelector: () => null,
    createElement: () => ({ dataset: {}, style: {}, textContent: '' }),
  }
}
installDocumentStub()

const mod = await import(pathToFileURL(resolve(SRC, 'client', 'index.ts')).href)
const structuredClient = await import(pathToFileURL(resolve(SRC, 'components', 'structured', 'client.ts')).href)
const libraryClient = await import(pathToFileURL(resolve(SRC, 'components', 'library', 'client.ts')).href)

function makeSidebarCtx(options = {}) {
  const registrations = []
  const injected = []
  const slotDisposers = []
  const registerDisposers = []
  const effects = []
  const sent = []
  const nativeTypes = []
  const nativeOpened = []
  const nativeClosed = []
  const nativeDisposed = []
  const betterTypes = []
  const betterOpened = []
  const betterDisposed = []
  const pendingInjects = []

  const conversation = { send: async (text) => { sent.push(text) } }
  const scopedViaGet = { get: name => (name === 'conversation' ? conversation : undefined) }
  const scopedViaProp = { conversation }

  let hasNative = options.native === true
  let hasBetter = options.better === true
  let betterVersion = 0
  let nativeVersion = 0

  const makeBetterService = (ver) => ({
    _ver: ver,
    registerTab: (descriptor) => {
      if (options.failBetterRegister === true) throw new Error('duplicate id')
      betterTypes.push({ ver, descriptor })
      return () => { betterDisposed.push({ ver, id: descriptor.id }) }
    },
    openTab: (seed, scope) => {
      if (options.failBetterOpen === true) throw new Error('better open boom')
      betterOpened.push({ ver, seed, scope })
    },
    ...(options.minimalBetter === true ? {} : {
      isTabEnabled: () => options.betterDisabled !== true,
      getTab: (id) => (options.betterUnregistered === true
        ? undefined
        : betterTypes.find(entry => entry.ver === ver && entry.descriptor.id === id)?.descriptor),
      getSnapshot: () => ({ sessionId: options.betterNoSession === true ? undefined : 'session-abc' }),
    }),
  })

  const makeNativePair = (ver) => ({
    tabs: {
      _ver: ver,
      register: (def) => {
        if (options.failNativeRegister === true) throw new Error('native duplicate id')
        nativeTypes.push({ ver, def })
        return () => { nativeDisposed.push({ ver, id: def.id }) }
      },
    },
    right: {
      _ver: ver,
      openTab: (kind) => {
        if (options.failNativeOpen === true) throw new Error('no session surface')
        nativeOpened.push({ ver, kind })
      },
      active: () => options.activeNativeTab,
      list: () => options.listedNativeTabs ?? (options.activeNativeTab ? [options.activeNativeTab] : []),
      close: (id) => { nativeClosed.push(id) },
    },
  })

  let betterService = makeBetterService(betterVersion)
  let nativePair = makeNativePair(nativeVersion)

  const ctx = {
    get: (name) => {
      if (name === 'sessions') {
        return {
          scope: (id) => {
            if (id === 'session-abc') return scopedViaGet
            if (id === 'session-prop') return scopedViaProp
            return undefined
          },
        }
      }
      if (name === 'betterSidebar') return hasBetter ? betterService : undefined
      if (name === 'sidebarRightTabs') return hasNative ? nativePair.tabs : undefined
      if (name === 'sidebarRight') return hasNative && options.omitRight !== true ? nativePair.right : undefined
      return undefined
    },
    effect: (factory, label) => {
      effects.push(label)
      const disposer = factory()
      return typeof disposer === 'function' ? disposer : () => {}
    },
    ...(options.noInject === true ? {} : {
      inject: (deps, callback) => {
        pendingInjects.push({ deps: [...deps], callback })
      },
    }),
    slots: {
      inject: (name, callback) => {
        injected.push(name)
        slotDisposers.push(callback())
      },
      register: (slotOptions, component) => {
        registrations.push({ options: slotOptions, component })
        const disposer = () => {}
        registerDisposers.push(disposer)
        return disposer
      },
    },
  }

  const flushInject = (serviceName) => {
    for (const item of [...pendingInjects]) {
      if (item.deps.includes(serviceName)) item.callback(ctx)
    }
  }

  return {
    ctx, options, registrations, injected, slotDisposers, registerDisposers, effects, sent,
    nativeTypes, nativeOpened, nativeClosed, nativeDisposed,
    betterTypes, betterOpened, betterDisposed, pendingInjects,
    provideNative() {
      hasNative = true
      flushInject('sidebarRightTabs')
    },
    provideBetter() {
      hasBetter = true
      flushInject('betterSidebar')
    },
    replaceBetter() {
      hasBetter = true
      betterVersion += 1
      betterService = makeBetterService(betterVersion)
      flushInject('betterSidebar')
    },
    replaceNative() {
      hasNative = true
      nativeVersion += 1
      nativePair = makeNativePair(nativeVersion)
      flushInject('sidebarRightTabs')
    },
  }
}

// ---- 1) 基础注册结构：5 条槽位、零弹窗、order 不冲突、store 隔离 ----

const bench = makeSidebarCtx()
let applyError = null
try { mod.apply(bench.ctx) } catch (error) { applyError = error }
check('apply() 不抛错', applyError === null, String(applyError ?? ''))
check('彻底废除弹窗：零 conversation.input.dock 注册',
  bench.registrations.every(entry => entry.options.name !== 'conversation.input.dock'))
check('apply() 共注册 5 条槽位（3 个工具栏入口 + 2 个侧栏 tab 主体）',
  bench.registrations.length === 5, `实际 ${bench.registrations.length}`)
check('slots.inject 回调均透传 slots.register 返回的 disposer（对齐 0.4.x SlotInjectionEffect）',
  bench.slotDisposers.length === 5
  && bench.registerDisposers.length === 5
  && bench.slotDisposers.every((fn, idx) => typeof fn === 'function' && fn === bench.registerDisposers[idx]))
check('apply() 不再自己注入样式（由构建产物承担）',
  bench.effects.every(label => !String(label).includes('style')), bench.effects.join(' | '))

const leftEntries = bench.registrations.filter(entry => entry.options.name === 'conversation.input.left')
const tabEntries = bench.registrations.filter(entry => entry.options.name === 'sidebar.right.pane.tab')
check('工具栏有 3 个入口，且 order 严格递增互不冲突（20 / 21 / 22）',
  leftEntries.length === 3
  && leftEntries.map(e => `${e.options.id}:${e.options.order}`).join(',')
    === 'structured-prompt:20,structured-prompt-task:21,prompt-library:22',
  leftEntries.map(e => `${e.options.id}:${e.options.order}`).join(','))
check('原生右侧栏注册 2 个键控 tab 主体（表单 + 提示词库）',
  tabEntries.length === 2
  && tabEntries.some(e => e.options.key === structuredClient.STRUCTURED_NATIVE_TAB_ID)
  && tabEntries.some(e => e.options.key === libraryClient.LIBRARY_NATIVE_TAB_ID))

const structuredLeft = leftEntries.find(e => e.options.id === 'structured-prompt')
const taskLeft = leftEntries.find(e => e.options.id === 'structured-prompt-task')
const libraryLeft = leftEntries.find(e => e.options.id === 'prompt-library')
const structuredTab = tabEntries.find(e => e.options.key === structuredClient.STRUCTURED_NATIVE_TAB_ID)
const libraryTab = tabEntries.find(e => e.options.key === libraryClient.LIBRARY_NATIVE_TAB_ID)

check('任务扩写入口不声明 store', taskLeft?.options.store === undefined)
check('结构化入口与侧栏主体共用同一个 store 句柄',
  structuredLeft?.options.store !== undefined
  && structuredLeft.options.store === structuredTab?.options.store)
check('提示词库入口与侧栏主体共用同一个 store 句柄，且与结构化隔离',
  libraryLeft?.options.store !== undefined
  && libraryLeft.options.store === libraryTab?.options.store
  && libraryLeft.options.store !== structuredLeft?.options.store)

const structuredActions = Object.keys(structuredLeft.options.store.create('p').actions)
const libraryActions = Object.keys(libraryLeft.options.store.create('p').actions)
check('结构化 store 动作不含弹窗 open/close，含 setView / undo / expandSections',
  !structuredActions.includes('open') && !structuredActions.includes('close')
  && ['setView', 'undo', 'expandSections', 'setForm', 'mergeForm'].every(k => structuredActions.includes(k)),
  JSON.stringify(structuredActions))
check('提示词库 store 动作不含弹窗 open/close，含 patch / backToList',
  !libraryActions.includes('open') && !libraryActions.includes('close')
  && ['patch', 'backToList'].every(k => libraryActions.includes(k)),
  JSON.stringify(libraryActions))

// ---- 2) 发送链路：返回 SendResult 且兼容 scoped.conversation 直访 ----

const tabFace = structuredTab.options.inject('session-abc')
check('tab 主体 inject 带 sessionId 与 send',
  tabFace.sessionId === 'session-abc' && typeof tabFace.send === 'function')
const sendOk = await tabFace.send('session-abc', '来自表单的正文')
const sendProp = await tabFace.send('session-prop', '走直接属性的正文')
const sendMissing = await tabFace.send('session-not-found', '不存在的会话')
check('send 返回 Promise<{ ok: true }> 并投递进 conversation.send（兼容 get 与直接属性）',
  sendOk.ok === true && sendProp.ok === true && bench.sent.length === 2,
  JSON.stringify({ sendOk, sendProp, sent: bench.sent }))
check('未知会话发送不抛错并返回可读错误',
  sendMissing.ok === false && typeof sendMissing.error === 'string' && sendMissing.error.length > 0,
  JSON.stringify(sendMissing))

// ---- 3) 双级侧栏链路：better-sidebar 优先，原生降级，两者都支持表单 + 提示词库 ----

const both = makeSidebarCtx({ better: true, native: true })
mod.apply(both.ctx)
check('两者都在：两个 tab 均注册到 dsh-better-sidebar（原生零注册）',
  both.betterTypes.length === 2 && both.nativeTypes.length === 0
  && both.betterTypes.some(x => x.descriptor.id === structuredClient.STRUCTURED_BETTER_TAB_ID)
  && both.betterTypes.some(x => x.descriptor.id === libraryClient.LIBRARY_BETTER_TAB_ID),
  `better=${both.betterTypes.length}, native=${both.nativeTypes.length}`)

const bothStructuredOpen = both.registrations.find(e => e.options.id === 'structured-prompt').options.inject().open
const bothLibraryOpen = both.registrations.find(e => e.options.id === 'prompt-library').options.inject().open
const r1 = bothStructuredOpen('session-abc')
const r2 = bothLibraryOpen('session-abc')
check('两者都在：点击两个入口分别打开各自的 better-sidebar tab 并透传 sessionId',
  r1.ok === true && r2.ok === true
  && both.betterOpened.length === 2
  && both.betterOpened[0].seed.type === structuredClient.STRUCTURED_BETTER_TAB_ID
  && both.betterOpened[0].scope.sessionId === 'session-abc'
  && both.betterOpened[1].seed.type === libraryClient.LIBRARY_BETTER_TAB_ID
  && both.nativeOpened.length === 0,
  JSON.stringify(both.betterOpened))

// ---- 4) 原生右侧栏降级（含 guide 入口）----

const nativeOnly = makeSidebarCtx({ native: true })
mod.apply(nativeOnly.ctx)
check('无 better-sidebar：两个 tab 均降级注册到宿主原生右侧栏且均带 guide 入口',
  nativeOnly.nativeTypes.length === 2
  && nativeOnly.nativeTypes.every(x => Array.isArray(x.def.guide) && x.def.guide.length === 1),
  JSON.stringify(nativeOnly.nativeTypes.map(x => x.def.kind)))
const nativeFormOpen = nativeOnly.registrations.find(e => e.options.id === 'structured-prompt').options.inject().open
const nativeLibOpen = nativeOnly.registrations.find(e => e.options.id === 'prompt-library').options.inject().open
check('无 better-sidebar：点击入口各自打开对应的原生 tab',
  nativeFormOpen('session-abc').ok === true && nativeLibOpen('session-abc').ok === true
  && nativeOnly.nativeOpened.map(x => x.kind).join(',')
    === `${structuredClient.STRUCTURED_NATIVE_KIND},${libraryClient.LIBRARY_NATIVE_KIND}`)
// 同实例幂等：再次打开不应重复注册原生类型（验证 sameNativeServices 成员判等）。
const nativeRegCountBefore = nativeOnly.nativeTypes.length
nativeFormOpen('session-abc')
check('原生服务同实例幂等：重复 open 不重复注册类型',
  nativeOnly.nativeTypes.length === nativeRegCountBefore)

// ---- 5) better-sidebar 迟到升级：关闭所有（含非激活位）同类原生 tab 并撤原生类型 ----

const upgrade = makeSidebarCtx({
  native: true,
  activeNativeTab: { id: 'tab-other', kind: 'files' },
  listedNativeTabs: [
    { id: 'tab-other', kind: 'files' },
    { id: 'tab-form-bg', kind: structuredClient.STRUCTURED_NATIVE_KIND },
    { id: 'tab-lib-bg', kind: libraryClient.LIBRARY_NATIVE_KIND },
  ],
})
mod.apply(upgrade.ctx)
upgrade.provideBetter()
check('better-sidebar 迟到：升级接管、关闭后台同类原生 tab（不留内容不可用空壳）并反注册原生类型',
  upgrade.betterTypes.length === 2
  && upgrade.nativeDisposed.length === 2
  && upgrade.nativeClosed.includes('tab-form-bg')
  && upgrade.nativeClosed.includes('tab-lib-bg')
  && !upgrade.nativeClosed.includes('tab-other'),
  JSON.stringify({ closed: upgrade.nativeClosed, disposed: upgrade.nativeDisposed }))

// ---- 6) better-sidebar 类型被用户禁用时：自动降级到原生右侧栏；无原生时返回可读错误 ----

const disabledWithNative = makeSidebarCtx({ better: true, native: true, betterDisabled: true })
mod.apply(disabledWithNative.ctx)
const fallbackOpen = disabledWithNative.registrations.find(e => e.options.id === 'structured-prompt').options.inject().open
const fallbackRes = fallbackOpen('session-abc')
check('better-sidebar 类型被禁用但原生右侧栏可用：自动降级打开原生 tab',
  fallbackRes.ok === true && disabledWithNative.nativeOpened.length === 1,
  JSON.stringify({ fallbackRes, nativeOpened: disabledWithNative.nativeOpened }))

const disabledNoNative = makeSidebarCtx({ better: true, native: false, betterDisabled: true })
mod.apply(disabledNoNative.ctx)
const failOpen = disabledNoNative.registrations.find(e => e.options.id === 'structured-prompt').options.inject().open
const failRes = failOpen('session-abc')
check('better-sidebar 被禁用且无原生侧栏：open() 不抛错，返回 { ok: false, reason }',
  failRes.ok === false && typeof failRes.reason === 'string' && failRes.reason.includes('禁用'),
  JSON.stringify(failRes))

// ---- 7) 服务实例热替换 + 最小契约兼容 + 完全无侧栏降级说明 ----

const hotReload = makeSidebarCtx({ better: true })
mod.apply(hotReload.ctx)
hotReload.replaceBetter()
check('better-sidebar 实例热替换后：释放旧描述符并重新注册到新实例',
  hotReload.betterDisposed.length === 2
  && hotReload.betterTypes.filter(x => x.ver === 1).length === 2)

const minimal = makeSidebarCtx({ better: true, minimalBetter: true })
mod.apply(minimal.ctx)
const minimalOpen = minimal.registrations.find(e => e.options.id === 'structured-prompt').options.inject().open
check('宿主只给 registerTab/openTab（无可选探测方法）时仍正常工作',
  minimalOpen('session-abc').ok === true && minimal.betterOpened.length === 1)

const absent = makeSidebarCtx({ native: false, better: false })
mod.apply(absent.ctx)
const absentOpen = absent.registrations.find(e => e.options.id === 'structured-prompt').options.inject().open
const absentRes = absentOpen('session-abc')
check('完全无右侧栏能力时：返回 { ok: false, reason } 且列明探测证据',
  absentRes.ok === false
  && typeof absentRes.reason === 'string'
  && absentRes.reason.includes('betterSidebar=无')
  && absentRes.reason.includes('sidebarRightTabs=无'),
  JSON.stringify(absentRes))

// ---- 8) 依赖面最小化 ----

check('inject 只声明 slots', mod.inject.length === 1 && mod.inject[0] === 'slots', mod.inject.join(', '))
check('inject 不依赖 remote', !mod.inject.some(name => name === 'remote' || name.startsWith('remote.')))

if (failed > 0) {
  console.error(`\n${failed} 项注册契约测试未通过。`)
  process.exit(1)
}
console.log('\n全部注册契约测试通过。')
