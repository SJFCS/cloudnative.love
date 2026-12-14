"use strict";

const { typeEmoji } = require("./emoji.cjs");
const { inspectRuleMatches } = require("./resolver.cjs");

/**
 * 汇总当前暂存区命中的 type 及规则详情。
 *
 * @param {object} policy 提交策略
 * @param {object} context 统一上下文
 * @param {boolean} [disabled] 是否禁用路径规则
 * @returns {Record<string, object[]>} type -> 命中规则
 */
function matchedRulesByType(policy, context, disabled = false) {
  const groups = {};
  const rules = inspectRuleMatches(
    policy.pathRules?.rules || [],
    context.staged.files,
    disabled,
  ).filter(({ matched }) => matched);

  for (const rule of rules) {
    if (!rule.type) continue;
    if (!groups[rule.type]) groups[rule.type] = [];
    groups[rule.type].push(rule);
  }
  return groups;
}

/**
 * 生成前置 type 选择器候选项。
 *
 * 默认只展示路径规则命中的 type；没有命中或 typeMode=all 且确实存在冲突时展示完整
 * 类型列表。候选项保留规则、scope 和文件信息，便于选择时理解每种 type 的来源。
 *
 * @param {object} options
 * @param {object} options.policy 提交策略
 * @param {object} options.context 统一上下文
 * @param {boolean} [options.disabled] 是否禁用路径规则
 * @returns {object[]} 类型候选项
 */
function createTypeChoices({ policy, context, disabled = false }) {
  const rulesByType = matchedRulesByType(policy, context, disabled);
  const matchedTypes = [...new Set(context.rule.matched.map(({ type }) => type).filter(Boolean))];
  const showAll =
    matchedTypes.length === 0 ||
    (context.interaction.typeMode === "all" && matchedTypes.length > 1);
  const values = showAll ? policy.types.map(({ value }) => value) : matchedTypes;

  return values.map((value) => {
    const type = policy.types.find((item) => item.value === value) || { value, name: value };
    const rules = rulesByType[value] || [];
    const matchedFiles = [...new Set(rules.flatMap(({ matchedFiles: files }) => files))];
    const scopes = [...new Set(rules.flatMap(({ scope }) => scope).filter(Boolean))];
    const breakingValues = rules
      .map(({ markBreaking }) => markBreaking)
      .filter((item) => typeof item === "boolean");
    const breaking =
      breakingValues.length === 0
        ? undefined
        : breakingValues.every((item) => item === breakingValues[0])
          ? breakingValues[0]
          : undefined;

    return {
      value,
      label: type.name,
      emoji: typeEmoji(policy, value),
      ruleNames: rules.map(({ name }) => name).filter(Boolean),
      scopes,
      breaking,
      matchedFiles,
    };
  });
}

/**
 * 判断某个上下文是否仍缺少可自动确定的 type。
 *
 * @param {object} context 统一上下文
 * @returns {boolean} 是否需要前置选择
 */
function needsTypeSelection(context) {
  return context.interaction.typeInteractive === true || !String(context.commit.type || "").trim();
}

module.exports = {
  createTypeChoices,
  matchedRulesByType,
  needsTypeSelection,
};
