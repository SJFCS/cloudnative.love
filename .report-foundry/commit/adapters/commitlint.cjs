"use strict";

const { defineConfig } = require("cz-git");
const { scopesForTypeContext, forbiddenScopesForTypeContext } = require("../core/resolver.cjs");

const SCOPE_TYPE_RULE = "czg-scope-type";
const SUBJECT_EMOJI_RULE = "czg-subject-emoji";
const SUBJECT_LENGTH_RULE = "czg-subject-length";

/**
 * 把提交消息里的 scope 字符串拆成独立的 scope 值。
 *
 * @param {unknown} value 提交消息中的 scope
 * @param {string} separator 多 scope 分隔符
 * @returns {string[]} 去空白后的 scope
 */
function scopeParts(value, separator) {
  return String(value || "")
    .split(separator)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * 查找 type 对应的 emoji。
 *
 * @param {object} policy 提交策略
 * @param {string} type 提交类型
 * @returns {string} emoji 或空字符串
 */
function typeEmoji(policy, type) {
  return policy.types.find(({ value }) => value === type)?.emoji || "";
}

/**
 * 去掉 subject 前的 gitmoji，得到用户实际看到标题的长度。
 *
 * @param {string} subject 提交 subject
 * @param {string} emoji 当前 type 的 emoji
 * @returns {string} 不含 gitmoji 的标题
 */
function subjectText(subject, emoji) {
  const text = String(subject || "").trim();
  return emoji && text.startsWith(emoji) ? text.slice(emoji.length).trimStart() : text;
}

/**
 * 校验 commit scope 是否属于最终 type。
 *
 * 自定义 scope 仍然允许；只有已经被其他 type 的默认菜单或命中规则占用的 scope 会被
 * 拒绝。这样既保留 `CZG_SCOPE=custom`，也阻止 `fix(design)` 这类跨 type 结果。
 *
 * @param {{type?: string, scope?: string}} parsed commitlint 解析结果
 * @param {object} policy 提交策略
 * @param {object} context 统一上下文
 * @returns {[boolean, string?]} commitlint rule 结果
 */
function validateScopeForType({ type = "", scope = "" }, policy, context) {
  const parts = scopeParts(scope, policy.scopeEnumSeparator || ",");
  if (!type || parts.length === 0) return [true];

  const allowed = new Set(
    scopesForTypeContext(policy, context, type).map((value) => value.toLowerCase()),
  );
  const forbidden = new Set(
    forbiddenScopesForTypeContext(policy, context, type).map((value) => value.toLowerCase()),
  );
  const invalid = parts.filter((part) => {
    const key = part.toLowerCase();
    return forbidden.has(key) && !allowed.has(key);
  });
  if (invalid.length === 0) return [true];
  return [
    false,
    `scope ${invalid.map((value) => `"${value}"`).join(", ")} does not belong to type "${type}"`,
  ];
}

/**
 * 校验最终 subject 是否带有当前 type 的 gitmoji。
 *
 * @param {{type?: string, subject?: string}} parsed commitlint 解析结果
 * @param {object} policy 提交策略
 * @returns {[boolean, string?]} commitlint rule 结果
 */
function validateSubjectEmoji({ type = "", subject = "" }, policy) {
  const emoji = typeEmoji(policy, type);
  if (!policy.useEmoji || !type || !emoji || !String(subject || "").trim()) return [true];
  if (String(subject).startsWith(`${emoji} `)) return [true];
  return [false, `subject must start with "${emoji}" for type "${type}"`];
}

/**
 * 校验最终 subject 长度。
 *
 * emoji 是格式标记，不计入 policy 的标题长度上限；否则同一个标题会因为 emoji 的码点
 * 长度被误判。
 *
 * @param {{type?: string, subject?: string}} parsed commitlint 解析结果
 * @param {object} policy 提交策略
 * @returns {[boolean, string?]} commitlint rule 结果
 */
function validateSubjectLength({ type = "", subject = "" }, policy) {
  const limit = Number(policy.ai?.subjectLimit);
  if (!limit || !String(subject || "").trim()) return [true];
  const text = subjectText(subject, typeEmoji(policy, type));
  const length = [...text].length;
  if (length <= limit) return [true];
  return [false, `subject is ${length} characters; maximum is ${limit}`];
}

/**
 * 把 policy 和 czg prompt 转成 commitlint 配置。
 *
 * commitlint 只负责最终的机器校验；交互默认值和 AI 优先级的决策已在统一上下文中完成。
 * 保留 prompt 引用，使 `.commitlintrc.cjs` 同时可作为 cz-git 配置入口。
 *
 * @param {object} policy 提交策略
 * @param {object} prompt cz-git prompt 配置
 * @param {object} [context] 统一提交上下文
 * @returns {object} commitlint 配置
 */
function createCommitlintConfig(policy, prompt, context = {}) {
  const plugin = {
    rules: {
      [SCOPE_TYPE_RULE]: (parsed) => validateScopeForType(parsed, policy, context),
      [SUBJECT_EMOJI_RULE]: (parsed) => validateSubjectEmoji(parsed, policy),
      [SUBJECT_LENGTH_RULE]: (parsed) => validateSubjectLength(parsed, policy),
    },
  };

  return defineConfig({
    plugins: [plugin],
    // conventional-commits-parser 的默认 headerPattern 不识别破坏性标记，
    // 需要显式支持 "feat!:" 和 "feat(scope)!:" 这类提交头。
    parserPreset: {
      name: "conventional-changelog-conventionalcommits",
      parserOpts: {
        headerPattern: /^(\w*)(?:\((.*)\))?!?: (.*)$/,
        headerCorrespondence: ["type", "scope", "subject"],
      },
    },
    rules: {
      "type-enum": [2, "always", policy.types.map(({ value }) => value)],
      "type-empty": [2, "never"],
      "subject-empty": [2, "never"],
      [SCOPE_TYPE_RULE]: [2, "always"],
      [SUBJECT_EMOJI_RULE]: [2, "always"],
      [SUBJECT_LENGTH_RULE]: [2, "always"],
    },
    prompt,
  });
}

module.exports = {
  createCommitlintConfig,
  validateScopeForType,
  validateSubjectEmoji,
  validateSubjectLength,
};
