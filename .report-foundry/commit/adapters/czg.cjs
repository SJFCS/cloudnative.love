"use strict";

const { definePrompt } = require("cz-git");
const { typeEmoji } = require("../core/emoji.cjs");

/**
 * czg 适配层。
 *
 * 统一上下文是唯一输入；本模块把其中的规则默认值、交互 skip、scope 候选和 Issue 前缀
 * 转换为 cz-git prompt。这里不读取环境变量，也不发起 AI 请求，因而可与 commitlint
 * 配置一起做纯函数式测试。
 */

const { buildAiPrompt } = require("../ai/prompt.cjs");
const { createContextScopeOptions } = require("../core/resolver.cjs");
const { formatMessage, subjectMessage, scopeMessage } = require("../core/message.cjs");

/**
 * 处理 cz-git 内置 AI 回调。
 *
 * 本仓库的主 AI 流程已在 workflow 层完成，这里仅保留 czg 配置兼容性。过大的
 * maxSubjectLength 通常是 czg 的内部上限，不直接采用，而是回退到 policy 的目标值。
 *
 * @param {object} policy 提交策略
 * @param {object} context 统一上下文
 * @param {object} [question] cz-git 提供的问题上下文
 * @returns {string} AI Prompt
 */
function buildAiQuestion(policy, context, question = {}) {
  const proposedLimit = Number(question.maxSubjectLength);
  const maxSubjectLength =
    !proposedLimit || proposedLimit > policy.ai.subjectLimitThreshold
      ? policy.ai.subjectLimit
      : proposedLimit;

  return buildAiPrompt({
    policy,
    context,
    diff: question.diff || "",
    types: question.types || policy.types.map(({ value }) => value),
    scopes: question.scopes || [],
    scopeOverrides: question.scopeOverrides || policy.defaultScopeOverrides,
    defaultType: question.defaultType || question.type || context.commit.type || context.rule.type,
    defaultScope: question.defaultScope || context.commit.scope,
    maxSubjectLength,
    language: question.bilingual === false ? "zh" : "bilingual",
    typePriority: question.typePriority,
    scopePriority: question.scopePriority,
  });
}

/**
 * 构造 czg 提示文案。
 *
 * type 上下文提示、subject 和 footer 文案会读取 context，以展示规则/AI 已经确定的
 * 默认值；其余文案是稳定的交互说明，集中在一处便于统一调整。
 *
 * @param {object} policy 提交策略
 * @param {object} context 统一上下文
 * @returns {object} cz-git messages 配置
 */
function createPromptMessages(policy, context) {
  return {
    type: "选择本次提交的变更类型：",
    scope: (answers) => scopeMessage(policy, context, answers),
    customScope: "输入本次变更的组件/范围：",
    subject: (answers) => subjectMessage(policy, context, answers),
    body: '补充详细的变更说明（可选），使用 "|" 换行：\n',
    markBreaking: "是否包含破坏性变更？（在 Commit Header 中添加 !，默认 N）",
    breaking: '请列出破坏性变更（可选），使用 "|" 换行：\n',
    footerPrefixesSelect: `选择关联的 ISSUE 前缀（可选，比如：${policy.issuePrefixHint}）：`,
    customFooterPrefix: "输入 ISSUE 前缀（如 closes 、 refs ）：",
    footer: "关联的 ISSUE（可选，格式如 closes #31支持多个, refs #34；留空跳过）：\n",
    generatingByAI: "正在通过 AI 生成提交描述...",
    generatedSelectByAI: "选择 AI 生成的提交描述：",
    confirmCommit: "确认使用以上提交信息吗？",
  };
}

/**
 * 生成 type 选择菜单。
 *
 * typeMode 只影响“已经发生 type 冲突”时的菜单范围：matched 收窄到命中 type，
 * all 展示 policy.types。没有冲突或需要手动重选 type 时展示完整列表。
 *
 * @param {object} policy 提交策略
 * @param {object} context 统一上下文
 * @returns {object[]} cz-git types 配置
 */
function typePromptOptions(policy, context) {
  const promptTypes = (types) =>
    types.map(({ value, name }) => ({ value, name, emoji: typeEmoji(policy, value) }));
  const candidates = context.interaction.candidates?.type || [];
  if (
    context.interaction.typeInteractive !== true ||
    context.interaction.typeMode !== "matched" ||
    candidates.length < 2
  ) {
    return promptTypes(policy.types);
  }

  const values = new Set(candidates);
  const matchedTypes = policy.types.filter(({ value }) => values.has(value));
  return promptTypes(matchedTypes.length > 0 ? matchedTypes : policy.types);
}

/**
 * 将统一上下文转换为 cz-git prompt 配置。
 *
 * footer 已存在时跳过 footerPrefix/footer；scope 冲突候选存在时使用候选列表，否则使用
 * policy 的默认 scopes。最终消息仍由 formatMessage 统一组合。
 *
 * @param {object} policy 提交策略
 * @param {object} context 统一上下文
 * @returns {object} cz-git prompt
 */
function createCzgPrompt(policy, context) {
  const scopePromptOptions = createContextScopeOptions(policy, context);
  const hasSelectedScope = String(context.commit.scope || "").trim().length > 0;
  const skip = new Set(context.interaction.skip);
  if (context.commit.footer) {
    skip.add("footerPrefix");
    skip.add("footer");
  }

  return definePrompt({
    alias: { fd: "docs: fix typos" },
    messages: createPromptMessages(policy, context),
    types: typePromptOptions(policy, context),
    useEmoji: policy.useEmoji,
    emojiAlign: "center",
    useAI: false,
    aiNumber: 1,
    aiQuestionCB: (question) => buildAiQuestion(policy, context, question),
    themeColorCode: "",
    scopes: scopePromptOptions.scopes,
    scopeOverrides: scopePromptOptions.scopeOverrides,
    enableMultipleScopes: true,
    scopeEnumSeparator: policy.scopeEnumSeparator,
    allowCustomScopes: true,
    allowEmptyScopes: true,
    customScopesAlign: hasSelectedScope ? "bottom" : "top",
    customScopesAlias: "自定义",
    emptyScopesAlias: "跳过",
    upperCaseSubject: null,
    markBreakingChangeMode: true,
    allowBreakingChanges: [],
    breaklineNumber: 100,
    breaklineChar: "|",
    skipQuestions: [...skip],
    issuePrefixes: policy.issuePrefixes,
    customIssuePrefixAlign: "top",
    emptyIssuePrefixAlias: "跳过",
    customIssuePrefixAlias: "自定义",
    allowCustomIssuePrefix: true,
    allowEmptyIssuePrefix: true,
    confirmColorize: true,
    maxHeaderLength: Infinity,
    maxSubjectLength: Infinity,
    minSubjectLength: 0,
    defaultBody: context.commit.body,
    defaultIssues: context.commit.footer,
    defaultType: context.commit.type,
    defaultScope: context.commit.scope,
    defaultSubject: context.commit.subject,
    formatMessageCB: (answers) => formatMessage(answers, { policy, context }),
  });
}

/**
 * 生成供 COMMITLINT_DEBUG 输出的诊断视图。
 *
 * 只包含定位规则、默认值和 skip 所需的稳定字段，避免把完整 diff 或敏感环境信息打印
 * 到终端。
 *
 * @param {object} context 统一上下文
 * @returns {object} 可 JSON 序列化的 prompt 状态
 */
function toPromptState(context) {
  return {
    rule: context.rule.name || "",
    type: context.commit.type,
    scope: context.commit.scope,
    body: context.commit.body,
    issues: context.commit.footer,
    defaultSubject: context.commit.subject,
    scopeCandidates: context.interaction.candidates?.scope || [],
    scopeCandidatesByType: context.interaction.candidates?.scopeByType || {},
    typeCandidates: context.interaction.candidates?.type || [],
    typeInteractive: context.interaction.typeInteractive,
    typeMode: context.interaction.typeMode,
    markBreaking: context.commit.breaking,
    skip: context.interaction.skip,
  };
}

module.exports = {
  createCzgPrompt,
  buildAiQuestion,
  toPromptState,
  typePromptOptions,
};
