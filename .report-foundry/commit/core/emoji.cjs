"use strict";

/**
 * 提交类型 emoji 的统一读取入口。
 *
 * policy 中的 `emoji` 可以是字符串或数组：第一项用于菜单和自动补全，其余项作为
 * subject 可接受的替代 emoji。例如 `["🔧", "🎉"]` 表示两种前缀都合法。
 */

/**
 * 把字符串或数组规范化为去重后的非空 emoji 列表。
 *
 * @param {unknown} value policy 中的 emoji 配置
 * @returns {string[]} emoji 列表
 */
function emojiValues(value) {
  const values = Array.isArray(value) ? value : [value];
  return [...new Set(values.map((item) => String(item || "").trim()).filter(Boolean))];
}

/**
 * 返回某个 type 可接受的全部 emoji。
 *
 * @param {object} policy 提交策略
 * @param {string} type 提交类型
 * @returns {string[]} 按主 emoji 优先排列的 emoji 列表
 */
function typeEmojis(policy, type) {
  if (!policy.useEmoji) return [];
  const selected = policy.types.find(({ value }) => value === type);
  return selected ? emojiValues(selected.emoji) : [];
}

/**
 * 返回某个 type 的主 emoji。
 *
 * @param {object} policy 提交策略
 * @param {string} type 提交类型
 * @returns {string} 主 emoji 或空字符串
 */
function typeEmoji(policy, type) {
  return typeEmojis(policy, type)[0] || "";
}

/**
 * 返回 policy 中所有 type 可接受的 emoji，供 AI 返回值清理使用。
 *
 * @param {object} policy 提交策略
 * @returns {string[]} 去重后的 emoji 列表
 */
function allTypeEmojis(policy) {
  return [...new Set(policy.types.flatMap(({ value }) => typeEmojis(policy, value)))];
}

/**
 * 查找 subject 开头的合法 emoji。
 *
 * emoji 后必须跟一个空格，与 commitlint 的校验规则保持一致。
 *
 * @param {unknown} subject 提交 subject
 * @param {string[]} emojis 可接受的 emoji
 * @returns {string} 命中的 emoji 或空字符串
 */
function leadingEmoji(subject, emojis) {
  const text = String(subject || "").trimStart();
  return emojis.find((emoji) => text.startsWith(`${emoji} `)) || "";
}

module.exports = {
  emojiValues,
  typeEmojis,
  typeEmoji,
  allTypeEmojis,
  leadingEmoji,
};
