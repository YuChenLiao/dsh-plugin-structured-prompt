//#region src/acl/host/runtime.ts
/**
* 安全从单个上下文读取服务（吞掉未挂载抛错）。
* @param ctx - 宿主上下文。
* @param name - 服务名。
* @returns 服务实例；缺失或读取抛错时返回 `undefined`。
*/
function getService(ctx, name) {
	if (ctx === void 0 || ctx === null || typeof ctx.get !== "function") return void 0;
	try {
		const value = ctx.get(name);
		return value === void 0 || value === null ? void 0 : value;
	} catch {
		return;
	}
}
/**
* 构造同源 JSON 响应（带 `no-store`，避免浏览器或中间层缓存动态接口）。
* @param body - 响应载荷。
* @param status - HTTP 状态码。
* @returns Fetch Response。
*/
function jsonResponse(body, status) {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"content-type": "application/json; charset=utf-8",
			"cache-control": "no-store"
		}
	});
}
/**
* 在同一次 `ctx.inject(['connection'], ...)` 中挂载一组同源 HTTP 路由。
*
* 统一处理：
*  - 缺 `ctx.inject` 或 `scoped.effect` 时记录日志并跳过（绝不留下无法回收的孤立路由）；
*  - 使用 `register.call(fetchFace, ...)` 保留 `this`；
*  - POST 路由默认声明 `requestBody: 'buffered'`；
*  - 外层 `try/catch` 兜底，防止未捕获异常泄出裸 500。
* @param ctx - 宿主外层上下文。
* @param specs - 路由规格列表。
*/
function mountFetchRoutes(ctx, specs) {
	if (specs.length === 0) return;
	if (typeof ctx.inject !== "function") {
		console.warn(`[structured-prompt] 无可用的 ctx.inject，跳过路由注册：${specs.map((s) => s.path).join(", ")}`);
		return;
	}
	ctx.inject(["connection"], (scoped) => {
		const fetchFace = getService(scoped, "connection")?.fetch;
		const register = fetchFace?.register;
		if (fetchFace === void 0 || typeof register !== "function") return;
		if (typeof scoped.effect !== "function") {
			console.warn(`[structured-prompt] 作用域缺少 effect 面，跳过路由注册：${specs.map((s) => s.path).join(", ")}`);
			return;
		}
		for (const spec of specs) {
			const requestBody = spec.requestBody ?? (spec.methods.includes("POST") ? "buffered" : "stream");
			const route = {
				path: spec.path,
				methods: [...spec.methods],
				requestBody,
				async fetch(request) {
					try {
						return await spec.handle(request, [scoped, ctx]);
					} catch (error) {
						const message = error instanceof Error ? error.message : String(error);
						console.error(`[structured-prompt] 路由异常（${spec.path}）：`, error);
						return jsonResponse({ error: `宿主处理请求时发生内部错误：${message}` }, 500);
					}
				}
			};
			scoped.effect(() => register.call(fetchFace, route), spec.label);
		}
	});
}
//#endregion
//#region src/components/library/shared/library.ts
/** 上游基础地址的默认值；装载行的 `config.libraryBaseUrl` 可覆盖它（自托管）。 */
const DEFAULT_LIBRARY_BASE_URL = "https://prompts.chat";
/** 上游请求超时（毫秒）。 */
const LIBRARY_TIMEOUT_MS = 8e3;
/**
* 把条数夹到上游可接受的范围。
* @param raw - 调用方给的条数；`undefined` 或非有限数用默认值。
* @returns 1..{@link LIBRARY_MAX_LIMIT} 之间的整数。
*/
function clampLimit(raw) {
	if (raw === void 0 || !Number.isFinite(raw)) return 10;
	const rounded = Math.trunc(raw);
	if (rounded < 1) return 1;
	return rounded > 30 ? 30 : rounded;
}
/**
* 规范化查询词：折叠空白并截断。
* @param raw - 原始查询词。
* @returns 规范化后的查询词；全是空白时为空串。
*/
function normalizeQuery(raw) {
	const collapsed = raw.replace(/\s+/g, " ").trim();
	return collapsed.length > 120 ? collapsed.slice(0, 120) : collapsed;
}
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
* 把上游的列表响应映射成检索结果。
*
* 逐条过滤而不是整份拒绝：上游里混进一条形状不对的记录，不该让整次检索失败。
* @param raw - 上游响应体。
* @returns 检索结果；形状完全不符时给出空结果。
*/
function mapSearchResponse(raw) {
	if (typeof raw !== "object" || raw === null) return {
		items: [],
		total: 0,
		source: ""
	};
	const record = raw;
	return {
		items: (Array.isArray(record["prompts"]) ? record["prompts"] : []).map(mapItem).filter((item) => item !== void 0),
		total: typeof record["total"] === "number" && Number.isFinite(record["total"]) ? record["total"] : 0,
		source: text(record["source"])
	};
}
//#endregion
//#region src/components/library/host/library-upstream.ts
/**
* 提示词库路由用到的上游请求与响应工具。
*
* v0.6.0 加固：
*  - `jsonBody` 区分客户端中止（499）、超时（504）、响应体超限（502）与非 JSON（502）；
*  - 复用防腐层 `jsonResponse`。
*/
/** 单次上游响应体最大允许字节数（2 MB），防止恶意或异常上游撑爆内存。 */
const MAX_UPSTREAM_BYTES = 2 * 1024 * 1024;
/**
* 带超时地请求上游（不转发浏览器头，禁用重定向）。
* @param url - 上游地址。
* @param fetchImpl - 请求实现。
* @param signal - 浏览器请求取消信号。
* @returns 结局。
*/
async function requestUpstream(url, fetchImpl, signal) {
	const timeoutSignal = AbortSignal.timeout(LIBRARY_TIMEOUT_MS);
	try {
		return {
			ok: true,
			response: await fetchImpl(url, {
				method: "GET",
				redirect: "error",
				headers: { accept: "application/json" },
				signal: AbortSignal.any([signal, timeoutSignal])
			}),
			timeoutSignal
		};
	} catch (error) {
		if (signal.aborted) return {
			ok: false,
			message: "请求已取消",
			status: 499
		};
		const timedOut = error instanceof Error && error.name === "TimeoutError" || timeoutSignal.aborted;
		return {
			ok: false,
			message: timedOut ? `上游 ${LIBRARY_TIMEOUT_MS} 毫秒内没有响应` : `无法连接上游：${error instanceof Error ? error.message : String(error)}`,
			status: timedOut ? 504 : 502
		};
	}
}
/**
* 读取并解析上游响应体 JSON（含体积上限、超时与中止区分）。
* @param response - 上游响应。
* @param requestSignal - 浏览器请求取消信号。
* @param timeoutSignal - 上游超时信号。
* @returns 解析结果。
*/
async function jsonBody(response, requestSignal, timeoutSignal) {
	try {
		const text = await response.text();
		if (text.length > MAX_UPSTREAM_BYTES) return {
			ok: false,
			message: "上游响应体积超出上限",
			status: 502
		};
		return {
			ok: true,
			body: JSON.parse(text)
		};
	} catch (error) {
		if (requestSignal?.aborted === true) return {
			ok: false,
			message: "请求已取消",
			status: 499
		};
		if (timeoutSignal?.aborted === true || error instanceof Error && error.name === "TimeoutError") return {
			ok: false,
			message: `读取上游响应超过 ${LIBRARY_TIMEOUT_MS} 毫秒`,
			status: 504
		};
		return {
			ok: false,
			message: "上游响应不是 JSON",
			status: 502
		};
	}
}
//#endregion
//#region src/components/library/host/library.ts
/**
* 提示词库检索的同源路由（host 半边）。
*
* 路由注册统一经由 `src/acl/host/runtime.ts` 的 `mountFetchRoute`（自动挂载 `scoped.effect`、
* 保留 `this`、`requestBody` 契约与外层异常兜底）。
*
* v0.6.0 加固：
*  - 修复 `?limit=` 空串被 `Number("") === 0` 夹成 `1` 的 bug（空串回退默认值 `10`）；
*  - 支持 `page` 分页参数透传（空查询列表翻页）；
*  - 上游非 2xx 错误响应及时调用 `response.body?.cancel()` 释放连接。
*/
/** 检索路由路径。 */
const LIBRARY_ROUTE_PATH = "/api/structured-prompt/library";
/** 取全文路由路径。 */
const LIBRARY_ITEM_ROUTE_PATH = "/api/structured-prompt/library/item";
/**
* 生效的上游基础地址。
* @param config - 装载行配置。
* @returns 基础地址。
*/
function libraryBaseUrl(config) {
	const configured = config?.libraryBaseUrl;
	return configured === void 0 || configured === "" ? DEFAULT_LIBRARY_BASE_URL : configured;
}
function upstreamUrl(base, path) {
	return new URL(path, base.endsWith("/") ? base : `${base}/`);
}
function parsePositiveInt(raw) {
	if (raw === null || raw.trim() === "") return NaN;
	return Number(raw);
}
/**
* 处理检索请求。
* @param request - Fetch Request。
* @param config - 配置。
* @param fetchImpl - 上游请求实现。
* @returns JSON 响应。
*/
async function handleLibrarySearch(request, config, fetchImpl) {
	if (request.method !== "GET") return new Response(null, {
		status: 405,
		headers: { allow: "GET" }
	});
	const params = new URL(request.url).searchParams;
	const query = normalizeQuery(params.get("q") ?? "");
	const limit = clampLimit(parsePositiveInt(params.get("limit")));
	const rawPage = parsePositiveInt(params.get("page"));
	const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
	const base = libraryBaseUrl(config);
	const upstream = query === "" ? upstreamUrl(base, "api/prompts") : upstreamUrl(base, "api/prompts/search");
	if (query === "") {
		upstream.searchParams.set("perPage", String(limit));
		if (page > 1) upstream.searchParams.set("page", String(page));
	} else {
		upstream.searchParams.set("q", query);
		upstream.searchParams.set("limit", String(limit));
		if (page > 1) upstream.searchParams.set("page", String(page));
	}
	const outcome = await requestUpstream(upstream.toString(), fetchImpl, request.signal);
	if (!outcome.ok) return jsonResponse({ error: outcome.message }, outcome.status);
	if (!outcome.response.ok) {
		outcome.response.body?.cancel().catch(() => {});
		return jsonResponse({ error: `上游返回 ${outcome.response.status}` }, 502);
	}
	const parsed = await jsonBody(outcome.response, request.signal, outcome.timeoutSignal);
	if (!parsed.ok) return jsonResponse({ error: parsed.message }, parsed.status);
	const mapped = mapSearchResponse(parsed.body);
	const origin = new URL(base);
	const path = origin.pathname.replace(/\/+$/, "");
	return jsonResponse({
		...mapped,
		source: `${origin.host}${path}`
	}, 200);
}
/**
* 处理取全文请求。
* @param request - Fetch Request。
* @param config - 配置。
* @param fetchImpl - 上游请求实现。
* @returns JSON 响应。
*/
async function handleLibraryItem(request, config, fetchImpl) {
	if (request.method !== "GET") return new Response(null, {
		status: 405,
		headers: { allow: "GET" }
	});
	const id = new URL(request.url).searchParams.get("id") ?? "";
	if (!isValidItemId(id)) return jsonResponse({ error: "id 不合法" }, 400);
	const outcome = await requestUpstream(upstreamUrl(libraryBaseUrl(config), `api/prompts/${id}`).toString(), fetchImpl, request.signal);
	if (!outcome.ok) return jsonResponse({ error: outcome.message }, outcome.status);
	if (!outcome.response.ok) {
		outcome.response.body?.cancel().catch(() => {});
		if (outcome.response.status === 404) return jsonResponse({ error: "上游没有这条提示词" }, 404);
		return jsonResponse({ error: `上游返回 ${outcome.response.status}` }, 502);
	}
	const parsed = await jsonBody(outcome.response, request.signal, outcome.timeoutSignal);
	if (!parsed.ok) return jsonResponse({ error: parsed.message }, parsed.status);
	const detail = mapDetail(parsed.body);
	if (detail === void 0) return jsonResponse({ error: "上游返回的记录缺少正文" }, 502);
	return jsonResponse({ item: detail }, 200);
}
/**
* 经由防腐层注册提示词库的两条只读路由。
* @param ctx - host 上下文。
* @param config - 装载行配置。
* @param deps - 可注入的上游请求实现（测试用）。
*/
function registerLibraryRoute(ctx, config, deps) {
	const fetchImpl = deps?.fetchImpl ?? ((url, init) => fetch(url, init));
	mountFetchRoutes(ctx, [{
		path: LIBRARY_ROUTE_PATH,
		methods: ["GET"],
		requestBody: "buffered",
		label: "structured-prompt: library search route",
		handle: (request) => handleLibrarySearch(request, config, fetchImpl)
	}, {
		path: LIBRARY_ITEM_ROUTE_PATH,
		methods: ["GET"],
		requestBody: "buffered",
		label: "structured-prompt: library item route",
		handle: (request) => handleLibraryItem(request, config, fetchImpl)
	}]);
}
//#endregion
//#region src/components/library/host/config.ts
/** 配置里允许出现的字段。 */
const CONFIG_FIELDS = ["libraryBaseUrl"];
/**
* 解析一个绝对 URL。
* @param value - 待解析的字符串。
* @returns URL；解析失败时为 `undefined`。
*/
function parseAbsoluteUrl(value) {
	try {
		return new URL(value);
	} catch {
		return;
	}
}
/**
* 基础地址的问题说明。
*
* 用 `new URL` 判而不是正则：`https://` 拼不出地址，`https://host@evil.example` 的 origin 其实是
* `evil.example`，带 query/fragment 的写法会静默改掉拼出来的路径 —— 这些笔误在装载期就该报出来。
* @param value - 去空白后的基础地址。
* @returns 问题说明；合法时为 `undefined`。
*/
function baseUrlProblem(value) {
	const parsed = parseAbsoluteUrl(value);
	if (parsed === void 0) return "config.libraryBaseUrl must be a valid absolute URL";
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "config.libraryBaseUrl must use http:// or https://";
	if (parsed.username !== "" || parsed.password !== "") return "config.libraryBaseUrl must not carry credentials";
	if (parsed.hostname === "") return "config.libraryBaseUrl must include a host";
	if (parsed.search !== "" || parsed.hash !== "") return "config.libraryBaseUrl must not carry a query or fragment";
}
/**
* 收集配置的问题说明。
* @param raw - 装载行的 `config`；未写时为 `undefined`。
* @returns 问题说明；空数组表示合法。
*/
function configProblems(raw) {
	if (raw === void 0 || raw === null) return [];
	if (typeof raw !== "object" || Array.isArray(raw)) return ["config must be an object"];
	const record = raw;
	const problems = [];
	const unsupported = Object.keys(record).filter((key) => !CONFIG_FIELDS.includes(key));
	if (unsupported.length > 0) problems.push(`unsupported config field(s): ${unsupported.join(", ")}`);
	const baseUrl = record["libraryBaseUrl"];
	if (baseUrl !== void 0 && baseUrl !== null && typeof baseUrl !== "string") problems.push("config.libraryBaseUrl must be a string");
	const text = typeof baseUrl === "string" ? baseUrl.trim() : "";
	if (text !== "") {
		const problem = baseUrlProblem(text);
		if (problem !== void 0) problems.push(problem);
	}
	return problems;
}
/**
* 收窄装载行里的 `config`。
* @param raw - 装载行的 `config`；未写时为 `undefined`。
* @returns 收窄后的配置；未配置（含 YAML 空值）时为空对象。
* @throws {Error} 形状不合法时；问题说明与 `Config` 报的同源。
*/
function narrowConfig(raw) {
	const problems = configProblems(raw);
	if (problems.length > 0) throw new Error(`prompt-library: invalid config — ${problems.join("; ")}`);
	if (typeof raw !== "object" || raw === null) return {};
	const value = raw["libraryBaseUrl"];
	if (typeof value !== "string") return {};
	const trimmed = value.trim().replace(/\/+$/, "");
	return trimmed === "" ? {} : { libraryBaseUrl: trimmed };
}
/**
* 装载行配置的 schema（standard-schema 形状，手写）。
*/
const Config = { "~standard": {
	version: 1,
	vendor: "dsh-plugin-structured-prompt-library",
	/**
	* 校验并规范化装载行配置。
	* @param value - 装载行的 `config`；未写时为 `undefined`。
	* @returns 合法时给出收窄后的配置，否则给出问题列表。
	*/
	validate(value) {
		const problems = configProblems(value);
		return problems.length > 0 ? { issues: problems.map((message) => ({ message })) } : { value: narrowConfig(value) };
	}
} };
//#endregion
//#region src/components/library/index.ts
/** host 侧依赖：本组件不需要任何硬依赖。 */
const inject = [];
/**
* 组件主体。
* @param ctx - host 上下文。
* @param config - 装载行配置。
*/
function apply(ctx, config) {
	registerLibraryRoute(ctx, narrowConfig(config));
}
//#endregion
export { Config, apply, inject };
