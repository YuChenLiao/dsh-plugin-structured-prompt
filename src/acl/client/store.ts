/**
 * DSH 客户端宿主防腐层：`@deepseek-ai/dsh-client-store` 封装。
 *
 * 承担两项职责：
 *  1. `defineScopedStore`：按 `scopeKey` 缓存 store 实例，保证插槽组件（原生右侧栏 / 工具栏按钮）
 *     与 `dsh-better-sidebar` tab 主体共享同一份会话状态；
 *  2. `useStoreSelector` / `createSelectorHook`：把 `StoreInstance` 适配为带 `eq` 记忆槽的
 *     `SnapshotSelectorHook`，每个 hook 调用点拥有**独立的 `useRef`**，彻底解决旧版单对象
 *     cache 跨调用互相覆盖与内联 selector 引用变化导致 `eq` 失效的缺陷。
 */
import { useCallback, useRef, useSyncExternalStore } from 'react'
import { defineStore } from '@deepseek-ai/dsh-client-store'
import type {
  ActionsDecl,
  SnapshotSelectorHook,
  StoreHandle,
  StoreInstance,
  StoreSpec,
} from '@deepseek-ai/dsh-client-store'

/**
 * 声明一个按 `scopeKey` 去重缓存实例的 store。
 *
 * `scopeKey` 归一化：`undefined` 与 `''` 落入同一根键，同时把原始 `scopeKey` 原样传给底层
 * `base.create(scopeKey)`。注意：当前所有 store 均无 `persist`，保留在会话内存中的实例不会写盘；
 * 未来若开启 `persist`，需补充作用域卸载释放机制。
 * @param decl - store 声明（初始状态与动作表）。
 * @returns 带实例去重缓存的 store 句柄。
 */
export function defineScopedStore<T, A>(
  decl: StoreSpec<T, ActionsDecl<T> & A> & { actions: A },
): StoreHandle<T, ActionsDecl<T> & A> {
  const base = defineStore<T, A>(decl)
  const instances = new Map<string, StoreInstance<T, ActionsDecl<T> & A>>()
  return {
    spec: base.spec,
    create(scopeKey?: string) {
      const key = scopeKey ?? ''
      const existing = instances.get(key)
      if (existing !== undefined) return existing
      const created = base.create(scopeKey)
      instances.set(key, created)
      return created
    },
  }
}

/**
 * 在单个调用点订阅 store 快照，支持可选 `eq` 比较器。
 *
 * 每个调用点独立持有 `useRef`，不依赖 `selector` 函数引用稳定：只要新旧选择结果满足
 * `eq(prev, next)`，就继续返回上一次的缓存引用，避免 `useSyncExternalStore` 触发
 * "The result of getSnapshot should be cached" 或死循环。
 * @param instance - store 实例。
 * @param selector - 状态选择器。
 * @param eq - 可选判等函数（默认 `Object.is`）。
 * @returns 当前选中切片。
 */
export function useScopedStore<T, S>(
  instance: Pick<StoreInstance<T, never>, 'getSnapshot' | 'subscribe'>,
  selector: (state: T) => S,
  eq: (prev: S, next: S) => boolean = Object.is,
): S {
  const cacheRef = useRef<{ has: boolean; value: S }>({ has: false, value: undefined as S })
  const read = (): S => {
    const next = selector(instance.getSnapshot())
    if (cacheRef.current.has && eq(cacheRef.current.value, next)) {
      return cacheRef.current.value
    }
    cacheRef.current = { has: true, value: next }
    return next
  }
  return useSyncExternalStore(instance.subscribe, read, read)
}

/**
 * 把一个 store 实例包装成 `SnapshotSelectorHook<T>`（供非插槽组件——如 `better-sidebar`
 * tab 主体——透传给与原生插槽共用的 UI 容器）。
 *
 * 返回的函数内部直接调用 `useScopedStore`（即每次调用各占一个 React Hook 槽位与独立 `useRef`），
 * 只要消费组件按稳定顺序调用 `useStore(...)`，多个调用彼此完全隔离且完整支持 `eq`。
 * @param instance - store 实例。
 * @returns 符合 `SnapshotSelectorHook<T>` 契约的 hook。
 */
export function useStoreHookFor<T>(
  instance: Pick<StoreInstance<T, never>, 'getSnapshot' | 'subscribe'>,
): SnapshotSelectorHook<T> {
  return useCallback<SnapshotSelectorHook<T>>(
    (selector, eq) => useScopedStore(instance, selector, eq),
    [instance],
  )
}
