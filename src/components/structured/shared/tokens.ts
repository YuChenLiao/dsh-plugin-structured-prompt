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
function isCjkIdeographOrPunct(code: number): boolean {
  return (code >= 0x3000 && code <= 0x303f) // CJK 标点
    || (code >= 0x3400 && code <= 0x4dbf) // 扩展 A
    || (code >= 0x4e00 && code <= 0x9fff) // 基本区
    || (code >= 0xf900 && code <= 0xfaff) // 兼容表意文字
    || (code >= 0xff00 && code <= 0xffef) // 全角形式
    || (code >= 0x20000 && code <= 0x3ffff) // 扩展 B+
}

/** 是否为日文假名或韩文音节。 */
function isKanaOrHangul(code: number): boolean {
  return (code >= 0x3040 && code <= 0x30ff) // 平假名 / 片假名
    || (code >= 0xac00 && code <= 0xd7af) // 韩文音节
}

/** 是否为 ASCII 字母或数字。 */
function isAsciiWord(code: number): boolean {
  return (code >= 0x30 && code <= 0x39) // 0-9
    || (code >= 0x41 && code <= 0x5a) // A-Z
    || (code >= 0x61 && code <= 0x7a) // a-z
}

/**
 * 估算文本的 token 数。
 * @param text - 待估算的文本。
 * @returns 估算值（`estimateTokens('') === 0`）。
 */
export function estimateTokens(text: string): number {
  if (text === '') return 0
  let weight = 0
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (isCjkIdeographOrPunct(code)) weight += 0.65
    else if (isKanaOrHangul(code)) weight += 0.75
    else if (code >= 0x10000) weight += 2.0
    else if (isAsciiWord(code)) weight += 0.28
    else if (code === 0x0a || code === 0x0d) weight += 0.5
    else if (code === 0x20 || code === 0x09) weight += 0.2
    else weight += 0.55
  }
  return Math.ceil(weight)
}
