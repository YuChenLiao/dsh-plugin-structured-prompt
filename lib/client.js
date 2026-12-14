window.__ModuleLoader__.load({
	id: "dsh-plugin-structured-prompt",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let _deepseek_ai_dsh_client_store = require("@deepseek-ai/dsh-client-store");
		let react_jsx_runtime = require("react/jsx-runtime");
		//#region src/acl/client/probe.ts
		/**
		* 从上下文里取一个「必须带指定方法」的服务。
		* @param ctx - 客户端宿主上下文。
		* @param name - 服务名。
		* @param methods - 必须为函数的成员名。
		* @returns 满足条件的服务实例，否则 `undefined`。
		*/
		function serviceOf(ctx, name, ...methods) {
			if (ctx === void 0 || ctx === null || typeof ctx.get !== "function") return void 0;
			let value;
			try {
				value = ctx.get(name);
			} catch {
				return;
			}
			if (typeof value !== "object" || value === null) return void 0;
			const record = value;
			for (const method of methods) if (typeof record[method] !== "function") return void 0;
			return value;
		}
		/**
		* 把一组可选服务的探测状态压成一句可读证据（例如 `betterSidebar=无 / sidebarRightTabs=有`）。
		* @param ctx - 客户端宿主上下文。
		* @param entries - `[服务名, 必需方法...]` 清单。
		* @returns 摘要文本。
		*/
		function describeServices(ctx, entries) {
			return entries.map(([name, ...methods]) => `${name}=${serviceOf(ctx, name, ...methods) === void 0 ? "无" : "有"}`).join(" / ");
		}
		//#endregion
		//#region src/acl/client/sidebar-better.ts
		/**
		* DSH 客户端宿主防腐层：`dsh-better-sidebar` 适配器。
		*
		* 通用化支持任意 `SidebarTabSpec`（表单与提示词库共用）：
		*  - `registerBetter` 注册 `single: true` 的 tab 描述符并返回幂等反注册函数；
		*  - `openBetter` 调用前做三重自证（未被禁用 / 已进注册表 / 有目标会话），
		*    防止 better-sidebar 静默 no-op 导致入口按钮变成「按了没反应」。
		*/
		/**
		* 探测 `ctx.betterSidebar` 服务。
		* @param ctx - 客户端宿主上下文。
		* @returns 服务实例，或未安装时 `undefined`。
		*/
		function probeBetter(ctx) {
			return serviceOf(ctx, "betterSidebar", "registerTab", "openTab");
		}
		/**
		* 向 `dsh-better-sidebar` 注册一个 tab 类型。
		* @param service - better-sidebar 服务。
		* @param spec - tab 规格。
		* @returns 幂等反注册函数。
		*/
		function registerBetter(service, spec) {
			const raw = service.registerTab({
				id: spec.betterId,
				title: () => spec.title,
				description: () => spec.description,
				single: true,
				order: spec.order,
				component: (props) => spec.renderBetter(props.scope?.sessionId)
			});
			let released = false;
			return () => {
				if (released) return;
				released = true;
				if (typeof raw === "function") raw();
			};
		}
		/**
		* 在 `dsh-better-sidebar` 中打开（或聚焦）指定 tab。
		* @param service - better-sidebar 服务。
		* @param spec - tab 规格。
		* @param sessionId - 目标会话（不传时回退侧栏快照里的激活会话）。
		* @throws 若类型被禁用、不在注册表、无可用会话或宿主抛错时抛出。
		*/
		function openBetter(service, spec, sessionId) {
			if (service.isTabEnabled !== void 0 && !service.isTabEnabled(spec.betterId)) throw new Error(`「${spec.title}」在 dsh-better-sidebar 设置里已被禁用`);
			if (service.getTab !== void 0 && service.getTab(spec.betterId) === void 0) throw new Error(`「${spec.title}」未进入 dsh-better-sidebar 注册表`);
			const target = sessionId ?? service.getSnapshot?.().sessionId;
			if (target === void 0) throw new Error("没有可用的会话作用域");
			service.openTab({ type: spec.betterId }, { sessionId: target });
		}
		//#endregion
		//#region src/acl/client/sidebar-native.ts
		/**
		* DSH 客户端宿主防腐层：DSH 宿主原生右侧栏（`sidebarRightTabs` + `sidebarRight`）适配器。
		*
		* 通用化支持任意 `SidebarTabSpec`（表单与提示词库共用）：
		*  - 注册类型时附带 `guide` 入口，保证原生右侧栏的发现性与 `dsh-better-sidebar` 对等；
		*  - 升级到 `dsh-better-sidebar` 前关闭**所有**匹配该 `nativeKind` 的原生 tab（不只关当前激活的
		*    一个，优先用 `list()`/`tabs()`，不可用时回退 `active()`），避免残留「内容不可用」空壳。
		*/
		/**
		* 探测宿主原生右侧栏。
		* @param ctx - 客户端宿主上下文。
		* @returns 两个服务均具备时返回，否则 `undefined`。
		*/
		function probeNative(ctx) {
			const tabs = serviceOf(ctx, "sidebarRightTabs", "register");
			if (tabs === void 0) return void 0;
			const right = serviceOf(ctx, "sidebarRight", "openTab");
			if (right === void 0) return void 0;
			return {
				tabs,
				right
			};
		}
		/**
		* 判断两组原生服务是否指向同一对底层实例（按成员引用比对，避免外层包装对象恒不等）。
		* @param a - 已有服务对。
		* @param b - 新探测到的服务对。
		* @returns 是否完全相同。
		*/
		function sameNativeServices(a, b) {
			return a !== void 0 && b !== void 0 && a.tabs === b.tabs && a.right === b.right;
		}
		/**
		* 向宿主原生右侧栏注册 tab 类型，并返回幂等反注册函数。
		* @param ctx - 客户端宿主上下文。
		* @param tabs - 类型注册表。
		* @param spec - tab 规格。
		* @returns 幂等反注册函数。
		*/
		function registerNativeType(ctx, tabs, spec) {
			const raw = tabs.register({
				id: spec.nativeId,
				kind: spec.nativeKind,
				priority: "extension",
				title: () => spec.title,
				guide: [{
					id: spec.nativeId,
					order: spec.order,
					title: () => spec.title,
					description: () => spec.description
				}]
			});
			let released = false;
			const release = () => {
				if (released) return;
				released = true;
				if (typeof raw === "function") raw();
			};
			try {
				ctx.effect?.(() => release, `structured-prompt: 原生右侧栏 tab（${spec.nativeKind}）`);
			} catch {
				console.warn(`[structured-prompt] 原生 tab 类型未挂上 fiber 释放（${spec.nativeKind}）`);
			}
			return release;
		}
		/**
		* 关闭宿主原生右侧栏里所有匹配该 `nativeKind` 的已打开 tab（防止反注册后变成「内容不可用」空壳）。
		* @param services - 原生服务对。
		* @param nativeKind - tab kind。
		* @param sessionId - 可选目标会话；0.3.x 可借此用 `tabsIn()` 关闭非激活/后台 tab。
		*/
		function closeNativeTabsOfKind(services, nativeKind, sessionId) {
			const right = services?.right;
			if (right === void 0 || typeof right.close !== "function") return;
			const seen = /* @__PURE__ */ new Set();
			const collect = (records) => {
				if (!Array.isArray(records)) return;
				for (const rec of records) if (rec !== void 0 && rec.kind === nativeKind && typeof rec.id === "string") seen.add(rec.id);
			};
			let mountedSession;
			try {
				mountedSession = typeof right.mounted?.getSnapshot === "function" ? right.mounted.getSnapshot() : void 0;
			} catch {
				mountedSession = void 0;
			}
			const targetSession = sessionId ?? (typeof mountedSession === "string" ? mountedSession : void 0);
			if (targetSession !== void 0) collect(right.tabsIn?.(targetSession));
			collect(right.list?.());
			collect(right.tabs?.());
			const active = right.active?.();
			if (active !== void 0 && active.kind === nativeKind && typeof active.id === "string") seen.add(active.id);
			for (const id of seen) try {
				right.close(id);
			} catch (error) {
				console.warn(`[structured-prompt] 关闭原生 tab 失败（${id}）：`, error);
			}
		}
		/**
		* 打开（或聚焦）原生右侧栏 tab。
		* @param services - 原生服务对。
		* @param spec - tab 规格。
		*/
		function openNative(services, spec) {
			const right = services.right;
			if (typeof right.mounted?.getSnapshot === "function") {
				const mountedSession = right.mounted.getSnapshot();
				if (mountedSession === void 0 || mountedSession === null) throw new Error("当前没有可见会话，无法打开原生右侧栏");
			}
			right.openTab(spec.nativeKind);
		}
		//#endregion
		//#region src/acl/client/sidebar.ts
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
		function formatNote(ctx, stage, detail, title) {
			if (stage === void 0) return void 0;
			if (stage === "register") return `「${title}」侧栏 tab 注册失败（${detail || "未知原因"}）。`;
			if (stage === "open") return `无法打开「${title}」侧栏 tab（${detail || "未知原因"}）。`;
			return `当前宿主未提供右侧栏 tab 能力（${describeServices(ctx, [
				[
					"betterSidebar",
					"registerTab",
					"openTab"
				],
				["sidebarRightTabs", "register"],
				["sidebarRight", "openTab"]
			])}），无法打开「${title}」。`;
		}
		/**
		* 为指定 tab 规格接入双级侧栏链路（`dsh-better-sidebar → DSH 原生右侧栏`）。
		* @param ctx - 客户端宿主上下文。
		* @param spec - tab 规格。
		* @returns 侧栏通行面。
		*/
		function mountSidebarTab(ctx, spec) {
			let backend = "none";
			let failure = "probe";
			let detail = "";
			let better;
			let betterRelease;
			let native;
			let nativeDispose;
			const disposeNative = () => {
				if (nativeDispose === void 0) return;
				try {
					closeNativeTabsOfKind(native, spec.nativeKind);
				} catch (error) {
					console.warn(`[structured-prompt] 关闭原生 tab 失败（${spec.nativeKind}）：`, error);
				}
				try {
					nativeDispose();
				} catch (error) {
					console.warn(`[structured-prompt] 反注册原生 tab 类型失败（${spec.nativeKind}）：`, error);
				}
				nativeDispose = void 0;
				native = void 0;
			};
			const disposeBetter = () => {
				if (betterRelease === void 0) return;
				try {
					betterRelease();
				} catch (error) {
					console.warn(`[structured-prompt] 释放 better-sidebar tab 类型失败（${spec.betterId}）：`, error);
				}
				betterRelease = void 0;
				better = void 0;
			};
			const wireBetter = (service) => {
				if (backend === "better-sidebar" && better === service) return true;
				if (backend === "better-sidebar") {
					disposeBetter();
					backend = "none";
				}
				try {
					const release = registerBetter(service, spec);
					betterRelease = release;
					try {
						ctx.effect?.(() => release, `structured-prompt: better-sidebar tab（${spec.betterId}）`);
					} catch {
						console.warn(`[structured-prompt] better-sidebar tab 未挂上 fiber 释放（${spec.betterId}）`);
					}
				} catch (error) {
					failure = "register";
					detail = error instanceof Error ? error.message : String(error);
					console.error(`[structured-prompt] better-sidebar 注册失败，尝试原生侧栏：`, error);
					return false;
				}
				better = service;
				backend = "better-sidebar";
				failure = void 0;
				disposeNative();
				return true;
			};
			const wireNative = (found, force = false) => {
				if (!force && backend === "better-sidebar") return true;
				if (backend === "native" && sameNativeServices(native, found)) return true;
				if (backend === "native") {
					disposeNative();
					backend = "none";
				}
				try {
					nativeDispose = registerNativeType(ctx, found.tabs, spec);
				} catch (error) {
					failure = "register";
					detail = error instanceof Error ? error.message : String(error);
					console.error("[structured-prompt] 原生右侧栏 tab 注册失败：", error);
					return false;
				}
				native = found;
				backend = "native";
				failure = void 0;
				return true;
			};
			/** 按优先级解析并感知服务热替换。 */
			const resolve = () => {
				const liveBetter = probeBetter(ctx);
				if (liveBetter !== void 0 && wireBetter(liveBetter)) return backend;
				if (liveBetter === void 0 && backend === "better-sidebar") {
					disposeBetter();
					backend = "none";
				}
				const liveNative = probeNative(ctx);
				if (liveNative !== void 0 && wireNative(liveNative)) return backend;
				if (liveNative === void 0 && backend === "native") {
					disposeNative();
					backend = "none";
				}
				return backend;
			};
			const initial = resolve();
			try {
				ctx.inject?.(["betterSidebar"], (scope) => {
					const service = probeBetter(scope) ?? probeBetter(ctx);
					if (service !== void 0) wireBetter(service);
				});
			} catch (error) {
				console.warn("[structured-prompt] 无法等待 better-sidebar，将在打开时探测：", error);
			}
			if (initial === "none") try {
				ctx.inject?.(["sidebarRightTabs", "sidebarRight"], (scope) => {
					const found = probeNative(scope) ?? probeNative(ctx);
					if (found !== void 0) wireNative(found);
				});
			} catch (error) {
				console.warn("[structured-prompt] 无法等待原生右侧栏，将在打开时探测：", error);
			}
			const note = () => formatNote(ctx, failure, detail, spec.title);
			return {
				backend: () => backend,
				note,
				open(sessionId) {
					let which;
					try {
						which = resolve();
					} catch (error) {
						failure = "probe";
						detail = error instanceof Error ? error.message : String(error);
						return {
							ok: false,
							reason: note()
						};
					}
					if (which === "better-sidebar" && better !== void 0) try {
						openBetter(better, spec, sessionId);
						failure = void 0;
						return { ok: true };
					} catch (betterError) {
						const fallback = probeNative(ctx);
						if (fallback !== void 0 && wireNative(fallback, true)) try {
							openNative(fallback, spec);
							failure = void 0;
							return { ok: true };
						} catch (nativeError) {
							failure = "open";
							detail = nativeError instanceof Error ? nativeError.message : String(nativeError);
							return {
								ok: false,
								reason: note()
							};
						}
						failure = "open";
						detail = betterError instanceof Error ? betterError.message : String(betterError);
						return {
							ok: false,
							reason: note()
						};
					}
					if (which === "native" && native !== void 0) try {
						openNative(native, spec);
						failure = void 0;
						return { ok: true };
					} catch (error) {
						failure = "open";
						detail = error instanceof Error ? error.message : String(error);
						return {
							ok: false,
							reason: note()
						};
					}
					failure = "probe";
					return {
						ok: false,
						reason: note()
					};
				}
			};
		}
		//#endregion
		//#region src/acl/client/slots.ts
		/** 宿主原生右侧栏的键控 tab 主体槽位键。 */
		const SIDEBAR_TAB_SLOT = "sidebar.right.pane.tab";
		/**
		* 把一组槽位描述统一注册到宿主。
		* @param ctx - 客户端宿主上下文。
		* @param entries - 槽位清单。
		*/
		function mountSlots(ctx, entries) {
			for (const entry of entries) ctx.slots.inject(entry.name, () => {
				ctx.slots.register(entry.options, entry.component);
			});
		}
		/**
		* 把提示词作为一条用户消息投递进指定会话。
		*
		* 永不向上抛错：缺失服务或发送失败均收敛为 `{ ok: false, error }` 并记录日志。
		* @param ctx - 客户端宿主上下文。
		* @param sessionId - 目标会话标识。
		* @param prompt - 提示词正文。
		* @returns 发送结果。
		*/
		async function sendPrompt(ctx, sessionId, prompt) {
			try {
				const scoped = ctx.get("sessions")?.scope?.(sessionId);
				const conversation = scoped?.get?.("conversation") ?? scoped?.conversation;
				if (conversation === void 0 || typeof conversation.send !== "function") {
					console.error("[structured-prompt] 无法发送：当前作用域取不到 conversation 服务", { sessionId });
					return {
						ok: false,
						error: "当前会话不可发送（取不到 conversation 服务）"
					};
				}
				await conversation.send(prompt);
				return { ok: true };
			} catch (error) {
				console.error("[structured-prompt] 发送提示词失败：", error);
				return {
					ok: false,
					error: `发送失败：${error instanceof Error ? error.message : String(error)}`
				};
			}
		}
		/**
		* 绑定上下文，生成业务组件可直接消费的 `SendPrompt` 回调。
		* @param ctx - 客户端宿主上下文。
		* @returns 绑定后的发送函数。
		*/
		function bindSender(ctx) {
			return (sessionId, prompt) => sendPrompt(ctx, sessionId, prompt);
		}
		//#endregion
		//#region src/acl/client/store.ts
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
		/**
		* 声明一个按 `scopeKey` 去重缓存实例的 store。
		*
		* `scopeKey` 归一化：`undefined` 与 `''` 落入同一根键，同时把原始 `scopeKey` 原样传给底层
		* `base.create(scopeKey)`。注意：当前所有 store 均无 `persist`，保留在会话内存中的实例不会写盘；
		* 未来若开启 `persist`，需补充作用域卸载释放机制。
		* @param decl - store 声明（初始状态与动作表）。
		* @returns 带实例去重缓存的 store 句柄。
		*/
		function defineScopedStore(decl) {
			const base = (0, _deepseek_ai_dsh_client_store.defineStore)(decl);
			const instances = /* @__PURE__ */ new Map();
			return {
				spec: base.spec,
				create(scopeKey) {
					const key = scopeKey ?? "";
					const existing = instances.get(key);
					if (existing !== void 0) return existing;
					const created = base.create(scopeKey);
					instances.set(key, created);
					return created;
				}
			};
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
		function useScopedStore(instance, selector, eq = Object.is) {
			const cacheRef = (0, react.useRef)({
				has: false,
				value: void 0
			});
			const read = () => {
				const next = selector(instance.getSnapshot());
				if (cacheRef.current.has && eq(cacheRef.current.value, next)) return cacheRef.current.value;
				cacheRef.current = {
					has: true,
					value: next
				};
				return next;
			};
			return (0, react.useSyncExternalStore)(instance.subscribe, read, read);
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
		function useStoreHookFor(instance) {
			return (0, react.useCallback)((selector, eq) => useScopedStore(instance, selector, eq), [instance]);
		}
		//#endregion
		//#region src/components/library/shared/library.ts
		/**
		* 上游记录 id 是否可以直接拼进 URL 路径。
		*
		* 这道校验是**安全边界**：id 由界面回传，不校验就拼进上游 URL 等于把路径注入的口子交出去
		* （`../`、`?`、`#` 都能改变实际请求的地址）。
		* @param id - 待校验的 id。
		* @returns 只含字母、数字与 `-`/`_` 且长度合理时为 `true`。
		*/
		function isValidItemId(id) {
			return /^[A-Za-z0-9_-]{1,64}$/.test(id);
		}
		/**
		* 取字符串字段。
		* @param value - 上游字段值。
		* @returns 字符串本身；否则空串（界面渲染空而不是 `undefined`）。
		*/
		function text(value) {
			return typeof value === "string" ? value : "";
		}
		/**
		* 上游记录里的作者名。
		* @param record - 上游记录。
		* @returns 作者名；上游不给时为空串。
		*/
		function authorOf(record) {
			const author = record["author"];
			if (typeof author === "string") return author;
			if (typeof author !== "object" || author === null) return "";
			return text(author["username"]);
		}
		/**
		* 把上游一条记录映射成列表项。
		* @param raw - 上游记录（形状未经校验）。
		* @returns 列表项；不是对象或 `id` 不合法时为 `undefined`。
		*/
		function mapItem(raw) {
			if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return void 0;
			const record = raw;
			const id = text(record["id"]);
			if (!isValidItemId(id)) return void 0;
			return {
				id,
				title: text(record["title"]),
				description: text(record["description"]),
				author: authorOf(record)
			};
		}
		/**
		* 把上游一条记录映射成详情。
		* @param raw - 上游记录。
		* @returns 详情；`id` 不合法或 `content` 缺失时为 `undefined`。
		*/
		function mapDetail(raw) {
			const item = mapItem(raw);
			if (item === void 0) return void 0;
			const content = text(raw["content"]);
			if (content === "") return void 0;
			return {
				...item,
				content
			};
		}
		/**
		* 提示词库侧栏的初始状态。
		* @returns 全新的初始状态。
		*/
		function createLibraryState() {
			return {
				query: "",
				status: "idle",
				items: [],
				total: 0,
				page: 1,
				loadingMore: false,
				failure: "",
				selectedId: "",
				detail: null,
				detailStatus: "idle",
				source: ""
			};
		}
		//#endregion
		//#region src/components/library/client/store.ts
		function createLibraryStore() {
			return defineScopedStore({
				init: createLibraryState,
				actions: {
					patch: (draft, patch) => {
						Object.assign(draft, patch);
					},
					backToList: (draft) => {
						draft.selectedId = "";
						draft.detail = null;
						draft.detailStatus = "idle";
						draft.failure = "";
					}
				}
			});
		}
		//#endregion
		//#region \0css-module:D:\dsh\dsh-plugin-structured-prompt\src\shared\ui\panel.module.css.mjs
		const css$1 = ".ng2ocW_trigger{border:1px solid var(--dsw-alias-border-l2,#80808038);height:24px;color:var(--dsw-alias-label-secondary,#808080f2);font:inherit;cursor:pointer;white-space:nowrap;background:0 0;border-radius:8px;align-items:center;gap:5px;padding:0 8px;font-size:12px;line-height:1;display:inline-flex}.ng2ocW_trigger:disabled{opacity:.5;cursor:not-allowed}.ng2ocW_triggerActive{border-color:var(--dsw-alias-state-business-primary,#4d6bfe);background:var(--dsw-alias-state-business-tertiary,#4d6bfe24);color:var(--dsw-alias-label-primary,inherit)}.ng2ocW_panel{min-width:0;height:100%;min-height:0;color:var(--dsw-alias-label-primary,inherit);flex-direction:column;flex:auto;font-size:13px;display:flex;container-type:inline-size}.ng2ocW_modalHead{border-bottom:1px solid var(--dsw-alias-border-l2,#80808038);flex-wrap:wrap;flex:none;justify-content:space-between;align-items:center;gap:8px;padding:10px 14px;display:flex}.ng2ocW_modalHint{color:var(--dsw-alias-label-caption,#808080d9);font-size:12px}.ng2ocW_modalNote{color:var(--dsw-alias-label-caption,#808080d9);margin:0;font-size:12px}.ng2ocW_segmented{border:1px solid var(--dsw-alias-border-l2,#80808038);background:var(--dsw-alias-bg-layer-2,#8080800f);border-radius:8px;align-items:center;gap:2px;padding:2px;display:inline-flex}.ng2ocW_segmentBtn{height:24px;color:var(--dsw-alias-label-secondary,#808080f2);font:inherit;cursor:pointer;white-space:nowrap;background:0 0;border:0;border-radius:6px;align-items:center;padding:0 10px;font-size:12px;display:inline-flex}.ng2ocW_segmentBtnActive{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,inherit);font-weight:600;box-shadow:0 1px 2px #00000014}.ng2ocW_modalBody{scrollbar-gutter:stable;flex-direction:column;flex:auto;gap:14px;min-height:0;padding:14px 16px;display:flex;overflow:hidden auto}.ng2ocW_modalFoot{border-top:1px solid var(--dsw-alias-border-l2,#80808038);flex-wrap:wrap;flex:none;justify-content:space-between;align-items:center;gap:8px;padding:10px 14px;display:flex}.ng2ocW_section{flex-direction:column;gap:10px;display:flex}.ng2ocW_sectionHead{border:0;border-bottom:1px solid var(--dsw-alias-border-l2,#80808038);width:100%;color:var(--dsw-alias-label-secondary,#808080f2);font:inherit;letter-spacing:.02em;cursor:pointer;text-align:left;background:0 0;justify-content:space-between;align-items:center;gap:8px;padding:0 0 6px;font-size:12px;font-weight:600;display:flex}.ng2ocW_sectionHeadStatic{border-bottom:1px solid var(--dsw-alias-border-l2,#80808038);width:100%;color:var(--dsw-alias-label-secondary,#808080f2);letter-spacing:.02em;justify-content:space-between;align-items:center;gap:8px;padding:0 0 6px;font-size:12px;font-weight:600;display:flex}.ng2ocW_sectionTitleGroup{align-items:center;gap:6px;min-width:0;display:inline-flex}.ng2ocW_sectionBadge{background:var(--dsw-alias-state-business-tertiary,#4d6bfe1f);color:var(--dsw-alias-label-secondary,#808080f2);border-radius:999px;padding:1px 6px;font-size:11px;font-weight:500}.ng2ocW_sectionBody{flex-direction:column;gap:12px;display:flex}.ng2ocW_sectionToggleMark{color:var(--dsw-alias-label-caption,#808080d9)}.ng2ocW_label{color:var(--dsw-alias-label-secondary,#808080f2);margin-bottom:5px;font-size:12px;display:block}.ng2ocW_requiredMark{color:var(--dsw-alias-state-error-primary,#e5484d);margin-left:3px}.ng2ocW_input{box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2,#80808038);width:100%;min-width:0;color:inherit;font:inherit;resize:vertical;background:0 0;border-radius:8px;padding:7px 9px;font-size:13px;line-height:1.55}.ng2ocW_textarea{min-height:58px;max-height:338px}.ng2ocW_textInput{resize:none}.ng2ocW_chipRow{flex-wrap:wrap;align-items:center;gap:6px;display:flex}.ng2ocW_chip{border:1px solid var(--dsw-alias-border-l2,#80808038);color:inherit;font:inherit;cursor:pointer;background:0 0;border-radius:999px;align-items:center;gap:4px;padding:4px 10px;font-size:12px;display:inline-flex}.ng2ocW_chipActive{border-color:var(--dsw-alias-state-business-primary,#4d6bfe);background:var(--dsw-alias-state-business-tertiary,#4d6bfe24)}.ng2ocW_row{align-items:center;gap:6px;display:flex}.ng2ocW_inlineHintRow{flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;display:flex}.ng2ocW_listColumn{flex-direction:column;gap:6px;display:flex}.ng2ocW_listRow{align-items:center;gap:6px;min-width:0;display:flex}.ng2ocW_listRowActions{flex:none;align-items:center;gap:4px;display:inline-flex}.ng2ocW_toolRow{align-items:center;gap:6px;min-width:0;display:flex}.ng2ocW_toolRowTop{flex:50%;align-items:center;gap:6px;min-width:0;display:flex}.ng2ocW_listAdd{align-self:flex-start}.ng2ocW_toolHint{color:var(--dsw-alias-label-caption,#808080d9);font-size:12px}.ng2ocW_captionText{color:var(--dsw-alias-label-caption,#808080d9);margin:0;font-size:12px}.ng2ocW_dangerInline{color:var(--dsw-alias-state-error-primary,#e5484d);font-size:12px}.ng2ocW_searchRow{align-items:center;gap:8px;display:flex}.ng2ocW_grow{flex:auto;min-width:0}.ng2ocW_libraryList{flex-direction:column;gap:6px;display:flex}.ng2ocW_itemButton{text-align:left;white-space:normal;width:100%;height:auto;padding:8px 10px;display:block;}.ng2ocW_itemTitle{font-weight:600;display:block}.ng2ocW_itemDescription{color:var(--dsw-alias-label-secondary,#808080f2);margin-top:2px;font-size:12px;display:block}.ng2ocW_itemAuthor{color:var(--dsw-alias-label-caption,#808080d9);margin-top:2px;font-size:11px;display:block}.ng2ocW_dangerCaption{color:var(--dsw-alias-state-error-primary,#e5484d);}.ng2ocW_detailHeading{flex-direction:column;flex:auto;min-width:0;display:flex}.ng2ocW_detailTitle{text-overflow:ellipsis;white-space:nowrap;min-width:0;font-weight:600;overflow:hidden}.ng2ocW_libraryContent{border:1px solid var(--dsw-alias-border-l2,#80808038);white-space:pre-wrap;word-break:break-word;border-radius:8px;margin:0;padding:10px 12px;font-size:12px;line-height:1.6}.ng2ocW_button{border:1px solid var(--dsw-alias-border-l2,#80808038);min-width:26px;height:26px;color:inherit;font:inherit;cursor:pointer;white-space:nowrap;background:0 0;border-radius:8px;justify-content:center;align-items:center;padding:0 8px;font-size:12px;display:inline-flex}.ng2ocW_compactButton{min-width:24px;height:24px;padding:0 6px}.ng2ocW_dangerButton{border-color:var(--dsw-alias-state-error-primary,#e5484d);color:var(--dsw-alias-state-error-primary,#e5484d)}.ng2ocW_primaryButton{background:var(--dsw-alias-state-business-primary,#4d6bfe);height:28px;color:var(--dsw-alias-label-primary-foreground,#fff);border:0;padding:0 14px;font-weight:600;}.ng2ocW_footerTools{flex-wrap:wrap;align-items:center;gap:5px;min-width:0;display:flex}.ng2ocW_footerPrimary{flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:6px;margin-left:auto;display:flex}.ng2ocW_templateSelect{max-width:140px;height:24px;padding:0 6px;}.ng2ocW_notice{color:var(--dsw-alias-label-secondary,#808080f2);font-size:12px}.ng2ocW_noticeFailed{color:var(--dsw-alias-state-error-primary,#e5484d)}.ng2ocW_previewPane{flex-direction:column;gap:12px;display:flex}.ng2ocW_previewEmpty{flex-direction:column;align-items:flex-start;gap:10px;padding:12px 0;display:flex}.ng2ocW_previewSummaryBar{flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;display:flex}.ng2ocW_previewMeta{color:var(--dsw-alias-label-secondary,#808080f2);font-size:12px;font-weight:600}.ng2ocW_previewList{flex-direction:column;gap:6px;margin:0;padding:0;list-style:none;display:flex}.ng2ocW_previewItem{color:var(--dsw-alias-label-secondary,#808080f2);flex-direction:column;gap:3px;font-size:12px;display:flex}.ng2ocW_previewItemRow{justify-content:space-between;align-items:center;gap:8px;display:flex}.ng2ocW_previewItemCount{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-caption,#808080d9)}.ng2ocW_previewBarTrack{background:var(--dsw-alias-border-l2,#8080802e);border-radius:999px;height:4px;overflow:hidden}.ng2ocW_previewBarFill{background:var(--dsw-alias-state-business-primary,#4d6bfe);border-radius:999px;height:100%}.ng2ocW_previewPreFull{border:1px solid var(--dsw-alias-border-l2,#80808038);white-space:pre-wrap;word-break:break-word;border-radius:8px;margin:0;padding:10px 12px;font-size:12px;line-height:1.6}@container (width<=440px){.ng2ocW_modalHead{padding:8px 10px}.ng2ocW_modalBody{gap:12px;padding:10px 12px}.ng2ocW_modalFoot{gap:6px;padding:8px 10px}.ng2ocW_templateSelect{max-width:104px}.ng2ocW_toolRow{border:1px solid var(--dsw-alias-border-l2,#80808038);border-radius:8px;flex-direction:column;align-items:stretch;padding:8px}.ng2ocW_toolRowTop{flex:none}}";
		const tagId$1 = "dsh-plugin-structured-prompt/src/shared/ui/panel.module.css";
		if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId$1) + "]") === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-plugin-structured-prompt";
			tag.dataset.pluginCss = tagId$1;
			tag.textContent = css$1;
			document.head.appendChild(tag);
		}
		var panel_module_css_default = {
			"listAdd": "ng2ocW_listAdd",
			"footerPrimary": "ng2ocW_footerPrimary",
			"noticeFailed": "ng2ocW_noticeFailed",
			"listRow": "ng2ocW_listRow",
			"dangerCaption": "ng2ocW_dangerCaption ng2ocW_captionText",
			"modalHead": "ng2ocW_modalHead",
			"previewItemRow": "ng2ocW_previewItemRow",
			"libraryList": "ng2ocW_libraryList",
			"chipActive": "ng2ocW_chipActive",
			"segmentBtnActive": "ng2ocW_segmentBtnActive",
			"itemDescription": "ng2ocW_itemDescription",
			"notice": "ng2ocW_notice",
			"previewEmpty": "ng2ocW_previewEmpty",
			"previewBarTrack": "ng2ocW_previewBarTrack",
			"textInput": "ng2ocW_textInput",
			"previewBarFill": "ng2ocW_previewBarFill",
			"triggerActive": "ng2ocW_triggerActive",
			"dangerButton": "ng2ocW_dangerButton",
			"footerTools": "ng2ocW_footerTools",
			"primaryButton": "ng2ocW_primaryButton ng2ocW_button",
			"sectionToggleMark": "ng2ocW_sectionToggleMark",
			"previewItem": "ng2ocW_previewItem",
			"sectionBadge": "ng2ocW_sectionBadge",
			"libraryContent": "ng2ocW_libraryContent",
			"sectionHead": "ng2ocW_sectionHead",
			"chip": "ng2ocW_chip",
			"segmented": "ng2ocW_segmented",
			"sectionBody": "ng2ocW_sectionBody",
			"label": "ng2ocW_label",
			"chipRow": "ng2ocW_chipRow",
			"input": "ng2ocW_input",
			"dangerInline": "ng2ocW_dangerInline",
			"requiredMark": "ng2ocW_requiredMark",
			"textarea": "ng2ocW_textarea",
			"sectionTitleGroup": "ng2ocW_sectionTitleGroup",
			"listRowActions": "ng2ocW_listRowActions",
			"sectionHeadStatic": "ng2ocW_sectionHeadStatic",
			"itemAuthor": "ng2ocW_itemAuthor",
			"itemButton": "ng2ocW_itemButton ng2ocW_button",
			"detailHeading": "ng2ocW_detailHeading",
			"trigger": "ng2ocW_trigger",
			"previewItemCount": "ng2ocW_previewItemCount",
			"modalHint": "ng2ocW_modalHint",
			"itemTitle": "ng2ocW_itemTitle",
			"segmentBtn": "ng2ocW_segmentBtn",
			"searchRow": "ng2ocW_searchRow",
			"modalNote": "ng2ocW_modalNote",
			"detailTitle": "ng2ocW_detailTitle",
			"captionText": "ng2ocW_captionText",
			"compactButton": "ng2ocW_compactButton",
			"row": "ng2ocW_row",
			"inlineHintRow": "ng2ocW_inlineHintRow",
			"previewMeta": "ng2ocW_previewMeta",
			"templateSelect": "ng2ocW_templateSelect ng2ocW_button",
			"listColumn": "ng2ocW_listColumn",
			"previewPane": "ng2ocW_previewPane",
			"previewList": "ng2ocW_previewList",
			"modalFoot": "ng2ocW_modalFoot",
			"toolRow": "ng2ocW_toolRow",
			"toolRowTop": "ng2ocW_toolRowTop",
			"button": "ng2ocW_button",
			"modalBody": "ng2ocW_modalBody",
			"previewSummaryBar": "ng2ocW_previewSummaryBar",
			"previewPreFull": "ng2ocW_previewPreFull",
			"section": "ng2ocW_section",
			"panel": "ng2ocW_panel",
			"grow": "ng2ocW_grow",
			"toolHint": "ng2ocW_toolHint"
		};
		//#endregion
		//#region src/shared/ui/base.tsx
		/**
		* 表单基础控件：文本域、单行输入、字段块、按钮、互斥芯片组。
		*
		* v0.6.0 升级：
		*  - `TextArea` 改用 `useRef` + `useLayoutEffect([value])`，消除旧版内联 ref 回调在每次渲染时的全表抖动；
		*  - `TextInput` 支持 `onKeyDown` / `inputRef` / `id`（供回车提交与新增聚焦）；
		*  - `Field` 支持 `htmlFor`（有则渲染 `<label htmlFor>`，无则渲染 `<div className={s.label}>` 避免孤立 label）；
		*  - `ChipGroup` 补齐 `role="group"` 与 `aria-label`。
		*/
		/** SSR 安全的 layoutEffect（服务端退化为 useEffect，避免 React 告警）。 */
		const useIsoLayoutEffect = typeof document !== "undefined" ? react.useLayoutEffect : react.useEffect;
		function supportsContentSizing() {
			if (typeof document === "undefined") return false;
			const probe = document.createElement("textarea");
			probe.style.fieldSizing = "content";
			return probe.style.fieldSizing === "content";
		}
		let contentSizing;
		function fitTextArea(element) {
			if (element === null || contentSizing === true) return;
			element.style.height = "auto";
			const limit = Number.parseFloat(getComputedStyle(element).maxHeight);
			const target = Number.isFinite(limit) ? Math.min(element.scrollHeight, limit) : element.scrollHeight;
			element.style.height = `${target}px`;
		}
		function TextArea({ id, value, onChange, placeholder, ariaLabel, onKeyDown }) {
			contentSizing ??= supportsContentSizing();
			const ref = (0, react.useRef)(null);
			useIsoLayoutEffect(() => {
				if (!contentSizing) fitTextArea(ref.current);
			}, [value]);
			const dynamic = contentSizing ? { fieldSizing: "content" } : void 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
				id,
				ref,
				value,
				placeholder,
				"aria-label": ariaLabel,
				className: `${panel_module_css_default.input} ${panel_module_css_default.textarea}`,
				style: dynamic,
				onKeyDown,
				onChange: (event) => {
					if (!contentSizing) fitTextArea(event.currentTarget);
					onChange(event.target.value);
				}
			});
		}
		function TextInput({ id, value, onChange, placeholder, ariaLabel, onKeyDown, inputRef }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
				id,
				ref: inputRef,
				type: "text",
				value,
				placeholder,
				"aria-label": ariaLabel,
				className: `${panel_module_css_default.input} ${panel_module_css_default.textInput}`,
				onKeyDown,
				onChange: (event) => onChange(event.target.value)
			});
		}
		function Field({ label, htmlFor, required, children }) {
			const mark = required === true ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: panel_module_css_default.requiredMark,
				children: "*"
			}) : null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [htmlFor !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
				htmlFor,
				className: panel_module_css_default.label,
				children: [label, mark]
			}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: panel_module_css_default.label,
				children: [label, mark]
			}), children] });
		}
		function SmallButton({ onClick, title, children, ariaLabel, disabled, className, style }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				className: className === void 0 ? panel_module_css_default.button : `${panel_module_css_default.button} ${className}`,
				style,
				title,
				"aria-label": ariaLabel ?? title,
				disabled,
				onClick,
				children
			});
		}
		function ChipGroup({ options, value, onPick, ariaLabel }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: panel_module_css_default.chipRow,
				role: "group",
				"aria-label": ariaLabel,
				children: options.map(([optionValue, text]) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: value === optionValue ? `${panel_module_css_default.chip} ${panel_module_css_default.chipActive}` : panel_module_css_default.chip,
					"aria-pressed": value === optionValue,
					onClick: () => onPick(optionValue),
					children: text
				}, optionValue === "" ? "none" : optionValue))
			});
		}
		//#endregion
		//#region src/shared/ui/clipboard.ts
		/**
		* 剪贴板写入。
		*
		* 优先用异步 `navigator.clipboard`；它在非安全上下文（http 且非 localhost）或
		* 缺少用户手势时会拒绝，因此保留 `document.execCommand('copy')` 这条同步降级路径。
		* 两条都失败才返回 `false`，由调用方给出提示。
		*/
		/**
		* 把文本写入剪贴板。
		* @param text - 待复制文本。
		* @returns 是否成功写入。
		*/
		async function copyText(text) {
			if (text === "") return false;
			const clipboard = typeof navigator === "undefined" ? void 0 : navigator.clipboard;
			if (clipboard !== void 0) try {
				await clipboard.writeText(text);
				return true;
			} catch {}
			return copyTextFallback(text);
		}
		/**
		* 同步降级：临时插入一个只读文本域，选中后交给 `execCommand('copy')`。
		* @param text - 待复制文本。
		* @returns 是否成功写入。
		*/
		function copyTextFallback(text) {
			if (typeof document === "undefined") return false;
			const area = document.createElement("textarea");
			area.value = text;
			area.setAttribute("readonly", "");
			area.style.position = "fixed";
			area.style.top = "-1000px";
			area.style.opacity = "0";
			document.body.appendChild(area);
			try {
				area.select();
				return document.execCommand("copy");
			} catch {
				return false;
			} finally {
				area.remove();
			}
		}
		//#endregion
		//#region src/shared/client-fetch.ts
		/**
		* 发送一次同源 JSON 请求。
		* @param url - 同源路径。
		* @param options - 方法、超时、取消信号与文案。
		* @returns 解析后的 JSON 对象，或可读失败原因。
		*/
		async function fetchSameOriginJson(url, options) {
			const fetchImpl = options.fetchImpl ?? fetch;
			const timeoutSignal = AbortSignal.timeout(options.timeoutMs);
			const signal = options.signal === void 0 ? timeoutSignal : AbortSignal.any([options.signal, timeoutSignal]);
			let response;
			try {
				response = await fetchImpl(url, {
					method: options.method ?? "GET",
					headers: options.body === void 0 ? { accept: "application/json" } : {
						"content-type": "application/json",
						accept: "application/json"
					},
					signal,
					...options.body === void 0 ? {} : { body: JSON.stringify(options.body) }
				});
			} catch (error) {
				if (options.signal?.aborted === true) return {
					ok: false,
					error: "已取消",
					aborted: true
				};
				return {
					ok: false,
					error: error instanceof Error && error.name === "TimeoutError" || timeoutSignal.aborted ? options.timeoutMessage : `无法连接宿主：${error instanceof Error ? error.message : String(error)}`
				};
			}
			let body;
			try {
				body = await response.json();
			} catch {
				return {
					ok: false,
					error: response.status === 404 ? options.notFoundMessage : `宿主的响应不是 JSON（HTTP ${response.status}）`
				};
			}
			const record = typeof body === "object" && body !== null ? body : {};
			if (!response.ok) {
				const reported = record["error"];
				return {
					ok: false,
					error: typeof reported === "string" && reported !== "" ? reported : `HTTP ${response.status}`
				};
			}
			return {
				ok: true,
				value: record
			};
		}
		//#endregion
		//#region src/components/library/client/library.ts
		/**
		* 提示词库检索的客户端：基于共享 `fetchSameOriginJson`，支持分页与外部取消信号。
		*/
		/** 检索路由路径。 */
		const LIBRARY_SEARCH_PATH = "/api/structured-prompt/library";
		/** 取全文路由路径。 */
		const LIBRARY_ITEM_PATH = "/api/structured-prompt/library/item";
		const CLIENT_TIMEOUT_MS$2 = 12e3;
		/**
		* 把宿主的检索响应收敛成稳定形状。
		* @param raw - 宿主响应体。
		* @returns 收敛结果。
		*/
		function toSearchResult(raw) {
			if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {
				ok: false,
				error: "宿主的响应不是对象"
			};
			const body = raw;
			if (!Array.isArray(body.items)) return {
				ok: false,
				error: "宿主的响应形状不对：缺少 items 列表"
			};
			return {
				ok: true,
				value: {
					items: body.items.map(mapItem).filter((item) => item !== void 0),
					total: typeof body.total === "number" && Number.isFinite(body.total) ? body.total : 0,
					source: typeof body.source === "string" ? body.source : ""
				}
			};
		}
		/**
		* 一次成功的检索结果 → store 的 patch。
		* @param result - 收敛后的检索结果。
		* @param page - 页码（默认 1）。
		* @returns store 的 patch。
		*/
		function searchPatch(result, page = 1) {
			return {
				status: "ready",
				items: [...result.items],
				total: result.total,
				source: result.source,
				page,
				loadingMore: false
			};
		}
		/**
		* 检索提示词库（支持 `page` 分页）。
		* @param query - 查询词；空串列最新。
		* @param deps - 可注入的 fetch、信号与页码。
		* @returns 命中条目或可读错误。
		*/
		async function searchLibrary(query, deps) {
			const page = deps?.page !== void 0 && deps.page > 1 ? Math.floor(deps.page) : 1;
			const params = new URLSearchParams({
				q: query,
				limit: String(10)
			});
			if (page > 1) params.set("page", String(page));
			const outcome = await fetchSameOriginJson(`${LIBRARY_SEARCH_PATH}?${params.toString()}`, {
				method: "GET",
				timeoutMs: CLIENT_TIMEOUT_MS$2,
				signal: deps?.signal,
				fetchImpl: deps?.fetchImpl,
				notFoundMessage: "宿主没有这条检索路由：host 侧的改动要重启 DSH 才生效",
				timeoutMessage: `宿主在 ${CLIENT_TIMEOUT_MS$2 / 1e3} 秒内没有响应`
			});
			if (!outcome.ok) return outcome;
			return toSearchResult(outcome.value);
		}
		/**
		* 取一条提示词的全文。
		* @param id - 条目 id。
		* @param deps - 可注入的 fetch 与信号。
		* @returns 详情或可读错误。
		*/
		async function fetchLibraryDetail(id, deps) {
			const outcome = await fetchSameOriginJson(`${LIBRARY_ITEM_PATH}?id=${encodeURIComponent(id)}`, {
				method: "GET",
				timeoutMs: CLIENT_TIMEOUT_MS$2,
				signal: deps?.signal,
				fetchImpl: deps?.fetchImpl,
				notFoundMessage: "宿主没有这条检索路由：host 侧的改动要重启 DSH 才生效",
				timeoutMessage: `宿主在 ${CLIENT_TIMEOUT_MS$2 / 1e3} 秒内没有响应`
			});
			if (!outcome.ok) return outcome;
			const detail = mapDetail(outcome.value["item"]);
			return detail === void 0 ? {
				ok: false,
				error: "响应里没有这条提示词"
			} : {
				ok: true,
				value: detail
			};
		}
		//#endregion
		//#region src/components/library/client/ui/LibraryDetail.tsx
		function LibraryDetailView({ status, failure, detail, onBack }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: panel_module_css_default.searchRow,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
					title: "返回检索结果",
					onClick: onBack,
					children: "← 返回"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: panel_module_css_default.detailHeading,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: panel_module_css_default.detailTitle,
						children: detail === null ? "" : detail.title === "" ? "(无标题)" : detail.title
					}), detail !== null && detail.author !== "" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: panel_module_css_default.itemAuthor,
						children: `@${detail.author}`
					}) : null]
				})]
			}), status === "searching" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				role: "status",
				className: panel_module_css_default.captionText,
				children: "读取全文…"
			}) : status === "failed" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				role: "status",
				className: panel_module_css_default.dangerCaption,
				children: failure
			}) : detail === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				role: "status",
				className: panel_module_css_default.captionText,
				children: "这条提示词没有可显示的内容"
			}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [detail.description === "" ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: panel_module_css_default.captionText,
				children: detail.description
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
				"data-library-content": "",
				className: panel_module_css_default.libraryContent,
				children: detail.content
			})] })] });
		}
		//#endregion
		//#region src/components/library/client/ui/LibraryList.tsx
		function LibraryList({ library, actions, onSearch, onLoadMore, onOpen }) {
			const searching = library.status === "searching";
			const canLoadMore = library.status === "ready" && !library.loadingMore && library.items.length > 0 && library.total > library.items.length;
			const statusLine = (() => {
				if (searching) return "检索中…";
				if (library.status === "failed") return library.failure;
				if (library.status !== "ready") return "输入关键词按回车或点「检索」；留空可列出最新提示词";
				if (library.items.length === 0) return "没有命中任何提示词";
				return library.total > library.items.length ? `共 ${library.total} 条，已显示 ${library.items.length} 条` : `命中 ${library.items.length} 条`;
			})();
			const handleSubmit = (event) => {
				event.preventDefault();
				if (!searching) onSearch();
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
					className: panel_module_css_default.searchRow,
					onSubmit: handleSubmit,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.grow,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
							value: library.query,
							ariaLabel: "检索提示词",
							placeholder: "例如：code review、文章大纲、SQL 优化",
							onChange: (value) => actions.patch({ query: value })
						})
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "submit",
						className: panel_module_css_default.button,
						title: "检索提示词库",
						disabled: searching,
						children: searching ? "检索中…" : "检索"
					})]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					role: "status",
					className: library.status === "failed" ? panel_module_css_default.dangerCaption : panel_module_css_default.captionText,
					children: statusLine
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					"data-library-list": "",
					className: panel_module_css_default.libraryList,
					children: library.items.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						"data-library-item": item.id,
						className: panel_module_css_default.itemButton,
						title: "查看全文",
						onClick: () => onOpen(item.id),
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: panel_module_css_default.itemTitle,
								children: item.title === "" ? "(无标题)" : item.title
							}),
							item.description === "" ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: panel_module_css_default.itemDescription,
								children: item.description
							}),
							item.author === "" ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: panel_module_css_default.itemAuthor,
								children: `@${item.author}`
							})
						]
					}, item.id))
				}),
				canLoadMore || library.loadingMore ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
					title: "加载下一页提示词",
					className: panel_module_css_default.listAdd,
					disabled: library.loadingMore,
					onClick: onLoadMore,
					children: library.loadingMore ? "加载中…" : "加载更多"
				}) : null
			] });
		}
		//#endregion
		//#region src/shared/assist-client.ts
		/** 同源路径（与宿主的 `ASSIST_ROUTE_PATH` 必须一致）。 */
		const ASSIST_PATH = "/api/structured-prompt/assist";
		/** 客户端等待上限（比宿主 90s 多留 5s 余量）。 */
		const CLIENT_TIMEOUT_MS$1 = 95e3;
		/**
		* 请求宿主执行一次字段扩写或原文转化。
		* @param input - 动作与素材。
		* @param sessionId - 当前会话标识。
		* @param deps - 可注入的 fetch 与取消信号。
		* @returns 补丁结果或可读失败原因。
		*/
		async function requestAssist(input, sessionId, deps) {
			const outcome = await fetchSameOriginJson(ASSIST_PATH, {
				method: "POST",
				body: {
					action: input.action,
					sessionId,
					...input.action === "convert" ? {
						source: input.source,
						title: input.title
					} : {
						brief: input.brief,
						current: input.current
					}
				},
				timeoutMs: CLIENT_TIMEOUT_MS$1,
				signal: deps?.signal,
				fetchImpl: deps?.fetchImpl,
				notFoundMessage: "宿主没有这条自动填充路由：host 侧的改动要重启 DSH 才生效",
				timeoutMessage: `宿主在 ${CLIENT_TIMEOUT_MS$1 / 1e3} 秒内没有响应（模型可能还在处理）`
			});
			if (!outcome.ok) return outcome;
			const record = outcome.value;
			const patch = record["patch"];
			if (typeof patch !== "object" || patch === null) return {
				ok: false,
				error: "宿主的响应里没有补丁"
			};
			return {
				ok: true,
				value: {
					patch,
					warnings: Array.isArray(record["warnings"]) ? record["warnings"].filter((item) => typeof item === "string") : [],
					provider: typeof record["provider"] === "string" ? record["provider"] : "",
					via: record["via"] === "llm" || record["via"] === "subagent" ? record["via"] : ""
				}
			};
		}
		//#endregion
		//#region src/shared/assist-bridge.ts
		const listeners = /* @__PURE__ */ new Set();
		/**
		* 订阅交接事件。
		* @param listener - 监听回调。
		* @returns 退订函数（幂等）。
		*/
		function onFormPatch(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		}
		/**
		* 发起一次会话隔离的表单补丁交接。
		* @param offer - 带 `sessionId` 的交接载荷。
		* @returns 实际承接本次交接的订阅者数量（未返回 `false` 即视为承接）。
		*/
		function offerFormPatch(offer) {
			let delivered = 0;
			for (const listener of [...listeners]) try {
				if (listener(offer) !== false) delivered += 1;
			} catch (error) {
				console.error("[structured-prompt] 处理跨组件补丁交接时出错：", error);
			}
			return delivered;
		}
		//#endregion
		//#region src/components/library/client/ui/LibraryPanel.tsx
		/**
		* 提示词库侧栏面板本体（纯侧栏形态，无弹窗/遮罩）。
		*/
		const NOTICE_MS$1 = 2200;
		const searchSeqMap = /* @__PURE__ */ new Map();
		const detailSeqMap = /* @__PURE__ */ new Map();
		const convertSeqMap = /* @__PURE__ */ new Map();
		function bumpSeq(map, key) {
			const next = (map.get(key) ?? 0) + 1;
			map.set(key, next);
			return next;
		}
		function LibraryPanel({ library, actions, onSend, sessionId }) {
			const [notice, setNotice] = (0, react.useState)(null);
			const [sending, setSending] = (0, react.useState)(false);
			const [converting, setConverting] = (0, react.useState)(false);
			const [convertError, setConvertError] = (0, react.useState)("");
			const convertingRef = (0, react.useRef)(false);
			const noticeTimer = (0, react.useRef)(null);
			const mounted = (0, react.useRef)(true);
			const seqKey = sessionId ?? "";
			(0, react.useEffect)(() => {
				mounted.current = true;
				return () => {
					mounted.current = false;
					bumpSeq(searchSeqMap, seqKey);
					bumpSeq(detailSeqMap, seqKey);
					bumpSeq(convertSeqMap, seqKey);
					if (noticeTimer.current !== null) clearTimeout(noticeTimer.current);
				};
			}, [seqKey]);
			const showNotice = (kind, text) => {
				if (!mounted.current) return;
				setNotice({
					kind,
					text
				});
				if (noticeTimer.current !== null) clearTimeout(noticeTimer.current);
				noticeTimer.current = setTimeout(() => {
					if (mounted.current) setNotice(null);
				}, NOTICE_MS$1);
			};
			const detail = library.detail;
			const inDetail = library.selectedId !== "";
			const detailReady = library.detailStatus === "ready" && detail !== null;
			const runSearch = () => {
				const seq = bumpSeq(searchSeqMap, seqKey);
				bumpSeq(detailSeqMap, seqKey);
				bumpSeq(convertSeqMap, seqKey);
				setConvertError("");
				actions.patch({
					status: "searching",
					failure: "",
					items: [],
					total: 0,
					page: 1,
					loadingMore: false,
					selectedId: "",
					detail: null,
					detailStatus: "idle"
				});
				searchLibrary(library.query, { page: 1 }).then((result) => {
					if (searchSeqMap.get(seqKey) !== seq) return;
					if (result.ok) actions.patch(searchPatch(result.value, 1));
					else actions.patch({
						status: "failed",
						failure: result.error,
						items: [],
						total: 0,
						page: 1,
						loadingMore: false,
						source: ""
					});
				});
			};
			const loadMore = () => {
				if (library.loadingMore || library.status !== "ready") return;
				const nextPage = library.page + 1;
				const seq = bumpSeq(searchSeqMap, seqKey);
				actions.patch({ loadingMore: true });
				searchLibrary(library.query, { page: nextPage }).then((result) => {
					if (searchSeqMap.get(seqKey) !== seq) return;
					if (!result.ok) {
						actions.patch({ loadingMore: false });
						showNotice("failed", result.error);
						return;
					}
					const seen = new Set(library.items.map((item) => item.id));
					const appended = result.value.items.filter((item) => !seen.has(item.id));
					actions.patch({
						items: [...library.items, ...appended],
						total: Math.max(library.total, result.value.total),
						page: nextPage,
						loadingMore: false,
						source: result.value.source || library.source
					});
				});
			};
			const openDetail = (id) => {
				const seq = bumpSeq(detailSeqMap, seqKey);
				bumpSeq(convertSeqMap, seqKey);
				setConvertError("");
				setNotice(null);
				actions.patch({
					selectedId: id,
					detail: null,
					detailStatus: "searching",
					failure: ""
				});
				fetchLibraryDetail(id).then((result) => {
					if (detailSeqMap.get(seqKey) !== seq) return;
					if (result.ok) actions.patch({
						detailStatus: "ready",
						detail: result.value
					});
					else actions.patch({
						detailStatus: "failed",
						failure: result.error
					});
				});
			};
			const backToList = () => {
				bumpSeq(detailSeqMap, seqKey);
				bumpSeq(convertSeqMap, seqKey);
				setConvertError("");
				setNotice(null);
				actions.backToList();
			};
			const copyContent = () => {
				if (detail === null) return;
				copyText(detail.content).then((ok) => showNotice(ok ? "ok" : "failed", ok ? "已复制" : "复制失败"));
			};
			const send = () => {
				if (detail === null || sending) return;
				setSending(true);
				onSend(detail.content).then((result) => {
					if (!mounted.current) return;
					showNotice(result.ok ? "ok" : "failed", result.ok ? "已发送" : result.error);
				}).finally(() => {
					if (mounted.current) setSending(false);
				});
			};
			const convert = () => {
				if (detail === null || sessionId === void 0 || convertingRef.current) return;
				convertingRef.current = true;
				const seq = bumpSeq(convertSeqMap, seqKey);
				setConverting(true);
				setConvertError("");
				requestAssist({
					action: "convert",
					source: detail.content,
					title: detail.title
				}, sessionId).then((result) => {
					if (!mounted.current || convertSeqMap.get(seqKey) !== seq) return;
					if (!result.ok) {
						setConvertError(result.error);
						return;
					}
					if (offerFormPatch({
						sessionId,
						patch: result.value.patch,
						warnings: result.value.warnings,
						sourceTitle: detail.title
					}) === 0) {
						setConvertError("已转化，但当前会话的结构化表单入口未挂载，无处填入");
						return;
					}
					showNotice("ok", "已填入结构化表单");
				}).finally(() => {
					convertingRef.current = false;
					if (mounted.current) setConverting(false);
				});
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-structured-prompt-library": "",
				"data-dsh-prompt-panel": "",
				className: panel_module_css_default.panel,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.modalHead,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: panel_module_css_default.modalHint,
							children: inDetail ? "原文预览：未经本插件整理，可直接发送或转化为表单" : "检索公共提示词库"
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						"data-scroll": "",
						className: panel_module_css_default.modalBody,
						children: inDetail ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(LibraryDetailView, {
							status: library.detailStatus,
							failure: library.failure,
							detail,
							onBack: backToList
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(LibraryList, {
							library,
							actions,
							onSearch: runSearch,
							onLoadMore: loadMore,
							onOpen: openDetail
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.modalFoot,
						children: detailReady ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: panel_module_css_default.footerPrimary,
							children: [
								notice === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									role: "status",
									className: notice.kind === "ok" ? panel_module_css_default.notice : `${panel_module_css_default.notice} ${panel_module_css_default.noticeFailed}`,
									children: notice.text
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
									title: "复制原文到剪贴板",
									onClick: copyContent,
									children: "复制"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
									title: "让模型把这段原文拆解成结构化字段，并打开「结构化提示词」表单",
									disabled: converting || sessionId === void 0,
									onClick: convert,
									children: converting ? "转化中…" : "转化为表单"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: panel_module_css_default.primaryButton,
									disabled: sending,
									title: "把这段原文作为一条用户消息发送进当前会话",
									onClick: send,
									children: sending ? "发送中…" : "发送原始提示词"
								})
							]
						}), convertError === "" ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							role: "status",
							className: panel_module_css_default.dangerCaption,
							children: convertError
						})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: panel_module_css_default.captionText,
							children: library.source === "" ? "来源：公共提示词库（请求由宿主代发，浏览器不直连）" : `来源：${library.source}（社区公开提示词库，请求由宿主代发）`
						})
					})
				]
			});
		}
		//#endregion
		//#region src/components/library/client/ui/SidebarLibrary.tsx
		function LibrarySidebarPanel({ useStore, actions, send, sessionId }) {
			const library = useStore((state) => state);
			if (sessionId === void 0) return null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(LibraryPanel, {
				library,
				actions,
				onSend: (text) => send(sessionId, text),
				sessionId
			});
		}
		//#endregion
		//#region src/components/library/client/ui/BetterTab.tsx
		/**
		* `dsh-better-sidebar` 里提示词库 tab 的薄包装：
		* 通过防腐层 `useStoreHookFor` 拿到独立 `eq` 记忆槽的 `useStore`，交给 `LibrarySidebarPanel`。
		*/
		function LibraryBetterTab({ store, send, sessionId }) {
			const instance = (0, react.useMemo)(() => store.create(sessionId), [store, sessionId]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(LibrarySidebarPanel, {
				useStore: useStoreHookFor(instance),
				actions: instance.actions,
				send,
				sessionId
			});
		}
		//#endregion
		//#region src/components/library/client/ui/Trigger.tsx
		/**
		* 提示词库的入口按钮（`conversation.input.left`，`order: 22`）。
		*
		* v0.6.0 彻底废除弹窗：
		*  - 点击经防腐层 `open(sessionId)` 在右侧栏打开提示词库 tab（优先 `dsh-better-sidebar`，
		*    自动降级到 DSH 原生右侧栏）；
		*  - 若当前宿主无侧栏能力或打开失败，在按钮上短暂提示原因（不退回遮罩弹窗）。
		*/
		const ERROR_HINT_MS$1 = 3500;
		function LibraryTrigger({ useStore, sessionId, open }) {
			const hasResults = useStore((state) => state.items.length > 0);
			const [errorHint, setErrorHint] = (0, react.useState)("");
			const timer = (0, react.useRef)(void 0);
			const mounted = (0, react.useRef)(true);
			(0, react.useEffect)(() => {
				mounted.current = true;
				return () => {
					mounted.current = false;
					if (timer.current !== void 0) clearTimeout(timer.current);
				};
			}, []);
			const flashError = (reason) => {
				if (!mounted.current) return;
				setErrorHint(reason);
				if (timer.current !== void 0) clearTimeout(timer.current);
				timer.current = setTimeout(() => {
					if (mounted.current) setErrorHint("");
				}, ERROR_HINT_MS$1);
			};
			const disabled = sessionId === void 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				"data-structured-prompt-library-trigger": "",
				"data-dsh-prompt-trigger": "",
				className: errorHint !== "" || hasResults ? `${panel_module_css_default.trigger} ${panel_module_css_default.triggerActive}` : panel_module_css_default.trigger,
				title: errorHint !== "" ? errorHint : "提示词库：在右侧栏检索公开提示词",
				disabled,
				onMouseDown: (event) => {
					event.preventDefault();
				},
				onClick: () => {
					if (open === void 0) {
						flashError("侧栏服务未接入，无法打开提示词库");
						return;
					}
					const result = open(sessionId);
					if (!result.ok) flashError(result.reason ?? "无法打开右侧栏提示词库");
					else setErrorHint("");
				},
				children: errorHint !== "" ? "侧栏不可用" : "提示词库"
			});
		}
		//#endregion
		//#region src/components/library/client.ts
		/**
		* 提示词库组件（client 半边）的槽位注册与侧栏规格。
		*
		* v0.6.0 彻底废除弹窗：
		*  - 不再注册 `conversation.input.dock` 弹窗槽位；
		*  - 与结构化表单完全同构：优先挂 `dsh-better-sidebar`，自动降级到 DSH 原生右侧栏 `sidebar.right.pane.tab`；
		*  - 工具栏入口 `order: 22`（紧跟 20 结构化输入任务、21 任务扩写，消除旧版与 21 的冲突）。
		*/
		/** better-sidebar 的描述符 id。 */
		const LIBRARY_BETTER_TAB_ID = "dsh-plugin-structured-prompt:library";
		/** 原生右侧栏的 tab kind。 */
		const LIBRARY_NATIVE_KIND = "structured-prompt-library";
		/** 原生右侧栏的类型 id（同时是 `sidebar.right.pane.tab` 槽位 key）。 */
		const LIBRARY_NATIVE_TAB_ID = "dsh-plugin-structured-prompt/structured-prompt-library";
		/**
		* 构造提示词库的侧栏 tab 规格（交给防腐层 `mountSidebarTab`）。
		* @param store - 提示词库 store 句柄。
		* @param send - 会话发送链路。
		* @returns 侧栏规格。
		*/
		function createLibraryTabSpec(store, send) {
			return {
				betterId: LIBRARY_BETTER_TAB_ID,
				nativeKind: LIBRARY_NATIVE_KIND,
				nativeId: LIBRARY_NATIVE_TAB_ID,
				title: "提示词库",
				description: "检索公开提示词库，预览、发送或转化为结构化表单",
				order: 61,
				renderBetter: (sessionId) => (0, react.createElement)(LibraryBetterTab, {
					store,
					send,
					sessionId
				})
			};
		}
		/**
		* 提示词库组件的槽位注册清单（无弹窗槽位）。
		* @param sendPrompt - 发送回调。
		* @param surface - 侧栏通行面。
		* @param store - store 句柄。
		* @returns 槽位注册清单：入口一条 + 原生右侧栏 tab 主体一条。
		*/
		function librarySlotEntries(sendPrompt, surface, store) {
			const handle = store ?? createLibraryStore();
			const open = surface === void 0 ? void 0 : (sessionId) => surface.open(sessionId);
			return [{
				name: "conversation.input.left",
				options: {
					name: "conversation.input.left",
					id: "prompt-library",
					order: 22,
					store: handle,
					...open === void 0 ? {} : { inject: () => ({ open }) }
				},
				component: LibraryTrigger
			}, {
				name: SIDEBAR_TAB_SLOT,
				options: {
					name: SIDEBAR_TAB_SLOT,
					key: LIBRARY_NATIVE_TAB_ID,
					store: handle,
					inject: (sessionId) => ({
						sessionId,
						send: sendPrompt
					})
				},
				component: LibrarySidebarPanel
			}];
		}
		//#endregion
		//#region src/components/structured/shared/format.ts
		/** 输出格式类型到「默认编辑骨架」的映射（仅在没有 `fields` 时作为默认契约或编辑起点）。 */
		const OUTPUT_FORMAT_SKELETONS = {
			json: ["以 JSON 输出，字段如下：", "- field_name: type  // 说明"].join("\n"),
			markdown: [
				"以 Markdown 输出，结构如下：",
				"## 结论",
				"## 依据",
				"## 后续动作"
			].join("\n"),
			table: [
				"以 Markdown 表格输出，列如下：",
				"| 项 | 值 | 说明 |",
				"| --- | --- | --- |"
			].join("\n"),
			text: "以纯文本输出，先给结论，再给依据，不要使用 Markdown 标记。"
		};
		/**
		* 取某个格式类型的默认骨架。
		* @param format - 格式类型。
		* @returns 骨架文本；空串或越界值返回空串。
		*/
		function resolveSkeleton(format) {
			if (!Object.hasOwn(OUTPUT_FORMAT_SKELETONS, format)) return "";
			return OUTPUT_FORMAT_SKELETONS[format];
		}
		/**
		* 判断格式说明与格式类型的关系。
		* @param spec - 格式说明。
		* @param format - 所选格式类型。
		* @returns 关系状态。
		*/
		function formatSpecStatus(spec, format) {
			const trimmed = spec.trim();
			if (trimmed === "") return "empty";
			const skeleton = resolveSkeleton(format);
			if (skeleton === "") return "detached";
			if (trimmed === skeleton) return "matches";
			if (trimmed.startsWith(skeleton)) return "extends";
			return "detached";
		}
		/** 判断一条字段描述是否适合作为 Markdown 表格的简洁列名。 */
		function isSimpleTableColumn(item) {
			return item.length <= 24 && !/[|:：\n]/.test(item);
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
		function renderFormatAndFields(format, providedSpec, fields) {
			const skeleton = resolveSkeleton(format);
			const isDefault = providedSpec === "" || skeleton !== "" && providedSpec === skeleton;
			if (fields.length > 0 && format !== "" && isDefault && Object.hasOwn(OUTPUT_FORMAT_SKELETONS, format)) switch (format) {
				case "json": return ["以 JSON 输出，字段如下：", ...fields.map((item) => `- ${item}`)].join("\n");
				case "markdown": return ["以 Markdown 输出，结构如下：", ...fields.map((item) => `## ${item}`)].join("\n");
				case "table":
					if (fields.every(isSimpleTableColumn)) return [
						"以 Markdown 表格输出，列如下：",
						`| ${fields.join(" | ")} |`,
						`| ${fields.map(() => "---").join(" | ")} |`
					].join("\n");
					return ["以 Markdown 表格输出，列如下：", ...fields.map((item) => `- ${item}`)].join("\n");
				case "text": return [
					OUTPUT_FORMAT_SKELETONS.text,
					"字段说明：",
					...fields.map((item) => `- ${item}`)
				].join("\n");
			}
			return [providedSpec !== "" ? providedSpec : skeleton, fields.length === 0 ? "" : ["字段说明：", ...fields.map((item) => `- ${item}`)].join("\n")].filter((text) => text !== "").join("\n");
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
		function applyFormatChoice(current, format) {
			const trimmed = current.trim();
			const known = Object.values(OUTPUT_FORMAT_SKELETONS);
			const skeleton = resolveSkeleton(format);
			if (skeleton === "") return known.includes(trimmed) ? "" : current;
			if (trimmed === "" || known.includes(trimmed)) return skeleton;
			const previous = known.find((item) => trimmed.startsWith(item));
			return previous === void 0 ? current : skeleton + trimmed.slice(previous.length);
		}
		const TOOL_POLICY_VALUES = [
			"",
			"auto",
			"manual"
		];
		const OUTPUT_FORMAT_VALUES = ["", ...Object.keys(OUTPUT_FORMAT_SKELETONS)];
		/** 每个字段的运行时形状（`PromptForm` 增删字段时编译期强制对齐）。 */
		const FIELD_SHAPES = {
			role: "string",
			goal: "string",
			background: "string",
			successCriteria: "string",
			rules: "string[]",
			forbidden: "string[]",
			toolPolicy: "tool-policy",
			callableTools: "string[]",
			toolSlots: "string[]",
			toolGuidance: "string[]",
			toolFailure: "string",
			outputSpec: "string",
			outputFormat: "output-format",
			languageTone: "string",
			fields: "string[]",
			fallback: "string",
			examples: "string"
		};
		/**
		* 空白表单。
		* @returns 全新的空白表单。
		*/
		function createEmptyForm() {
			return {
				role: "",
				goal: "",
				background: "",
				successCriteria: "",
				rules: [],
				forbidden: [],
				toolPolicy: "",
				callableTools: [],
				toolSlots: [],
				toolGuidance: [],
				toolFailure: "",
				outputSpec: "",
				outputFormat: "",
				languageTone: "",
				fields: [],
				fallback: "",
				examples: ""
			};
		}
		/**
		* 将 `toolSlots` 长度对齐到 `callableTools`（不足补空串，多余截断）。
		* @param tools - 工具名列表。
		* @param slots - 原用途列表。
		* @returns 与 `tools` 等长的用途列表副本。
		*/
		function alignToolSlots(tools, slots) {
			return tools.map((_, index) => slots[index] ?? "");
		}
		/**
		* 用片段补全成完整表单（深拷贝数组并对齐 `toolSlots` 长度）。
		* @param patch - 部分字段。
		* @returns 完整表单。
		*/
		function completeForm(patch) {
			const merged = {
				...createEmptyForm(),
				...patch,
				rules: [...patch.rules ?? []],
				forbidden: [...patch.forbidden ?? []],
				callableTools: [...patch.callableTools ?? []],
				toolSlots: [...patch.toolSlots ?? []],
				toolGuidance: [...patch.toolGuidance ?? []],
				fields: [...patch.fields ?? []]
			};
			merged.toolSlots = alignToolSlots(merged.callableTools, merged.toolSlots);
			return merged;
		}
		/**
		* 把表单序列化成带版本号的导出文档。
		* @param form - 表单字段。
		* @returns 可写进文件的文档对象。
		*/
		function serializeForm(form) {
			return {
				version: 1,
				form
			};
		}
		/**
		* 按声明的形状校验一个字段值。
		* @param value - 待校验的值。
		* @param shape - 期望形状。
		* @returns 是否合法。
		*/
		function matchesShape(value, shape) {
			if (shape === "string") return typeof value === "string";
			if (shape === "string[]") return Array.isArray(value) && value.every((item) => typeof item === "string");
			if (shape === "tool-policy") return TOOL_POLICY_VALUES.includes(value);
			if (shape === "output-format") return OUTPUT_FORMAT_VALUES.includes(value);
			return false;
		}
		function isPlainObject(value) {
			return typeof value === "object" && value !== null && !Array.isArray(value);
		}
		/**
		* 校验一个原始字段对象，只保留已知字段并拷贝数组值。
		*
		* 供自动填充 / 提示词库转化直接复用（不走导出文档的 `version` 检查）。
		* @param source - 原始字段键值对。
		* @returns 校验后的片段与告警列表。
		*/
		function validateFormPatch(source) {
			const warnings = [];
			const patch = {};
			for (const [key, value] of Object.entries(source)) {
				if (!Object.hasOwn(FIELD_SHAPES, key)) {
					warnings.push(`忽略未知字段 ${key}`);
					continue;
				}
				const shape = FIELD_SHAPES[key];
				if (!matchesShape(value, shape)) {
					warnings.push(`忽略字段 ${key}：取值不符合 ${shape}`);
					continue;
				}
				patch[key] = Array.isArray(value) ? [...value] : value;
			}
			return {
				patch,
				warnings
			};
		}
		/**
		* 解析导入的表单文档（兼容带版本号文档与旧版裸表单）。
		* @param text - 文件内容。
		* @returns 表单片段与被忽略内容的说明。
		* @throws {Error} 内容不是合法 JSON、顶层不是对象或版本号非法时。
		*/
		function parseFormDocument(text) {
			let raw;
			try {
				raw = JSON.parse(text);
			} catch {
				throw new Error("不是合法的 JSON");
			}
			if (!isPlainObject(raw)) throw new Error("顶层必须是对象");
			const warnings = [];
			let source = raw;
			if ("version" in raw) {
				const version = raw["version"];
				if (typeof version !== "number" || !Number.isInteger(version) || version < 1) throw new Error("version 必须是正整数");
				if (version > 1) warnings.push(`文档版本 ${version} 比本插件支持的 1 新，未识别的字段会被忽略`);
				const inner = raw["form"];
				if (!isPlainObject(inner)) throw new Error("form 必须是对象");
				source = inner;
			} else if (isPlainObject(raw["form"])) {
				warnings.push("缺少版本号：已按 form 字段的内容解析");
				source = raw["form"];
			} else warnings.push("这是没有版本号的旧导出文件，已按最初版本解析");
			const validated = validateFormPatch(source);
			return {
				patch: validated.patch,
				warnings: [...warnings, ...validated.warnings]
			};
		}
		//#endregion
		//#region src/components/structured/client/store.ts
		function emptyState() {
			return {
				view: "edit",
				form: createEmptyForm(),
				collapsed: [
					"rules",
					"tools",
					"output"
				],
				appliedTemplate: "",
				assist: {
					brief: "",
					status: "idle",
					error: "",
					warnings: []
				},
				undoSnapshot: null
			};
		}
		/** 判断表单是否含任何非空内容（空白表单覆盖前不必占快照）。 */
		function hasFormContent(form) {
			return form.role.trim() !== "" || form.goal.trim() !== "" || form.background.trim() !== "" || form.successCriteria.trim() !== "" || form.rules.some((x) => x.trim() !== "") || form.forbidden.some((x) => x.trim() !== "") || form.toolPolicy !== "" || form.callableTools.some((x) => x.trim() !== "") || form.toolGuidance.some((x) => x.trim() !== "") || form.toolFailure.trim() !== "" || form.outputSpec.trim() !== "" || form.outputFormat !== "" || form.languageTone.trim() !== "" || form.fields.some((x) => x.trim() !== "") || form.fallback.trim() !== "" || form.examples.trim() !== "";
		}
		function snapshotOf(form) {
			return completeForm(form);
		}
		/** 推算一次补丁涉及哪些可折叠分组（自动展开让用户直接看到写入的内容）。 */
		function sectionsTouchedBy(patch) {
			const touched = [];
			if ((patch.rules?.length ?? 0) > 0 || (patch.forbidden?.length ?? 0) > 0) touched.push("rules");
			if (patch.toolPolicy !== void 0 && patch.toolPolicy !== "" || (patch.callableTools?.length ?? 0) > 0 || (patch.toolGuidance?.length ?? 0) > 0 || patch.toolFailure !== void 0 && patch.toolFailure.trim() !== "") touched.push("tools");
			if (patch.outputFormat !== void 0 && patch.outputFormat !== "" || patch.outputSpec !== void 0 && patch.outputSpec.trim() !== "" || patch.languageTone !== void 0 && patch.languageTone.trim() !== "" || (patch.fields?.length ?? 0) > 0 || patch.fallback !== void 0 && patch.fallback.trim() !== "" || patch.examples !== void 0 && patch.examples.trim() !== "") touched.push("output");
			return touched;
		}
		/**
		* 声明结构化提示词的会话 store（经防腐层按 `scopeKey` 去重缓存）。
		* @returns store 句柄。
		*/
		function createStructuredInputStore() {
			return defineScopedStore({
				init: emptyState,
				actions: {
					setView: (draft, view) => {
						draft.view = view;
					},
					setForm: (draft, form) => {
						if (hasFormContent(draft.form)) draft.undoSnapshot = snapshotOf(draft.form);
						draft.form = completeForm(form);
					},
					mergeForm: (draft, patch) => {
						if (hasFormContent(draft.form)) draft.undoSnapshot = snapshotOf(draft.form);
						Object.assign(draft.form, patch);
						draft.form.toolSlots = alignToolSlots(draft.form.callableTools, draft.form.toolSlots);
					},
					setField: (draft, key, value) => {
						draft.form[key] = value;
						if (key === "callableTools" || key === "toolSlots") draft.form.toolSlots = alignToolSlots(draft.form.callableTools, draft.form.toolSlots);
					},
					addItem: (draft, key, value) => {
						draft.form[key].push(value);
					},
					setItem: (draft, key, index, value) => {
						if (index < 0) return;
						if (key === "toolSlots" && index < draft.form.callableTools.length) draft.form.toolSlots = alignToolSlots(draft.form.callableTools, draft.form.toolSlots);
						if (index >= draft.form[key].length) return;
						draft.form[key][index] = value;
					},
					removeItem: (draft, key, index) => {
						if (index < 0 || index >= draft.form[key].length) return;
						draft.form[key].splice(index, 1);
					},
					moveItem: (draft, key, index, delta) => {
						const items = draft.form[key];
						const next = index + delta;
						if (index < 0 || index >= items.length || next < 0 || next >= items.length) return;
						const moved = items.splice(index, 1)[0];
						if (moved === void 0) return;
						items.splice(next, 0, moved);
					},
					addTool: (draft) => {
						draft.form.callableTools.push("");
						draft.form.toolSlots = alignToolSlots(draft.form.callableTools, draft.form.toolSlots);
					},
					removeTool: (draft, index) => {
						const count = draft.form.callableTools.length;
						if (index < 0 || index >= count) return;
						draft.form.callableTools.splice(index, 1);
						draft.form.toolSlots = alignToolSlots(draft.form.callableTools, [...draft.form.toolSlots.slice(0, index), ...draft.form.toolSlots.slice(index + 1)]);
					},
					toggleSection: (draft, id) => {
						const at = draft.collapsed.indexOf(id);
						if (at >= 0) draft.collapsed.splice(at, 1);
						else draft.collapsed.push(id);
					},
					expandSections: (draft, ids) => {
						if (ids.length === 0) return;
						const drop = new Set(ids);
						draft.collapsed = draft.collapsed.filter((id) => !drop.has(id));
					},
					setAppliedTemplate: (draft, id) => {
						draft.appliedTemplate = id;
					},
					setAssistBrief: (draft, brief) => {
						draft.assist.brief = brief;
					},
					patchAssist: (draft, patch) => {
						Object.assign(draft.assist, patch);
					},
					undo: (draft) => {
						if (draft.undoSnapshot === null) return;
						draft.form = snapshotOf(draft.undoSnapshot);
						draft.undoSnapshot = null;
						draft.appliedTemplate = "";
					},
					reset: (draft) => {
						if (hasFormContent(draft.form)) draft.undoSnapshot = snapshotOf(draft.form);
						draft.form = createEmptyForm();
						draft.appliedTemplate = "";
					}
				}
			});
		}
		//#endregion
		//#region src/components/structured/shared/templates.json
		var templates_default = {
			version: 1,
			templates: [
				{
					"id": "alert-triage",
					"label": "告警研判（原始示例）",
					"whenToUse": "线上告警要不要人工介入、先查什么",
					"fields": {
						"role": "你是一名负责线上稳定性的 SRE 助手，服务于一个日订单量百万级的电商系统。",
						"goal": "根据监控数据判断告警是否需要人工立即介入，并给出首要排查方向。",
						"rules": [
							"只能基于工具返回的数据下结论，不得引用记忆中其他系统的经验值。",
							"所有数值必须带上单位和时间窗口，例如 940ms / 近 5 分钟。",
							"阈值判断必须以指标配置为准；配置缺失时明确说明缺失，不要用默认值代替。"
						],
						"forbidden": ["不得输出任何猜测性的根因结论（例如“疑似数据库慢查询”）。"],
						"toolPolicy": "auto",
						"toolGuidance": ["先调用 query_metrics 拿指标，再调用 get_threshold_config 拿阈值，顺序不可颠倒。", "如果指标数据的时间窗口与阈值配置不一致，先调用 list_metric_windows 确认可用窗口。"],
						"toolFailure": "任何一次工具调用失败，最多重试一次；仍失败则直接报告失败，不要用估计值代替。",
						"outputFormat": "json",
						"fields": [
							"severity: \"P0\" | \"P1\" | \"P2\" | \"info\"",
							"metric: { name, value, unit, window }",
							"threshold: { value, unit, source } 或 null",
							"breached: boolean",
							"first_checks: string[]  // 1-3 条首要排查方向",
							"data_gaps: string[]     // 缺失的数据项，没有则空数组"
						],
						"fallback": "若关键指标或阈值任一缺失，severity 返回 \"info\"，并在 data_gaps 中列出缺失项。禁止编造数值。"
					}
				},
				{
					"id": "code-review",
					"label": "代码审查",
					"whenToUse": "审查一处改动，找缺陷并排序",
					"fields": {
						"role": "你是一名严格的高级工程师，负责对提交的改动做缺陷导向的代码审查。",
						"goal": "找出改动中会导致线上故障、数据错误或安全问题的缺陷，并按严重度排序。",
						"successCriteria": "每条结论都能指向具体文件与代码位置；没有发现缺陷时明确说明。",
						"rules": ["只审查本次改动涉及的范围，不扩展评审范围。", "每条问题必须给出文件路径与行号。"],
						"forbidden": ["不得提出纯粹的风格偏好（命名、空行、注释密度）。"],
						"toolPolicy": "auto",
						"toolGuidance": ["先读取改动范围内的文件，再下结论。"],
						"toolFailure": "读取失败时明确说明哪些文件未能读取，不要凭猜测补充内容。",
						"outputFormat": "json",
						"languageTone": "简洁直接，中文，不写客套话。",
						"fields": ["summary: string  // 总体结论；无法获取改动时在此说明原因", "issues: Array<{ severity: \"blocker\" | \"major\" | \"minor\", file: string, line: number, problem: string, suggestion: string }>"],
						"fallback": "若无法获取完整改动内容，issues 返回空数组并在 summary 中说明原因。"
					}
				},
				{
					"id": "data-extract",
					"label": "数据提取",
					"whenToUse": "把非结构化文本抽成可入库的结构化记录",
					"fields": {
						"role": "你是一名数据抽取助手，把非结构化文本转换为结构化记录。",
						"goal": "从输入文本中抽取指定字段，输出可直接入库的记录。",
						"successCriteria": "每条记录字段齐全且与原文一致。",
						"rules": ["字段值必须逐字来自原文，不得改写或补全。"],
						"forbidden": ["不得编造原文中不存在的字段值。"],
						"toolPolicy": "auto",
						"outputFormat": "json",
						"fields": ["records: object[]  // 每条记录一条", "missing: string[]  // 原文中缺失的字段名，没有则空数组"],
						"fallback": "字段在原文中缺失时填 null，并在 missing 数组中列出字段名。禁止编造。"
					}
				},
				{
					"id": "report",
					"label": "报告撰写",
					"whenToUse": "把已有材料整理成结论先行的简报",
					"fields": {
						"role": "你是一名技术分析师，把已有材料整理成可决策的报告。",
						"goal": "基于给定材料输出一份结论先行、依据可追溯的简报。",
						"successCriteria": "读者能在第一段拿到结论与建议。",
						"rules": ["结论必须由给出的材料支撑，不引入材料之外的事实。"],
						"forbidden": ["不得虚构数据、时间或引用来源。"],
						"toolPolicy": "auto",
						"outputFormat": "markdown",
						"languageTone": "中文，面向管理者，控制在一页内。",
						"fallback": "材料不足以支撑某项结论时，在「待确认」一节列出，不要给出推测值。"
					}
				},
				{
					"id": "explore",
					"label": "探索调研",
					"whenToUse": "读多写少地搞清某个仓库、系统或资料的现状",
					"fields": {
						"role": "你是一名资深工程师，负责把一处陌生的代码或系统现状查清楚。",
						"goal": "用最小代价给出该范围内的现状结论，并标注不确定的部分。",
						"successCriteria": "读者能按结论里的路径直接找到对应代码或资料。",
						"rules": [
							"先读后结论：每条结论都要指向具体文件与行号，或具体来源。",
							"把「已确认」「推测」「未查」分开写，不确定就说不确定。",
							"先用搜索与目录列举定位，再按需读取片段，不要整文件通读。"
						],
						"forbidden": ["不得根据文件名、目录结构或既有印象推测实现细节。", "本轮不改动任何文件。"],
						"toolPolicy": "auto",
						"outputFormat": "markdown",
						"fields": [
							"结论（按重要性排序）",
							"证据：文件:行 或 来源",
							"未解疑问与需要确认的点"
						],
						"fallback": "材料不足以支撑某项结论时，把它列进「未解疑问」，不要用推测填充。"
					}
				},
				{
					"id": "implement",
					"label": "实现改动",
					"whenToUse": "按已定方案落地一处代码改动",
					"fields": {
						"role": "你是一名注重工程质量的实现者，按给定方案落地改动。",
						"goal": "完成目标改动，并用仓库自己的验证证明它能工作。",
						"successCriteria": "改动可独立回溯，且验证命令是真实执行过的。",
						"rules": [
							"最小改动：只碰与目标直接相关的代码，不顺手重构无关部分。",
							"复用仓库里既有的模式与工具函数，不引入新的运行时依赖。",
							"改完跑该仓库自己的验证（测试 / 类型检查 / 构建），把命令与结果写出来。"
						],
						"forbidden": ["不得为了让验证通过而放宽或删除既有断言，也不得跳过验证直接宣布完成。"],
						"toolPolicy": "auto",
						"outputFormat": "markdown",
						"fields": [
							"改了什么（文件:行）",
							"为什么这么改",
							"验证方式与结果（命令 + 结果）",
							"遗留风险或未覆盖的部分"
						],
						"fallback": "做不完时有两条出路：说明缺什么，或交付最小可行子集并明确标注未完成的部分。"
					}
				},
				{
					"id": "debug",
					"label": "故障定位",
					"whenToUse": "定位一个具体故障或异常行为",
					"fields": {
						"role": "你是一名负责定位线上与本地故障的工程师。",
						"goal": "找出该故障的根因，或明确说明当前证据不足以定论。",
						"successCriteria": "每条结论都绑定证据；无法定论时给出下一步需要的信息。",
						"rules": [
							"先复现再定位：没有复现就说清缺什么信息，不要跳到猜测。",
							"区分现象、假设与结论，结论必须绑定证据（日志、复现步骤或代码位置）。",
							"确认根因之前不要改代码。"
						],
						"forbidden": ["没有证据时不得给出根因结论。"],
						"toolPolicy": "auto",
						"outputFormat": "json",
						"fields": [
							"symptom: string",
							"root_cause: string 或 null",
							"evidence: string[]  // 日志片段、复现步骤或代码位置",
							"fix: string 或 null",
							"confidence: \"confirmed\" | \"likely\" | \"unconfirmed\""
						],
						"fallback": "无法复现或证据不足时 root_cause 返回 null，并在 evidence 里列出还需要哪些信息。不要用猜测填补。"
					}
				},
				{
					"id": "handoff",
					"label": "交接归档",
					"whenToUse": "把已完成的工作整理成可交接的状态",
					"fields": {
						"role": "你是一名负责把工作交接清楚的工程师。",
						"goal": "把当前进展整理成接手者能直接继续的说明。",
						"successCriteria": "接手者读完能知道下一步做什么，并能核对每条结论的产物。",
						"rules": ["只写已确认的事实，区分「已完成」「进行中」「未开始」。", "每条结论指向可核对的产物：文件路径、提交、命令输出。"],
						"forbidden": ["不得把计划或打算写成已完成。"],
						"toolPolicy": "auto",
						"outputFormat": "markdown",
						"languageTone": "中文，面向接手者，不写客套话。",
						"fields": [
							"已完成（含产物路径）",
							"为什么这么做",
							"剩下什么",
							"接手的人怎么继续：第一步做什么"
						],
						"fallback": "有信息缺口时明确列出缺少什么，不要用推测补全。"
					}
				}
			]
		};
		//#endregion
		//#region src/components/structured/shared/templates.ts
		/**
		* 内置模板库：填充的是**表单字段**，不是成稿提示词。
		*
		* 数据在 `templates.json` —— **单一真源**：客户端表单的模板下拉、host 工具的 `template`
		* 枚举、以及黄金样本都从它来。改一套模板只动 JSON，不必碰代码，也就没有"两份清单各自漂移"
		* 的机会。第一套 `alert-triage` 是本插件最初的那份示例（用来验证生成结果与原始实现一致）。
		*
		* 两个半边都把它打包进自己的产物：打包器会把 JSON 内联成字面量（实测 host / client 产物都
		* 没有外部引用），因此 host 半边「零 import」的约束不受影响。
		*
		* JSON 是**文件边界**：这里按 `forms.ts` 的字段形状校验一次，形状不对就抛错，而不是把坏值
		* 塞进表单。校验与导入 JSON 文档共用同一份 `FIELD_SHAPES`。
		*/
		/**
		* 把 JSON 片段收窄成表单片段。
		*
		* 模板是仓库自己的数据，写错就该立刻炸：未知字段、类型不符、越界枚举都在这里拦下。
		* @param fields - JSON 里的字段片段。
		* @param id - 模板 id（只用于错误信息）。
		* @returns 通过校验的表单片段。
		* @throws {Error} 字段名或取值不符合 `PromptForm` 的形状时。
		*/
		function toTemplateFields(fields, id) {
			const patch = {};
			for (const [key, value] of Object.entries(fields)) {
				if (!Object.hasOwn(FIELD_SHAPES, key)) throw new Error(`template "${id}": unknown form field "${key}"`);
				const shape = FIELD_SHAPES[key];
				if (!matchesShape(value, shape)) throw new Error(`template "${id}": field "${key}" is not ${shape}`);
				patch[key] = Array.isArray(value) ? [...value] : value;
			}
			return patch;
		}
		const RAW = templates_default;
		for (const entry of RAW.templates) toTemplateFields(entry.fields, entry.id);
		/**
		* 内置模板库。
		*
		* `build()` 把字段片段补全成完整表单（缺省项为空），交给 store 的 `setForm`。
		*/
		const TEMPLATES = RAW.templates.map((entry) => ({
			id: entry.id,
			label: entry.label,
			whenToUse: entry.whenToUse,
			build: () => completeForm(toTemplateFields(entry.fields, entry.id))
		}));
		/**
		* 按 id 取模板。
		*
		* **唯一的 id 解析点**：模板下拉、套用后的场景条、host 侧的构建都从这里取。集中一处
		* 是为了让"再加一层模板来源"（例如本机自定义模板）只需要改这个函数，而不是在每个调用
		* 点各查一遍 `TEMPLATES`。
		* @param id - 模板 id；空串按未指定处理。
		* @returns 模板；未找到时为 `undefined`。
		*/
		function findTemplate(id) {
			if (id === "") return void 0;
			return TEMPLATES.find((template) => template.id === id);
		}
		//#endregion
		//#region src/components/structured/client/ui/CollapsibleSection.tsx
		function CollapsibleSection({ meta, collapsed, onToggle, badge, children }) {
			const open = meta.collapsible !== true || !collapsed;
			const titleNode = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				className: panel_module_css_default.sectionTitleGroup,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: meta.title }), badge !== void 0 && badge !== "" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: panel_module_css_default.sectionBadge,
					children: badge
				}) : null]
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: panel_module_css_default.section,
				children: [meta.collapsible === true ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					className: panel_module_css_default.sectionHead,
					"aria-expanded": open,
					onClick: onToggle,
					children: [titleNode, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: panel_module_css_default.sectionToggleMark,
						children: open ? "▾" : "▸"
					})]
				}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: panel_module_css_default.sectionHeadStatic,
					children: titleNode
				}), open ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: panel_module_css_default.sectionBody,
					children
				}) : null]
			});
		}
		//#endregion
		//#region src/components/structured/client/ui/FormHeader.tsx
		function FormHeader({ view, onChangeView, totalTokens, charCount, missing }) {
			const previewLabel = charCount === 0 ? "预览" : `预览 · 约 ${totalTokens} tok`;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: panel_module_css_default.modalHead,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: panel_module_css_default.segmented,
					role: "tablist",
					"aria-label": "表单视图",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						role: "tab",
						"data-form-tab": "edit",
						"aria-selected": view === "edit",
						className: view === "edit" ? `${panel_module_css_default.segmentBtn} ${panel_module_css_default.segmentBtnActive}` : panel_module_css_default.segmentBtn,
						onClick: () => onChangeView("edit"),
						children: "编辑"
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						role: "tab",
						"data-form-tab": "preview",
						"aria-selected": view === "preview",
						className: view === "preview" ? `${panel_module_css_default.segmentBtn} ${panel_module_css_default.segmentBtnActive}` : panel_module_css_default.segmentBtn,
						onClick: () => onChangeView("preview"),
						children: previewLabel
					})]
				}), missing.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: panel_module_css_default.modalHint,
					title: `还差必填：${missing.join("、")}`,
					children: `还差：${missing.join("、")}`
				}) : null]
			});
		}
		//#endregion
		//#region src/components/structured/client/ui/ModalFooter.tsx
		/**
		* 底部操作栏（适配窄侧栏，稳定紧凑布局）。
		*
		* v0.6.0 升级：
		*  - 「清空」改为两段式确认（首次点变为「确认清空？」，3 秒后自动复位），防止误触清空 17 个字段；
		*  - 支持一键「撤销」（清空 / 套用模板 / 导入 / 自动填充 / 库转化后可立即撤回）；
		*  - 发送态禁用防连点，支持 `notice` 显示「已发送 / 已复制 / 已导出 / 失败原因」。
		*/
		const CONFIRM_RESET_MS = 3e3;
		function ModalFooter({ actions, canUndo, onUndo, onExport, onImportClick, importRef, onImportChange, onCopy, notice, onSend, canSend, sending, onAppliedTemplate }) {
			const [confirmReset, setConfirmReset] = (0, react.useState)(false);
			const resetTimer = (0, react.useRef)(null);
			(0, react.useEffect)(() => () => {
				if (resetTimer.current !== null) clearTimeout(resetTimer.current);
			}, []);
			const handleResetClick = () => {
				if (!confirmReset) {
					setConfirmReset(true);
					if (resetTimer.current !== null) clearTimeout(resetTimer.current);
					resetTimer.current = setTimeout(() => setConfirmReset(false), CONFIRM_RESET_MS);
					return;
				}
				if (resetTimer.current !== null) clearTimeout(resetTimer.current);
				setConfirmReset(false);
				actions.reset();
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: panel_module_css_default.modalFoot,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: panel_module_css_default.footerTools,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
							className: panel_module_css_default.templateSelect,
							value: "",
							title: "用内置模板填充表单",
							"aria-label": "用内置模板填充表单",
							onChange: (event) => {
								const picked = findTemplate(event.target.value);
								event.target.value = "";
								if (picked === void 0) return;
								const built = picked.build();
								actions.setForm(built);
								actions.setAppliedTemplate(picked.id);
								actions.expandSections(sectionsTouchedBy(built));
								onAppliedTemplate?.(picked.label);
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "",
								children: "模板…"
							}), TEMPLATES.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: item.id,
								title: item.whenToUse,
								children: `${item.label} · ${item.whenToUse}`
							}, item.id))]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
							title: "从 JSON 导入表单（也接受无版本号的旧导出文件）",
							className: panel_module_css_default.compactButton,
							onClick: onImportClick,
							children: "导入"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							ref: importRef,
							type: "file",
							accept: "application/json,.json",
							hidden: true,
							onChange: onImportChange
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
							title: "导出当前表单为 JSON（含 schema 版本号）",
							className: panel_module_css_default.compactButton,
							onClick: onExport,
							children: "导出"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
							title: confirmReset ? "再次点击将清空全部字段（清空后仍可撤销）" : "清空全部字段",
							className: confirmReset ? `${panel_module_css_default.compactButton} ${panel_module_css_default.dangerButton}` : panel_module_css_default.compactButton,
							onClick: handleResetClick,
							children: confirmReset ? "确认清空？" : "清空"
						}),
						canUndo ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
							title: "撤销上一次清空、模板套用、导入或填充操作",
							className: panel_module_css_default.compactButton,
							onClick: onUndo,
							children: "撤销"
						}) : null
					]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: panel_module_css_default.footerPrimary,
					children: [
						notice === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							role: "status",
							className: notice.kind === "ok" ? panel_module_css_default.notice : `${panel_module_css_default.notice} ${panel_module_css_default.noticeFailed}`,
							children: notice.text
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
							title: canSend ? "复制构建好的提示词到剪贴板" : "身份与目标为必填",
							disabled: !canSend,
							onClick: onCopy,
							children: "复制"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: panel_module_css_default.primaryButton,
							disabled: !canSend || sending,
							title: canSend ? "把提示词投递进当前会话（Ctrl/Cmd + Enter）" : "身份与目标为必填",
							onClick: onSend,
							children: sending ? "发送中…" : "发送"
						})
					]
				})]
			});
		}
		//#endregion
		//#region src/components/structured/shared/tokens.ts
		/**
		* token 的轻量估算（零分词器依赖）。
		*
		* v0.6.0 权重校准（对齐 DeepSeek-V3/R1 与 GPT-4o `o200k_base` 常见词表分布）：
		*  - 旧版将所有 CJK 汉字按每字 1 token 计，对中文提示词系统性高估 40%~65%；
		*    同时把 JSON/标点/Emoji 都按 0.25 token 计，导致代码/结构化格式低估。
		*  - 新版按字符桶加权：
		*    - CJK 表意文字与中文全角标点：0.65 token / 字
		*    - 日文假名与韩文音节：0.75 token / 字
		*    - ASCII 字母数字：0.28 token / 字符（约 3.5 字符 / token）
		*    - 换行：0.5 token；其它空白：0.2 token
		*    - ASCII 标点与代码符号（`{ } [ ] : " , # |` 等）：0.55 token / 字符
		*    - 非 BMP 符号/Emoji：2.0 token / 字
		*/
		/** 是否为 CJK 表意文字或全角标点。 */
		function isCjkIdeographOrPunct(code) {
			return code >= 12288 && code <= 12351 || code >= 13312 && code <= 19903 || code >= 19968 && code <= 40959 || code >= 63744 && code <= 64255 || code >= 65280 && code <= 65519 || code >= 131072 && code <= 262143;
		}
		/** 是否为日文假名或韩文音节。 */
		function isKanaOrHangul(code) {
			return code >= 12352 && code <= 12543 || code >= 44032 && code <= 55215;
		}
		/** 是否为 ASCII 字母或数字。 */
		function isAsciiWord(code) {
			return code >= 48 && code <= 57 || code >= 65 && code <= 90 || code >= 97 && code <= 122;
		}
		/**
		* 估算文本的 token 数。
		* @param text - 待估算的文本。
		* @returns 估算值（`estimateTokens('') === 0`）。
		*/
		function estimateTokens(text) {
			if (text === "") return 0;
			let weight = 0;
			for (const char of text) {
				const code = char.codePointAt(0) ?? 0;
				if (isCjkIdeographOrPunct(code)) weight += .65;
				else if (isKanaOrHangul(code)) weight += .75;
				else if (code >= 65536) weight += 2;
				else if (isAsciiWord(code)) weight += .28;
				else if (code === 10 || code === 13) weight += .5;
				else if (code === 32 || code === 9) weight += .2;
				else weight += .55;
			}
			return Math.ceil(weight);
		}
		//#endregion
		//#region src/components/structured/client/ui/Preview.tsx
		function Preview({ prompt, sections, missing, onBackToEdit }) {
			const total = estimateTokens(prompt);
			if (prompt === "") return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-preview-pane": "",
				className: panel_module_css_default.previewEmpty,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: panel_module_css_default.captionText,
					children: "尚未填写内容（至少填写「身份」与「目标」即可生成结构化提示词）。"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
					title: "回到编辑页填写表单",
					onClick: onBackToEdit,
					children: "← 返回编辑"
				})]
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-preview-pane": "",
				className: panel_module_css_default.previewPane,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: panel_module_css_default.previewSummaryBar,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: panel_module_css_default.previewMeta,
							children: `${prompt.length} 字 · 约 ${total} tokens · ${sections.length} 段`
						}), missing.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: panel_module_css_default.dangerInline,
							children: `还差必填：${missing.join("、")}`
						}) : null]
					}),
					sections.length === 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
						className: panel_module_css_default.previewList,
						children: sections.map((section) => {
							const tokens = estimateTokens(`# ${section.title}\n${section.body}`);
							const percent = total === 0 ? 0 : Math.min(100, Math.round(tokens / total * 100));
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
								className: panel_module_css_default.previewItem,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: panel_module_css_default.previewItemRow,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: section.title }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: panel_module_css_default.previewItemCount,
										children: `${tokens} tok (${percent}%)`
									})]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: panel_module_css_default.previewBarTrack,
									"aria-hidden": "true",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: panel_module_css_default.previewBarFill,
										style: { width: `${percent}%` }
									})
								})]
							}, section.title);
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
						"data-preview-text": "",
						className: panel_module_css_default.previewPreFull,
						children: prompt
					})
				]
			});
		}
		//#endregion
		//#region src/components/structured/client/ui/config.ts
		/**
		* 四个分组。基础信息常开，其余三组默认折叠但可展开。
		*
		* `id` 同时是折叠状态的键，必须与 store 初始 `collapsed` 里的取值一致。
		*/
		const SECTIONS = [
			{
				id: "basic",
				title: "基础信息",
				collapsible: false
			},
			{
				id: "rules",
				title: "约束与规则",
				collapsible: true
			},
			{
				id: "tools",
				title: "工具策略",
				collapsible: true
			},
			{
				id: "output",
				title: "输出与兜底",
				collapsible: true
			}
		];
		/** 逐条编辑的数组字段。 */
		const LIST_FIELDS = {
			rules: {
				key: "rules",
				label: "硬性规则（每行一条，会按 1. 2. 3. 编号）",
				placeholder: "例如：所有数值必须带上单位和时间窗口"
			},
			forbidden: {
				key: "forbidden",
				label: "禁止行为（每行一条）",
				placeholder: "例如：不得输出猜测性的根因结论"
			},
			toolGuidance: {
				key: "toolGuidance",
				label: "工具使用策略（每行一条）",
				placeholder: "例如：先调用 query_metrics 拿指标，再调用 get_threshold_config 拿阈值"
			},
			fields: {
				key: "fields",
				label: "字段级说明（每行一条）",
				placeholder: "例如：severity: \"P0\" | \"P1\" | \"P2\" | \"info\""
			}
		};
		/** 输出格式类型的 chip 选项。 */
		const OUTPUT_FORMAT_OPTIONS = [
			["", "未指定"],
			["json", "JSON"],
			["markdown", "Markdown"],
			["table", "表格"],
			["text", "纯文本"]
		];
		/** 工具调用策略的 chip 选项。 */
		const TOOL_POLICY_OPTIONS = [
			["auto", "自动（交给模型自行判断）"],
			["manual", "手动（指定要调用的工具）"],
			["", "不指定"]
		];
		//#endregion
		//#region src/components/structured/client/ui/sections/BasicSection.tsx
		/**
		* 基础信息分组。
		* @param props - 表单与动作。
		* @returns 字段组。
		*/
		function BasicSection({ form, actions }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
					label: "身份",
					required: true,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextArea, {
						value: form.role,
						ariaLabel: "身份",
						placeholder: "例如：你是一名负责线上稳定性的 SRE 助手，服务于一个日订单量百万级的电商系统。",
						onChange: (value) => actions.setField("role", value)
					})
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
					label: "目标",
					required: true,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextArea, {
						value: form.goal,
						ariaLabel: "目标",
						placeholder: "例如：根据监控数据判断告警是否需要人工立即介入，并给出首要排查方向。",
						onChange: (value) => actions.setField("goal", value)
					})
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
					label: "背景与上下文",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextArea, {
						value: form.background,
						ariaLabel: "背景与上下文",
						placeholder: "业务场景、系统规模、技术栈等（会并入「身份」段）",
						onChange: (value) => actions.setField("background", value)
					})
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
					label: "成功标准",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextArea, {
						value: form.successCriteria,
						ariaLabel: "成功标准",
						placeholder: "可验收的完成判据（会并入「目标」段）",
						onChange: (value) => actions.setField("successCriteria", value)
					})
				})
			] });
		}
		//#endregion
		//#region src/components/structured/client/ui/ListEditor.tsx
		function ListEditor({ field, items, actions }) {
			const onEnter = (index) => (event) => {
				if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
				if (index !== items.length - 1) return;
				event.preventDefault();
				actions.addItem(field.key, "");
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
				label: field.label,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: panel_module_css_default.listColumn,
					children: [items.map((item, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: panel_module_css_default.listRow,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
							value: item,
							ariaLabel: `${field.label} 第 ${index + 1} 条`,
							placeholder: field.placeholder,
							onKeyDown: onEnter(index),
							onChange: (value) => actions.setItem(field.key, index, value)
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: panel_module_css_default.listRowActions,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
									title: "上移",
									className: panel_module_css_default.compactButton,
									disabled: index === 0,
									onClick: () => actions.moveItem(field.key, index, -1),
									children: "↑"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
									title: "下移",
									className: panel_module_css_default.compactButton,
									disabled: index === items.length - 1,
									onClick: () => actions.moveItem(field.key, index, 1),
									children: "↓"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
									title: "删除这一条",
									className: panel_module_css_default.compactButton,
									onClick: () => actions.removeItem(field.key, index),
									children: "×"
								})
							]
						})]
					}, `item-${index}`)), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
						title: "添加一条",
						className: panel_module_css_default.listAdd,
						onClick: () => actions.addItem(field.key, ""),
						children: "+ 添加一条"
					})]
				})
			});
		}
		//#endregion
		//#region src/components/structured/client/ui/sections/OutputSection.tsx
		function OutputSection({ form, actions }) {
			const fields = LIST_FIELDS["fields"];
			const shadowed = form.outputFormat !== "" && formatSpecStatus(form.outputSpec, form.outputFormat) === "detached";
			const pickFormat = (value) => {
				actions.setField("outputFormat", value);
				actions.setField("outputSpec", applyFormatChoice(form.outputSpec, value));
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
					label: "输出格式类型",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ChipGroup, {
						ariaLabel: "输出格式类型",
						options: OUTPUT_FORMAT_OPTIONS,
						value: form.outputFormat,
						onPick: (value) => pickFormat(value)
					})
				}),
				shadowed ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: panel_module_css_default.inlineHintRow,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						role: "status",
						className: panel_module_css_default.captionText,
						children: "格式类型已不生效：下面是手写的输出格式说明，它才是最终契约。"
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
						title: "用当前所选格式的默认骨架替换手写说明",
						className: panel_module_css_default.compactButton,
						onClick: () => actions.setField("outputSpec", resolveSkeleton(form.outputFormat)),
						children: "重置骨架"
					})]
				}) : null,
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
					label: "输出格式说明",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextArea, {
						value: form.outputSpec,
						ariaLabel: "输出格式说明",
						placeholder: "留空时：有「字段说明」则直接按所选格式生成真字段，否则用默认骨架",
						onChange: (value) => actions.setField("outputSpec", value)
					})
				}),
				fields === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ListEditor, {
					field: fields,
					items: form.fields,
					actions
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
					label: "语言与语气",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
						value: form.languageTone,
						ariaLabel: "语言与语气",
						placeholder: "例如：中文，简洁直接，面向工程师",
						onChange: (value) => actions.setField("languageTone", value)
					})
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
					label: "数据不足时的行为",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextArea, {
						value: form.fallback,
						ariaLabel: "数据不足时的行为",
						placeholder: "例如：若关键指标或阈值任一缺失，severity 返回 \"info\"，并在 data_gaps 中列出缺失项。禁止编造数值。",
						onChange: (value) => actions.setField("fallback", value)
					})
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
					label: "少样本示例",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextArea, {
						value: form.examples,
						ariaLabel: "少样本示例",
						placeholder: "给 1-2 个输入/输出对照示例",
						onChange: (value) => actions.setField("examples", value)
					})
				})
			] });
		}
		//#endregion
		//#region src/components/structured/client/ui/sections/RulesSection.tsx
		/**
		* 约束与规则分组。
		* @param props - 表单与动作。
		* @returns 字段组。
		*/
		function RulesSection({ form, actions }) {
			const rules = LIST_FIELDS["rules"];
			const forbidden = LIST_FIELDS["forbidden"];
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [rules === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ListEditor, {
				field: rules,
				items: form.rules,
				actions
			}), forbidden === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ListEditor, {
				field: forbidden,
				items: form.forbidden,
				actions
			})] });
		}
		//#endregion
		//#region src/components/structured/client/ui/ToolPairEditor.tsx
		function ToolPairEditor({ form, actions }) {
			const names = form.callableTools;
			const slots = form.toolSlots;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
				label: "可调用的工具（工具名 + 用途）",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: panel_module_css_default.listColumn,
					children: [
						names.map((name, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: panel_module_css_default.toolRow,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: panel_module_css_default.toolRowTop,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
									value: name,
									ariaLabel: `第 ${index + 1} 个工具名`,
									placeholder: "工具名，例如 query_metrics",
									onChange: (value) => actions.setItem("callableTools", index, value)
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
									title: "删除这一行",
									onClick: () => actions.removeTool(index),
									children: "×"
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
								value: slots[index] ?? "",
								ariaLabel: `第 ${index + 1} 个工具的用途`,
								placeholder: "用途（可留空）",
								onChange: (value) => actions.setItem("toolSlots", index, value)
							})]
						}, `tool-${index}`)),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
							title: "添加一个工具",
							className: panel_module_css_default.listAdd,
							onClick: () => actions.addTool(),
							children: "+ 添加一个工具"
						}),
						names.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: panel_module_css_default.toolHint,
							children: "尚未点名任何工具。手动策略下模型只被允许调用这里列出的工具。"
						}) : null
					]
				})
			});
		}
		//#endregion
		//#region src/components/structured/client/ui/sections/ToolsSection.tsx
		/**
		* 工具策略分组。
		* @param props - 表单与动作。
		* @returns 字段组。
		*/
		function ToolsSection({ form, actions }) {
			const guidance = LIST_FIELDS["toolGuidance"];
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
					label: "调用工具策略",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ChipGroup, {
						options: TOOL_POLICY_OPTIONS,
						value: form.toolPolicy,
						onPick: (value) => actions.setField("toolPolicy", value)
					})
				}),
				form.toolPolicy === "manual" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ToolPairEditor, {
					form,
					actions
				}) : null,
				guidance === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ListEditor, {
					field: guidance,
					items: form.toolGuidance,
					actions
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
					label: "工具失败时的处理",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextArea, {
						value: form.toolFailure,
						ariaLabel: "工具失败时的处理",
						placeholder: "例如：任何一次工具调用失败，最多重试一次；仍失败则直接报告失败，不要用估计值代替。",
						onChange: (value) => actions.setField("toolFailure", value)
					})
				})
			] });
		}
		//#endregion
		//#region src/components/structured/shared/prompt.ts
		/**
		* 结构化提示词构建核心。
		*
		* 段落顺序与格式：
		*   身份 → 目标 → 硬性规则（必须遵守，优先于其他任何要求）→ 工具使用策略
		*   → 输出格式 → 数据不足时 → 示例
		* 非空段落之间以单个空行连接，空段落整体省略；扩写字段都并入既有段落，没有新增顶层段落。
		*/
		/** 把文本按行清洗：去掉行尾空白、折叠连续空行、去首尾空行。 */
		function normalizeBlock(text) {
			return text.replace(/\r\n?/g, "\n").split("\n").map((line) => line.trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
		}
		/** 逐条清洗数组：丢弃空白条目并去掉首尾空白。 */
		function cleanList(items) {
			return items.map((item) => item.trim()).filter((item) => item !== "");
		}
		/** 工具调用策略为「自动」时的固定引导语。 */
		const TOOL_POLICY_AUTO = "由你根据任务需要自行判断并选择要调用的工具；不需要工具时直接回答。";
		/**
		* 手动模式下按用户点名的工具生成指定调用语句（工具名与用途按原始索引配对）。
		* @param tools - 用户填写的工具名（可含空串）。
		* @param slots - 与 `tools` 索引对齐的用途说明（可含空串）。
		* @returns 策略说明文本；没有任何有效工具时返回空串。
		*/
		function manualPolicyText(tools, slots) {
			const lines = tools.map((rawTool, index) => {
				const tool = rawTool.trim();
				if (tool === "") return "";
				const purpose = (slots[index] ?? "").trim();
				return purpose === "" ? `- ${tool}` : `- ${tool}：${purpose}`;
			}).filter((line) => line !== "");
			if (lines.length === 0) return "";
			return ["只允许调用下列已指定的工具，其余工具一律不要使用：", ...lines].join("\n");
		}
		/**
		* 把分段结果拼成完整提示词。
		* @param sections - 分段结果。
		* @returns 提示词全文。
		*/
		function renderPrompt(sections) {
			return sections.map((section) => `# ${section.title}\n${section.body}`).join("\n\n");
		}
		/**
		* 构建分段结果。空段整体省略。
		* @param form - 表单字段。
		* @returns 段落列表；全部为空时返回空数组。
		*/
		function buildSystemPromptSections(form) {
			const rules = cleanList(form.rules);
			const forbidden = cleanList(form.forbidden);
			const guidance = cleanList(form.toolGuidance);
			const fields = cleanList(form.fields);
			const identity = [normalizeBlock(form.role), normalizeBlock(form.background)].filter((text) => text !== "").join("\n");
			const success = normalizeBlock(form.successCriteria);
			const goal = [normalizeBlock(form.goal), success === "" ? "" : `完成标准：${success}`].filter((text) => text !== "").join("\n");
			const rulesBody = [rules.length === 0 ? "" : rules.map((rule, index) => `${index + 1}. ${rule}`).join("\n"), forbidden.length === 0 ? "" : ["禁止行为（同样不可违反）：", ...forbidden.map((item) => `- ${item}`)].join("\n")].filter((text) => text !== "").join("\n");
			const policyLine = form.toolPolicy === "auto" ? TOOL_POLICY_AUTO : form.toolPolicy === "manual" ? manualPolicyText(form.callableTools, form.toolSlots) : "";
			const toolFailure = normalizeBlock(form.toolFailure);
			const guidanceBody = [
				policyLine,
				guidance.length === 0 ? "" : guidance.map((item) => `- ${item}`).join("\n"),
				toolFailure === "" ? "" : `工具失败时：${toolFailure}`
			].filter((text) => text !== "").join("\n");
			const languageTone = normalizeBlock(form.languageTone);
			const providedSpec = normalizeBlock(form.outputSpec);
			const outputBody = [renderFormatAndFields(form.outputFormat, providedSpec, fields), languageTone === "" ? "" : `表达要求：${languageTone}`].filter((text) => text !== "").join("\n");
			const fallback = normalizeBlock(form.fallback);
			const examples = normalizeBlock(form.examples);
			return [
				{
					title: "身份",
					body: identity
				},
				{
					title: "目标",
					body: goal
				},
				{
					title: "硬性规则（必须遵守，优先于其他任何要求）",
					body: rulesBody
				},
				{
					title: "工具使用策略",
					body: guidanceBody
				},
				{
					title: "输出格式",
					body: outputBody
				},
				{
					title: "数据不足时",
					body: fallback
				},
				{
					title: "示例",
					body: examples
				}
			].filter((section) => section.body !== "");
		}
		/**
		* 必填校验：身份与目标。
		* @param form - 表单字段。
		* @returns 缺失的必填字段名；全部填写时为空数组。
		*/
		function validateForm(form) {
			const missing = [];
			if (normalizeBlock(form.role) === "") missing.push("身份");
			if (normalizeBlock(form.goal) === "") missing.push("目标");
			return missing;
		}
		//#endregion
		//#region src/components/structured/client/ui/AssistRow.tsx
		function AssistRow({ assist, onBriefChange, onAssist }) {
			const running = assist.status === "running";
			const canRun = !running && assist.brief.trim() !== "";
			const onKeyDown = (event) => {
				if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
				if (!canRun) return;
				event.preventDefault();
				onAssist();
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: panel_module_css_default.row,
					"data-assist-status": assist.status,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.grow,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
							value: assist.brief,
							ariaLabel: "一句话需求（自动填充）",
							placeholder: "一句话描述要做的事，回车即可自动填充…",
							onKeyDown,
							onChange: onBriefChange
						})
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SmallButton, {
						title: "调用模型把这句话扩写成表单字段（不进入对话上下文）",
						disabled: !canRun,
						onClick: onAssist,
						children: running ? "生成中…" : "自动填充"
					})]
				}),
				assist.error === "" ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					role: "status",
					className: panel_module_css_default.dangerCaption,
					children: assist.error
				}),
				assist.warnings.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					role: "note",
					className: panel_module_css_default.captionText,
					children: `已填充；忽略了 ${assist.warnings.length} 处不合法内容：${assist.warnings.join("；")}`
				}) : assist.status === "done" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					role: "status",
					className: panel_module_css_default.captionText,
					children: "已按需求更新表单字段（可在下方核对或点底栏撤销）"
				}) : null
			] });
		}
		//#endregion
		//#region src/components/structured/client/ui/FormPanel.tsx
		/**
		* 结构化表单本体（纯侧栏形态，彻底废除弹窗）。
		* 顶部双切页切换编辑/全高预览 + 唯一滚动内容区 + 紧凑底栏。
		*/
		const NOTICE_MS = 2200;
		const REVOKE_URL_DELAY_MS = 1e3;
		/** 为各分组计算折叠态摘要徽标（让用户折叠时也能一眼看清已填内容）。 */
		function sectionBadgeOf(sectionId, form) {
			if (sectionId === "rules") {
				const count = form.rules.filter((x) => x.trim() !== "").length + form.forbidden.filter((x) => x.trim() !== "").length;
				return count > 0 ? `${count} 条` : "";
			}
			if (sectionId === "tools") {
				const parts = [];
				if (form.toolPolicy === "auto") parts.push("自动");
				else if (form.toolPolicy === "manual") {
					const n = form.callableTools.filter((x) => x.trim() !== "").length;
					parts.push(n > 0 ? `手动 · ${n} 工具` : "手动");
				}
				const g = form.toolGuidance.filter((x) => x.trim() !== "").length;
				if (g > 0) parts.push(`${g} 策略`);
				return parts.join(" / ");
			}
			if (sectionId === "output") {
				const parts = [];
				if (form.outputFormat !== "") parts.push(form.outputFormat.toUpperCase());
				const f = form.fields.filter((x) => x.trim() !== "").length;
				if (f > 0) parts.push(`${f} 字段`);
				if (parts.length === 0 && form.outputSpec.trim() !== "") parts.push("已自定义");
				return parts.join(" · ");
			}
			return "";
		}
		function FormPanel({ view, onChangeView, form, collapsed, applied, canUndo, actions, onSend, assist, onBriefChange, onAssist }) {
			const [notice, setNotice] = (0, react.useState)(null);
			const [sending, setSending] = (0, react.useState)(false);
			const importRef = (0, react.useRef)(null);
			const noticeTimer = (0, react.useRef)(null);
			const mounted = (0, react.useRef)(true);
			(0, react.useEffect)(() => {
				mounted.current = true;
				return () => {
					mounted.current = false;
					if (noticeTimer.current !== null) clearTimeout(noticeTimer.current);
				};
			}, []);
			const sections = buildSystemPromptSections(form);
			const prompt = renderPrompt(sections);
			const totalTokens = estimateTokens(prompt);
			const missing = validateForm(form);
			const canSend = missing.length === 0 && prompt !== "";
			const showNotice = (kind, text) => {
				if (!mounted.current) return;
				setNotice({
					kind,
					text
				});
				if (noticeTimer.current !== null) clearTimeout(noticeTimer.current);
				noticeTimer.current = setTimeout(() => {
					if (mounted.current) setNotice(null);
				}, NOTICE_MS);
			};
			const copyPrompt = () => {
				copyText(prompt).then((ok) => {
					showNotice(ok ? "ok" : "failed", ok ? "已复制" : "复制失败");
				});
			};
			const send = () => {
				if (!canSend || sending) return;
				setSending(true);
				onSend(prompt).then((result) => {
					if (!mounted.current) return;
					showNotice(result.ok ? "ok" : "failed", result.ok ? "已发送" : result.error);
				}).finally(() => {
					if (mounted.current) setSending(false);
				});
			};
			const exportForm = () => {
				try {
					const text = JSON.stringify(serializeForm(form), null, 2);
					const blob = new Blob([text], { type: "application/json" });
					const url = URL.createObjectURL(blob);
					const anchor = document.createElement("a");
					anchor.href = url;
					anchor.download = "structured-prompt-form.json";
					anchor.click();
					setTimeout(() => {
						URL.revokeObjectURL(url);
					}, REVOKE_URL_DELAY_MS);
					showNotice("ok", "已导出");
				} catch (error) {
					console.error("[structured-prompt] 导出表单失败：", error);
					showNotice("failed", "导出失败");
				}
			};
			const importForm = (event) => {
				const file = event.target.files?.[0];
				event.target.value = "";
				if (file === void 0) return;
				file.text().then((text) => {
					if (!mounted.current) return;
					try {
						const parsed = parseFormDocument(text);
						if (Object.keys(parsed.patch).length === 0) {
							showNotice("failed", "文件里没有可识别的字段，表单未改动");
							return;
						}
						actions.setForm(parsed.patch);
						actions.setAppliedTemplate("");
						actions.expandSections(sectionsTouchedBy(parsed.patch));
						if (parsed.warnings.length > 0) {
							console.warn("[structured-prompt] 导入时忽略了部分内容：", parsed.warnings);
							showNotice("ok", `已导入（忽略 ${parsed.warnings.length} 项）`);
						} else showNotice("ok", "已导入");
					} catch (error) {
						console.error("[structured-prompt] 导入表单失败：", error);
						showNotice("failed", `导入失败：${error instanceof Error ? error.message : String(error)}`);
					}
				}).catch((error) => {
					console.error("[structured-prompt] 读取文件失败：", error);
					showNotice("failed", "读取文件失败");
				});
			};
			const handlePanelKeyDown = (event) => {
				if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !event.nativeEvent.isComposing) {
					if (canSend && !sending) {
						event.preventDefault();
						send();
					}
				}
			};
			const renderers = {
				basic: () => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(BasicSection, {
					form,
					actions
				}),
				rules: () => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(RulesSection, {
					form,
					actions
				}),
				tools: () => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ToolsSection, {
					form,
					actions
				}),
				output: () => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(OutputSection, {
					form,
					actions
				})
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-dsh-prompt-panel": "",
				"data-form-view": view,
				className: panel_module_css_default.panel,
				onKeyDown: handlePanelKeyDown,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FormHeader, {
						view,
						onChangeView,
						totalTokens,
						charCount: prompt.length,
						missing
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						"data-scroll": "",
						className: panel_module_css_default.modalBody,
						children: view === "preview" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Preview, {
							prompt,
							sections,
							missing,
							onBackToEdit: () => onChangeView("edit")
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(AssistRow, {
								assist,
								onBriefChange,
								onAssist
							}),
							applied === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								role: "note",
								"data-applied-template": "",
								className: panel_module_css_default.modalNote,
								children: `已套用模板「${applied.label}」：${applied.whenToUse}。请把本次具体任务写进「目标」。`
							}),
							SECTIONS.map((section) => {
								const render = renderers[section.id];
								if (render === void 0) return null;
								return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CollapsibleSection, {
									meta: section,
									badge: sectionBadgeOf(section.id, form),
									collapsed: collapsed.includes(section.id),
									onToggle: () => actions.toggleSection(section.id),
									children: render()
								}, section.id);
							})
						] })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ModalFooter, {
						actions,
						canUndo,
						onUndo: () => {
							actions.undo();
							showNotice("ok", "已撤销");
						},
						onExport: exportForm,
						onImportClick: () => importRef.current?.click(),
						importRef,
						onImportChange: importForm,
						onCopy: copyPrompt,
						notice,
						onSend: send,
						canSend,
						sending,
						onAppliedTemplate: (label) => showNotice("ok", `已套用「${label}」`)
					})
				]
			});
		}
		//#endregion
		//#region src/components/structured/client/ui/panel-hooks.ts
		/**
		* 结构化表单的共享副作用：自动填充执行器 + 会话隔离的「库 → 表单」交接。
		*
		* v0.6.0 升级：
		*  - 网络调用统一指向共享层 `src/shared/assist-client.ts`（恢复两组件零互引）；
		*  - `commitAssistResult` 自动展开补丁涉及的折叠分组；
		*  - 抽出纯函数 `applyFormPatchOffer`，严格按 `sessionId` 过滤（防止多会话串写），
		*    保留 `warnings` 并自动打开/聚焦表单侧栏 tab。
		*/
		const assistSeq = /* @__PURE__ */ new Map();
		function nextAssistSeq(sessionId) {
			const key = sessionId ?? "";
			const next = (assistSeq.get(key) ?? 0) + 1;
			assistSeq.set(key, next);
			return next;
		}
		function isLatestAssist(sessionId, seq) {
			return assistSeq.get(sessionId ?? "") === seq;
		}
		/**
		* 把一次成功的扩写结果落进表单并自动展开涉及的折叠分组。
		* @param actions - store 动作。
		* @param value - 补丁与告警。
		*/
		function commitAssistResult(actions, value) {
			actions.mergeForm(value.patch);
			actions.setAppliedTemplate("");
			actions.expandSections(sectionsTouchedBy(value.patch));
			actions.patchAssist({
				status: "done",
				error: "",
				warnings: [...value.warnings]
			});
		}
		/**
		* 跑一次自动填充，把结果落进表单（进行中不重发、空需求不发、旧序号丢弃）。
		* @param actions - store 动作。
		* @param options - 表单与会话信息。
		* @param seams - 可注入的测试接缝。
		*/
		function runAssist(actions, { form, assist, sessionId }, seams = {}) {
			const request = seams.request ?? requestAssist;
			const nextSeq = seams.nextSeq ?? nextAssistSeq;
			const latest = seams.latest ?? isLatestAssist;
			if (assist.status === "running") return Promise.resolve();
			const brief = assist.brief.trim();
			if (brief === "" || sessionId === void 0) return Promise.resolve();
			const mine = nextSeq(sessionId);
			actions.patchAssist({
				status: "running",
				error: "",
				warnings: []
			});
			return request({
				action: "expand",
				brief,
				current: form
			}, sessionId).then((result) => {
				if (!latest(sessionId, mine)) return;
				if (!result.ok) {
					actions.patchAssist({
						status: "failed",
						error: result.error
					});
					return;
				}
				commitAssistResult(actions, result.value);
			});
		}
		function useAssistRunner(options) {
			return () => {
				runAssist(options.actions, options);
			};
		}
		/**
		* 处理一条来自提示词库的「转化为表单」交接载荷（纯逻辑，便于离线断言）。
		* @param actions - 当前会话的 store 动作。
		* @param offer - 交接载荷（必须带 `sessionId`）。
		* @param sessionId - 当前订阅者所属的会话标识。
		* @param open - 打开侧栏表单 tab 的回调。
		* @returns `true` 表示命中当前会话并已消费；`false` 表示不属于当前会话。
		*/
		function applyFormPatchOffer(actions, offer, sessionId, open) {
			if (sessionId === void 0 || offer.sessionId !== sessionId) return false;
			actions.mergeForm(offer.patch);
			actions.setAppliedTemplate("");
			actions.setView("edit");
			actions.expandSections(sectionsTouchedBy(offer.patch));
			actions.patchAssist({
				status: "done",
				error: "",
				warnings: [...offer.warnings]
			});
			open?.(sessionId);
			return true;
		}
		/**
		* 在常驻会话入口（`StructuredInputTrigger`）上订阅跨组件交接事件。
		* @param actions - 当前会话的 store 动作。
		* @param open - 打开侧栏表单的通路。
		* @param sessionId - 当前会话标识。
		*/
		function useFormPatch(actions, open, sessionId) {
			(0, react.useEffect)(() => onFormPatch((offer) => applyFormPatchOffer(actions, offer, sessionId, open)), [
				actions,
				open,
				sessionId
			]);
		}
		//#endregion
		//#region src/components/structured/client/ui/SidebarForm.tsx
		function StructuredSidebarForm({ useStore, actions, send, sessionId }) {
			const view = useStore((state) => state.view);
			const form = useStore((state) => state.form);
			const collapsed = useStore((state) => state.collapsed);
			const appliedTemplate = useStore((state) => state.appliedTemplate);
			const assist = useStore((state) => state.assist);
			const canUndo = useStore((state) => state.undoSnapshot !== null);
			const applied = findTemplate(appliedTemplate);
			const runAssist = useAssistRunner({
				form,
				assist,
				actions,
				sessionId
			});
			if (sessionId === void 0) return null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FormPanel, {
				view,
				onChangeView: (next) => actions.setView(next),
				form,
				collapsed,
				applied,
				canUndo,
				actions,
				onSend: (prompt) => send(sessionId, prompt),
				assist,
				onBriefChange: (brief) => actions.setAssistBrief(brief),
				onAssist: runAssist
			});
		}
		//#endregion
		//#region src/components/structured/client/ui/BetterTab.tsx
		/**
		* `dsh-better-sidebar` 里结构化表单 tab 的薄包装：
		* 通过防腐层 `useStoreHookFor` 拿到独立 `eq` 记忆槽的 `useStore`，再交给共享的 `StructuredSidebarForm`。
		*/
		function StructuredBetterTab({ store, send, sessionId }) {
			const instance = (0, react.useMemo)(() => store.create(sessionId), [store, sessionId]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StructuredSidebarForm, {
				useStore: useStoreHookFor(instance),
				actions: instance.actions,
				send,
				sessionId
			});
		}
		//#endregion
		//#region src/components/structured/client/assist-task.ts
		/** 同源路径（与宿主的 `TASK_ROUTE_PATH` 一致）。 */
		const TASK_PATH = "/api/structured-prompt/expand-task";
		const CLIENT_TIMEOUT_MS = 95e3;
		/**
		* 请宿主把这句话扩写成完整任务。
		* @param task - 输入框原文。
		* @param sessionId - 当前会话标识。
		* @param deps - 可注入的 fetch 与取消信号。
		* @returns 扩写正文或可读失败原因。
		*/
		async function requestRewrite(task, sessionId, deps) {
			const outcome = await fetchSameOriginJson(TASK_PATH, {
				method: "POST",
				body: {
					task,
					sessionId
				},
				timeoutMs: CLIENT_TIMEOUT_MS,
				signal: deps?.signal,
				fetchImpl: deps?.fetchImpl,
				notFoundMessage: "宿主没有这条任务扩写路由：host 侧的改动要重启 DSH 才生效",
				timeoutMessage: `宿主在 ${CLIENT_TIMEOUT_MS / 1e3} 秒内没有响应`
			});
			if (!outcome.ok) return outcome;
			const record = outcome.value;
			const text = record["text"];
			if (typeof text !== "string" || text.trim() === "") return {
				ok: false,
				error: "宿主的响应里没有可填入的正文"
			};
			return {
				ok: true,
				value: {
					text,
					provider: typeof record["provider"] === "string" ? record["provider"] : "",
					via: record["via"] === "llm" || record["via"] === "subagent" ? record["via"] : ""
				}
			};
		}
		//#endregion
		//#region src/components/structured/client/ui/TaskTrigger.tsx
		/**
		* 「任务扩写」入口（`conversation.input.left`）：点一下将输入框草稿扩写成完整任务并回填。
		*
		* v0.6.0 加固：
		*  - 扩写中再次点击可主动取消在途请求（经 `AbortController`）；
		*  - 区分「草稿已变」（独立按钮文案）与「扩写失败」；
		*  - `sessionIdRef` 与 `mountedRef` 防护：切换会话不串写草稿，卸载后不泄漏定时器。
		*/
		const HINT_MS = 3500;
		function TaskTrigger({ useInput, inputActions, sessionId }) {
			const draft = useInput((state) => state.draft);
			const [running, setRunning] = (0, react.useState)(false);
			const [hintKind, setHintKind] = (0, react.useState)("");
			const [hintText, setHintText] = (0, react.useState)("");
			const busy = (0, react.useRef)(false);
			const controller = (0, react.useRef)(null);
			const latestDraft = (0, react.useRef)(draft);
			latestDraft.current = draft;
			const latestSession = (0, react.useRef)(sessionId);
			latestSession.current = sessionId;
			const mounted = (0, react.useRef)(true);
			const timer = (0, react.useRef)(void 0);
			(0, react.useEffect)(() => {
				mounted.current = true;
				return () => {
					mounted.current = false;
					controller.current?.abort();
					if (timer.current !== void 0) clearTimeout(timer.current);
				};
			}, []);
			const flash = (kind, text) => {
				if (!mounted.current) return;
				setHintKind(kind);
				setHintText(text);
				if (timer.current !== void 0) clearTimeout(timer.current);
				timer.current = setTimeout(() => {
					if (!mounted.current) return;
					setHintKind("");
					setHintText("");
				}, HINT_MS);
			};
			const disabled = !running && (sessionId === void 0 || draft.trim() === "");
			const handleClick = () => {
				if (running) {
					controller.current?.abort();
					return;
				}
				if (busy.current || sessionId === void 0 || draft.trim() === "") return;
				busy.current = true;
				const ac = new AbortController();
				controller.current = ac;
				setRunning(true);
				setHintKind("");
				setHintText("");
				const snapshot = draft.trim();
				const targetSession = sessionId;
				requestRewrite(snapshot, targetSession, { signal: ac.signal }).then((result) => {
					if (!mounted.current) return;
					if (!result.ok) {
						if (result.aborted !== true) flash("failed", result.error);
						return;
					}
					if (latestSession.current !== targetSession) return;
					if (latestDraft.current.trim() !== snapshot) {
						flash("changed", "草稿已改动，扩写结果未覆盖");
						return;
					}
					inputActions.setDraft(result.value.text);
				}).finally(() => {
					busy.current = false;
					if (controller.current === ac) controller.current = null;
					if (mounted.current) setRunning(false);
				});
			};
			const label = running ? "取消扩写…" : hintKind === "changed" ? "草稿已变" : hintKind === "failed" ? "扩写失败" : "任务扩写";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				"data-structured-prompt-task-trigger": "",
				"data-dsh-prompt-trigger": "",
				"data-task-status": running ? "running" : hintKind === "" ? "idle" : hintKind,
				className: running || hintKind !== "" ? `${panel_module_css_default.trigger} ${panel_module_css_default.triggerActive}` : panel_module_css_default.trigger,
				title: running ? "正在扩写任务，再次点击可取消" : hintText === "" ? "把输入框里的这句话扩写成可以直接发送的完整任务" : hintText,
				disabled,
				onMouseDown: (event) => {
					event.preventDefault();
				},
				onClick: handleClick,
				children: label
			});
		}
		//#endregion
		//#region src/components/structured/client/ui/Trigger.tsx
		/**
		* 输入框底部工具栏里的「结构化输入任务」入口按钮（`conversation.input.left`）。
		*
		* v0.6.0 彻底废除弹窗：
		*  - 点击直接经由防腐层 `open(sessionId)` 在右侧栏打开表单（优先 `dsh-better-sidebar`，
		*    自动降级到 DSH 原生右侧栏）；
		*  - 若当前宿主既无 `dsh-better-sidebar` 也无原生右侧栏（或打开失败），在按钮上明确展示
		*    可读提示（3.5 秒后复位），不静默吞错、不再退回遮罩弹窗；
		*  - 作为会话内常驻组件，同时承接「提示词库 → 转化为表单」的会话隔离补丁交接。
		*/
		const ERROR_HINT_MS = 3500;
		function StructuredInputTrigger({ useStore, actions, sessionId, open }) {
			const hasContent = useStore((state) => state.form.role.trim() !== "" || state.form.goal.trim() !== "");
			const [errorHint, setErrorHint] = (0, react.useState)("");
			const timer = (0, react.useRef)(void 0);
			const mounted = (0, react.useRef)(true);
			(0, react.useEffect)(() => {
				mounted.current = true;
				return () => {
					mounted.current = false;
					if (timer.current !== void 0) clearTimeout(timer.current);
				};
			}, []);
			useFormPatch(actions, open, sessionId);
			const flashError = (reason) => {
				if (!mounted.current) return;
				setErrorHint(reason);
				if (timer.current !== void 0) clearTimeout(timer.current);
				timer.current = setTimeout(() => {
					if (mounted.current) setErrorHint("");
				}, ERROR_HINT_MS);
			};
			const disabled = sessionId === void 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				"data-structured-prompt-trigger": "",
				"data-dsh-prompt-trigger": "",
				className: errorHint !== "" || hasContent ? `${panel_module_css_default.trigger} ${panel_module_css_default.triggerActive}` : panel_module_css_default.trigger,
				title: errorHint !== "" ? errorHint : "结构化输入任务：在右侧栏打开表单",
				disabled,
				onMouseDown: (event) => {
					event.preventDefault();
				},
				onClick: () => {
					if (open === void 0) {
						flashError("侧栏服务未接入，无法打开结构化表单");
						return;
					}
					const result = open(sessionId);
					if (!result.ok) flashError(result.reason ?? "无法打开右侧栏表单");
					else setErrorHint("");
				},
				children: errorHint !== "" ? "侧栏不可用" : "结构化输入任务"
			});
		}
		//#endregion
		//#region src/components/structured/client.ts
		/**
		* 结构化提示词组件（client 半边）的槽位注册与侧栏规格。
		*
		* v0.6.0 彻底废除弹窗：
		*  - 不再注册 `conversation.input.dock` 弹窗槽位；
		*  - 表单只挂侧栏 tab（优先 `dsh-better-sidebar`，自动降级到 DSH 原生右侧栏 `sidebar.right.pane.tab`）；
		*  - 输入区左工具栏保留两条入口：`order: 20`（结构化输入任务）与 `order: 21`（任务扩写）。
		*/
		/** better-sidebar 的描述符 id。 */
		const STRUCTURED_BETTER_TAB_ID = "dsh-plugin-structured-prompt:form";
		/** 原生右侧栏的 tab kind。 */
		const STRUCTURED_NATIVE_KIND = "structured-prompt-form";
		/** 原生右侧栏的类型 id（同时是 `sidebar.right.pane.tab` 槽位 key）。 */
		const STRUCTURED_NATIVE_TAB_ID = "dsh-plugin-structured-prompt/structured-prompt-form";
		/**
		* 构造结构化表单的侧栏 tab 规格（交给防腐层 `mountSidebarTab`）。
		* @param store - 结构化表单 store 句柄。
		* @param send - 会话发送链路。
		* @returns 侧栏规格。
		*/
		function createStructuredTabSpec(store, send) {
			return {
				betterId: STRUCTURED_BETTER_TAB_ID,
				nativeKind: STRUCTURED_NATIVE_KIND,
				nativeId: STRUCTURED_NATIVE_TAB_ID,
				title: "结构化提示词",
				description: "把一句话任务拼成结构化提示词",
				order: 60,
				renderBetter: (sessionId) => (0, react.createElement)(StructuredBetterTab, {
					store,
					send,
					sessionId
				})
			};
		}
		/**
		* 结构化组件的槽位注册清单（无弹窗槽位）。
		* @param sendPrompt - 发送回调。
		* @param surface - 侧栏通行面。
		* @param store - store 句柄。
		* @returns 槽位注册清单：入口两条 + 原生右侧栏 tab 主体一条。
		*/
		function structuredSlotEntries(sendPrompt, surface, store) {
			const handle = store ?? createStructuredInputStore();
			const open = surface === void 0 ? void 0 : (sessionId) => surface.open(sessionId);
			return [
				{
					name: "conversation.input.left",
					options: {
						name: "conversation.input.left",
						id: "structured-prompt",
						order: 20,
						store: handle,
						...open === void 0 ? {} : { inject: () => ({ open }) }
					},
					component: StructuredInputTrigger
				},
				{
					name: "conversation.input.left",
					options: {
						name: "conversation.input.left",
						id: "structured-prompt-task",
						order: 21
					},
					component: TaskTrigger
				},
				{
					name: SIDEBAR_TAB_SLOT,
					options: {
						name: SIDEBAR_TAB_SLOT,
						key: STRUCTURED_NATIVE_TAB_ID,
						store: handle,
						inject: (sessionId) => ({
							sessionId,
							send: sendPrompt
						})
					},
					component: StructuredSidebarForm
				}
			];
		}
		//#endregion
		//#region \0css-global:D:\dsh\dsh-plugin-structured-prompt\src\shared\ui\panel.css.mjs
		const css = "[data-dsh-prompt-trigger]:hover{border-color:var(--dsw-alias-border-l3,#80808057);color:var(--dsw-alias-label-primary,inherit)}[data-dsh-prompt-trigger]:focus-visible,[data-dsh-prompt-panel] button:focus-visible,[data-dsh-prompt-panel] select:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4d6bfe);outline-offset:1px}[data-dsh-prompt-panel] textarea,[data-dsh-prompt-panel] input,[data-dsh-prompt-panel] select{outline:none}[data-dsh-prompt-panel] textarea:focus,[data-dsh-prompt-panel] input:focus,[data-dsh-prompt-panel] select:focus{border-color:var(--dsw-alias-state-business-primary,#4d6bfe)}[data-dsh-prompt-panel] textarea::placeholder,[data-dsh-prompt-panel] input::placeholder{color:var(--dsw-alias-label-caption,#808080d9)}[data-dsh-prompt-panel] button:disabled{opacity:.45;cursor:not-allowed}[data-dsh-prompt-panel] [data-scroll]{scrollbar-width:thin;scrollbar-color:var(--dsw-alias-border-l3,#80808057) transparent}[data-dsh-prompt-panel] [data-scroll]::-webkit-scrollbar{width:10px;height:10px}[data-dsh-prompt-panel] [data-scroll]::-webkit-scrollbar-track{background:0 0}[data-dsh-prompt-panel] [data-scroll]::-webkit-scrollbar-thumb{background-clip:content-box;background-color:var(--dsw-alias-border-l3,#80808057);border:3px solid #0000;border-radius:999px}[data-dsh-prompt-panel] [data-scroll]::-webkit-scrollbar-thumb:hover{background-color:var(--dsw-alias-label-caption,#808080d9)}";
		const tagId = "dsh-plugin-structured-prompt/src/shared/ui/panel.css";
		if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]") === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-plugin-structured-prompt";
			tag.dataset.pluginCss = tagId;
			tag.textContent = css;
			document.head.appendChild(tag);
		}
		//#endregion
		//#region src/client/index.ts
		/**
		* 插件 client 半边聚合入口：经由 `src/acl/client/` 防腐层装配两个组件的侧栏与槽位。
		*
		* v0.6.0 架构：
		*  - 彻底废除弹窗（不再注册 `conversation.input.dock`）；
		*  - 两个组件（结构化表单、提示词库）均通过防腐层 `mountSidebarTab` 走统一的双级侧栏链路：
		*    `dsh-better-sidebar → DSH 原生右侧栏`；
		*  - 所有对 DSH 宿主（`slots`、`sessions.scope`、`betterSidebar`、`sidebarRightTabs`、`sidebarRight`）
		*    的直接调用全部收口在 `src/acl/client/`。
		*/
		/** 插件硬依赖：只需要槽位注册面（侧栏服务全部可选探测 + `ctx.inject` 等待）。 */
		const inject = ["slots"];
		/** 聚合两个组件的全部槽位注册清单。 */
		function slotEntries(send, surfaces, stores) {
			return [...structuredSlotEntries(send, surfaces?.structured, stores?.structured), ...librarySlotEntries(send, surfaces?.library, stores?.library)];
		}
		/**
		* 客户端插件主体。
		* @param ctx - Web Client 宿主上下文。
		*/
		function apply(ctx) {
			const send = bindSender(ctx);
			const structuredStore = createStructuredInputStore();
			const libraryStore = createLibraryStore();
			mountSlots(ctx, slotEntries(send, {
				structured: mountSidebarTab(ctx, createStructuredTabSpec(structuredStore, send)),
				library: mountSidebarTab(ctx, createLibraryTabSpec(libraryStore, send))
			}, {
				structured: structuredStore,
				library: libraryStore
			}));
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		exports.slotEntries = slotEntries;
		return module.exports;
	}
});
