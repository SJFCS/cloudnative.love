"use strict";

/**
 * AI 返回解析与字段清洗。
 *
 * 模型输出不保证是严格 JSON，因此先尝试 JSON/fenced JSON，再尝试截取对象，最后回退到
 * 把整段文本当作 subject。所有返回值都只包含纯文本字段，不信任 AI 提供的控制字符。
 */

// 常见的 "feat(scope): " 前缀；AI 只应返回 subject，出现前缀时需要剥离。
const SUBJECT_TYPE_PREFIX =
  /^(?:feat|fix|docs|perf|refactor|style|revert|test|chore|build|ci)(?:\([^)]*\))?!?:\s*/i;

/**
 * 去掉 subject 开头由模型误加的 gitmoji。
 *
 * 最终格式化阶段会按 type 统一补 emoji；如果这里不清理，就会出现重复 emoji。
 *
 * @param {string} value subject
 * @param {string[]} emojis policy 中定义的 gitmoji
 * @returns {string} 不含开头 gitmoji 的 subject
 */
function stripLeadingEmoji(value, emojis) {
  let text = value;
  let changed = true;
  while (changed) {
    changed = false;
    for (const emoji of emojis) {
      const prefix = `${emoji} `;
      if (emoji && text.startsWith(prefix)) {
        text = text.slice(prefix.length).trimStart();
        changed = true;
      }
    }
  }
  return text;
}

/**
 * 清理 subject 为单行、无结尾句号、无 type 前缀的文本。
 *
 * @param {unknown} value AI subject
 * @param {string[]} [emojis] policy 中定义的 gitmoji
 * @returns {string} 规范化 subject
 */
function cleanSubject(value, emojis = []) {
  let subject = String(value || "")
    .trim()
    .replace(/(\r\n|\n|\r)/g, " ")
    .replace(/\s+/g, " ")
    .replace(SUBJECT_TYPE_PREFIX, "");
  subject = stripLeadingEmoji(subject, emojis);
  return subject
    .replace(/^["']|["']$/g, "")
    .replace(/[.。]$/, "")
    .trim();
}

/**
 * 规范化多行正文。
 *
 * 兼容字符串或字符串数组；统一换行符，并把三个及以上连续换行压缩为两个，保持 Markdown
 * 段落结构。
 *
 * @param {unknown} value AI body
 * @returns {string} 规范化正文
 */
function cleanBody(value) {
  const source = Array.isArray(value)
    ? value
        .map((item) => String(item || "").trim())
        .filter(Boolean)
        .map((line) => (/^[-*]\s/.test(line) ? line : `- ${line}`))
        .join("\n")
    : String(value || "");
  return source
    .trim()
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

/**
 * 清理 scope 外层引号，并剥离模型偶尔返回的 `feat(scope)` 包装。
 *
 * @param {unknown} value AI scope
 * @returns {string} 纯 scope
 */
function cleanScope(value) {
  const raw = String(value || "")
    .trim()
    .replace(/^["'`]|["'`]$/g, "")
    .trim();
  const wrapped = raw.match(/^[a-z][a-z0-9_-]*\(([^()]*)\)$/i);
  return (wrapped ? wrapped[1] : raw).trim();
}

/**
 * 将 type 输入映射回可用的 type 值。
 *
 * 先做精确匹配（忽略大小写），再做带单词边界的包含匹配，兼容模型返回
 * `type: feat` 或 `The type is fix` 等格式。
 *
 * @param {unknown} value AI type
 * @param {Array<string|{value: string}>} types 允许的 type
 * @returns {string} 有效 type 或空字符串
 */
function normalizeType(value, types) {
  const values = types.map((item) => (typeof item === "string" ? item : String(item?.value || "")));
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[`"'*:]/g, "")
    .trim();
  if (!normalized) return "";

  return (
    values.find((type) => type.toLowerCase() === normalized) ||
    values.find((type) => {
      const escaped = type.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`(^|[^a-z0-9_-])${escaped}([^a-z0-9_-]|$)`).test(normalized);
    }) ||
    ""
  );
}

/**
 * 校验 scope 列表。
 *
 * 所有部分都必须命中允许值才原样返回；否则在允许自定义 scope 时保留用户输入，否则
 * 返回空字符串，交回 czg 让用户选择。
 *
 * @param {unknown} value scope 输入
 * @param {string[]} scopes 允许值
 * @param {string} separator 多 scope 分隔符
 * @param {boolean} [allowCustom] 是否允许自定义 scope
 * @returns {string} 有效 scope 或空字符串
 */
function normalizeScope(value, scopes, separator, allowCustom = false) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (scopes.length === 0) return allowCustom ? raw : "";

  const parts = raw
    .split(separator)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return "";

  const normalized = parts.map((part) => {
    const exact = scopes.find((scope) => scope === part);
    if (exact) return exact;
    const lower = part.toLowerCase();
    return scopes.find((scope) => scope.toLowerCase() === lower) || "";
  });
  if (normalized.every(Boolean)) return normalized.join(separator);
  return allowCustom ? parts.join(separator) : "";
}

/**
 * 从文本中提取可能的 JSON 对象。
 *
 * 支持 Markdown fenced block 和前后带解释文字的响应。完整解析失败后只截取第一个 `{`
 * 到最后一个 `}`；仍失败则返回 null，由 parseAiResponse 回退到纯文本。
 *
 * @param {unknown} text AI 原始文本
 * @returns {object|null} 解析对象或 null
 */
function parseJsonLike(text) {
  let candidate = String(text || "").trim();
  const fenced = candidate.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidate = fenced[1].trim();

  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        // 交给调用方回退为普通文本摘要。
      }
    }
  }
  return null;
}

/**
 * 把 AI 原始响应转换为提交字段。
 *
 * @param {unknown} content AI 原始文本
 * @param {Array<string|{value: string}>} types 允许的 type
 * @param {string[]} [emojis] policy 中定义的 gitmoji
 * @returns {{type: string, scope: string, subject: string, body: string}}
 *   清理后的 AI 结果
 */
function parseAiResponse(content, types, emojis = []) {
  const text = String(content || "").trim();
  const parsed = parseJsonLike(text);

  if (parsed && typeof parsed === "object") {
    return {
      type: normalizeType(parsed.type, types),
      scope: cleanScope(parsed.scope),
      subject: cleanSubject(parsed.subject || parsed.message, emojis),
      body: cleanBody(parsed.body || parsed.details || parsed.description),
    };
  }

  return { type: "", scope: "", subject: cleanSubject(text, emojis), body: "" };
}

/**
 * 兼容字符串和多段文本数组的响应内容。
 *
 * 某些代理会返回 `[{type:"text", text:"..."}]`；非文本片段被忽略。
 *
 * @param {unknown} value 响应 content
 * @returns {string} 拼接文本
 */
function responseText(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value.map((item) => (item && typeof item.text === "string" ? item.text : "")).join("");
  }
  return "";
}

module.exports = {
  cleanSubject,
  cleanBody,
  cleanScope,
  normalizeType,
  normalizeScope,
  parseAiResponse,
  responseText,
};
