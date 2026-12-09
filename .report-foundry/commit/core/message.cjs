"use strict";

/**
 * Commit message 组合层。
 *
 * czg 的 answers 带有交互状态和 ANSI 着色，统一上下文则是稳定的纯文本数据。本模块
 * 负责把两者合并成最终提交头、正文、BREAKING CHANGE 和 Issue footer，不负责读取
 * Git、判断路径规则或调用 AI。
 */

// footer 中的第一个 Issue 前缀，例如 `closes #1` 中的 `closes`。
const ISSUE_PREFIX_PATTERN = /(?:^|\n)\s*([^\s#]\S*)\s+(?=#\d)/;
// 只匹配两个 Issue 编号之间的分隔符，用于把 `closes #1, #2` 补全成两个前缀。
const ISSUE_SEPARATOR_PATTERN = /(#\d+)(?:[,;]\s*|\s+)(?=#\d)/g;

/**
 * 移除 czg 交互层可能注入的 ANSI 颜色码。
 *
 * @param {unknown} value 原始文本
 * @returns {string} 纯文本
 */
function stripAnsi(value) {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: ANSI escape sequences are intentional.
  return String(value || "").replace(/\x1b\[[0-9;]*m/g, "");
}

/**
 * 清理并规范化单个标签。
 *
 * @param {unknown} value type 或 scope
 * @returns {string} 去除 ANSI 和首尾空白后的文本
 */
function cleanLabel(value) {
  return stripAnsi(value).trim();
}

/**
 * 根据 type 查找 policy 中定义的 emoji。
 *
 * @param {object} policy 提交策略
 * @param {string} type 已清理的 type
 * @returns {string} emoji 或空字符串
 */
function getTypeEmoji(policy, type) {
  const selected = policy.types.find(({ value }) => value === type);
  return policy.useEmoji && selected ? selected.emoji : "";
}

/**
 * 解析当前交互中应展示的 type。
 *
 * type 冲突时用户的选择优先；单 type 或已自动确定时使用统一上下文中的值。
 *
 * @param {object} context 统一上下文
 * @param {object} [answers] czg 当前 answers
 * @returns {string} 清理后的 type
 */
function currentType(context, answers = {}) {
  const interactive = context.interaction?.typeInteractive === true;
  return cleanLabel(
    interactive ? answers.type || context.commit.type : context.commit.type || answers.type,
  );
}

/**
 * 给 type 添加 policy 中定义的 emoji。
 *
 * @param {object} policy 提交策略
 * @param {string} type 已清理的 type
 * @returns {string} 用于提示文案的 type 标签
 */
function typeLabel(policy, type) {
  const emoji = getTypeEmoji(policy, type);
  return emoji ? `${emoji} ${type}` : type;
}

/**
 * 提取 footer 中第一个 Issue 前缀。
 *
 * @param {string} footer Issue footer
 * @returns {string} 例如 `closes`；没有匹配时为空字符串
 */
function findIssuePrefix(footer) {
  const plain = stripAnsi(footer);
  const match = plain.match(ISSUE_PREFIX_PATTERN);
  return match ? match[1] : "";
}

/**
 * 把同一 footer 中后续 Issue 补上与前一个 Issue 相同的前缀。
 *
 * 例：`closes #1, #2` -> `closes #1, closes #2`。如果无法识别前缀，则原样返回。
 *
 * @param {string} footer 原始 footer
 * @param {string} prefix 要重复的 Issue 前缀
 * @returns {string} 规范化后的 footer
 */
function repeatIssuePrefixes(footer, prefix) {
  if (!prefix) return footer;
  return footer.replace(ISSUE_SEPARATOR_PATTERN, `$1, ${prefix} `);
}

/**
 * 规范化 Issue footer，并在用户输入为空时使用上下文 fallback。
 *
 * 使用 fallback 时会补两个换行，保证它作为独立 Markdown 段落接在正文之后；返回值随后
 * 由 composeCommitMessage 直接追加到消息末尾。
 *
 * @param {string} footer czg 收集到的 footer
 * @param {string} [fallback] 规则或环境变量提供的 footer
 * @returns {string} 规范化 footer 或空字符串
 */
function normalizeIssueFooter(footer, fallback = "") {
  const source = footer || (fallback ? `\n\n${String(fallback).trim()}` : "");
  if (!source) return "";
  return repeatIssuePrefixes(source, findIssuePrefix(source));
}

/**
 * 生成 czg subject 输入框的提示文案。
 *
 * context.commit 中的值优先于 answers：规则或环境变量已经确定的 type/scope 不应被
 * czg 的内部交互字段覆盖。scope 既可能是数组，也可能是分隔符字符串。
 *
 * @param {object} policy 提交策略
 * @param {object} context 统一上下文
 * @param {object} [answers] czg 当前 answers
 * @returns {string} 带 type/scope 预览的提示文案
 */
function subjectMessage(policy, context, answers = {}) {
  const separator = policy.scopeEnumSeparator || ",";
  const interactive = context.interaction?.typeInteractive === true;
  const scope = interactive
    ? answers.scope || context.commit.scope
    : context.commit.scope || answers.scope;
  const type = currentType(context, answers);
  const scopeLabel = (
    Array.isArray(scope) ? scope.map((value) => cleanLabel(value)) : [cleanLabel(scope)]
  )
    .filter(Boolean)
    .join(separator);

  if (!type) return "简要描述本次变更（使用祈使句）：\n";

  const header = `${typeLabel(policy, type)}${scopeLabel ? `(${scopeLabel})` : ""}`;
  return `${header}: 简要描述本次变更（使用祈使句）：\n`;
}

/**
 * 生成 czg scope 选择框的提示文案。
 *
 * 与 subject 提示共享当前 type 和 emoji，使用户在选择 scope 时仍能看到提交类型上下文。
 *
 * @param {object} policy 提交策略
 * @param {object} context 统一上下文
 * @param {object} [answers] czg 当前 answers
 * @returns {string} 带 type 上下文的 scope 提示
 */
function scopeMessage(policy, context, answers = {}) {
  const type = currentType(context, answers);
  if (!type) return "选择本次变更的组件/范围（可选）：";
  return `${typeLabel(policy, type)}: 选择本次变更的组件/范围（可选）：`;
}

/**
 * 按 Conventional Commits 段落顺序拼接最终消息。
 *
 * footer 是调用方已经规范化的完整片段，可能自带前导换行，因此这里不再额外插入空行。
 *
 * @param {object} parts
 * @param {string} parts.header 已包含 type/scope/emoji 的提交头
 * @param {string} parts.subject 提交摘要
 * @param {string} parts.body 可选正文
 * @param {string} parts.breaking 可选破坏性变更说明
 * @param {string} parts.footer 可选 Issue footer
 * @returns {string} 完整提交消息
 */
function composeCommitMessage({ header, subject, body, breaking, footer }) {
  let message = `${header}${subject || ""}`;
  if (body) message += `\n\n${body}`;
  if (breaking) message += `\n\nBREAKING CHANGE: ${breaking}`;
  if (footer) message += footer;
  return message;
}

/**
 * 将 czg answers 与统一上下文合并为最终 commit message。
 *
 * 数据来源优先级：
 *   - subject/body 使用 answers，缺失时回退 context；
 *   - type/scope 去除 ANSI 后优先使用 answers，其次 context；
 *   - breaking 若 context 已给出布尔值，则以规则结果为准；
 *   - footer 优先 answers，再使用 context 中的环境变量/规则结果。
 *
 * `defaultMessage` 为空或缺少 subject/type 时返回原 defaultMessage，让 czg 保留自身
 * 占位内容，而不是生成一个不完整提交。
 *
 * @param {object} [answers] czg answers
 * @param {object} options
 * @param {object} options.policy 提交策略
 * @param {object} options.context 统一上下文
 * @returns {string} 最终提交消息
 */
function formatMessage(
  { defaultMessage, footer, type, scope, markBreaking, subject, body, breaking } = {},
  { policy, context },
) {
  const resolvedSubject = subject || context.commit.subject;
  // body 问题被跳过时，应从 context 保留 AI 或规则已经生成的正文。
  const resolvedBody =
    body || (context.interaction.skip.includes("body") ? context.commit.body : "");
  if (!defaultMessage || !resolvedSubject) return defaultMessage;

  const resolvedType = cleanLabel(type) || context.commit.type;
  const resolvedScope = cleanLabel(scope) || context.commit.scope;
  const resolvedBreaking =
    typeof context.commit.breaking === "boolean"
      ? context.commit.breaking
      : cleanLabel(markBreaking) !== "";
  if (!resolvedType) return defaultMessage;

  const emoji = getTypeEmoji(policy, resolvedType);
  const scopePart = resolvedScope ? `(${resolvedScope})` : "";
  const header = `${resolvedType}${scopePart}${resolvedBreaking ? "!" : ""}: ${
    emoji ? `${emoji} ` : ""
  }`;
  return composeCommitMessage({
    header,
    subject: resolvedSubject,
    body: resolvedBody,
    breaking,
    footer: normalizeIssueFooter(footer, context.commit.footer),
  });
}

module.exports = {
  stripAnsi,
  getTypeEmoji,
  normalizeIssueFooter,
  subjectMessage,
  scopeMessage,
  composeCommitMessage,
  formatMessage,
};
