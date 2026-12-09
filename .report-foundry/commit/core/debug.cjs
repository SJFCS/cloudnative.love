"use strict";

const { createContextScopeOptions, inspectRuleMatches } = require("./resolver.cjs");

const DEBUG_ENV = "CZG_DEBUG";

/**
 * 调试输出只读取这些提交相关变量。
 *
 * CZG_COMMIT_CONTEXT 可能很大，凭据变量则绝不能进入日志，因此两者都不在列表中。
 */
const DEBUG_ENV_KEYS = [
  "CZG_TYPE",
  "CZG_SCOPE",
  "CZG_SUBJECT",
  "CZG_BODY",
  "CZG_MARK_BREAKING",
  "CZG_ISSUES",
  "CZG_NO_RULES",
  "CZG_TYPE_MODE",
  "CZG_SCOPE_MODE",
  "CZG_AI_TYPE_PRIORITY",
  "CZG_AI_SCOPE_PRIORITY",
  "CZG_AI_MANUAL_TYPE",
  "CZG_AI_MANUAL_SCOPE",
  "CZG_AI_BILINGUAL",
  "CZG_NO_AI",
  "CZ_ALL_CHANGE_MODE",
  "CZG_NO_SPINNER",
  "COMMITLINT_DEBUG",
  DEBUG_ENV,
];

/**
 * 判断是否启用 czg 启动前诊断。
 *
 * @param {NodeJS.ProcessEnv} [env] 环境变量
 * @returns {boolean} 是否启用
 */
function isDebugEnabled(env = process.env) {
  return env[DEBUG_ENV] === "1";
}

/**
 * 提取可安全打印的提交环境变量。
 *
 * @param {NodeJS.ProcessEnv} env 环境变量
 * @returns {Record<string, string>} 已设置的调试白名单变量
 */
function visibleEnvironment(env) {
  const visible = {};
  for (const key of DEBUG_ENV_KEYS) {
    if (env[key] !== undefined) visible[key] = String(env[key]);
  }
  return visible;
}

/**
 * 合并 footer 自动跳过项，得到实际传给 czg 的 skipQuestions。
 *
 * @param {object} context 统一上下文
 * @returns {string[]} 实际跳过的问题
 */
function czgSkipQuestions(context) {
  const skip = new Set(context.interaction.skip);
  if (context.commit.footer) {
    skip.add("footerPrefix");
    skip.add("footer");
  }
  return [...skip];
}

/**
 * 生成 czg 启动前的诊断快照。
 *
 * 快照同时保留“纯路径规则结果”和“最终结果”，便于定位差异来自 AI、显式环境变量
 * 还是手动确认；不会包含 diff、API Key、Bitwarden 会话或完整的内部上下文。
 *
 * @param {object} options
 * @param {object} options.policy 提交策略
 * @param {object} options.context 统一上下文
 * @param {NodeJS.ProcessEnv} [options.env] 环境变量
 * @param {string} [options.phase] 当前阶段
 * @returns {object} 可 JSON 序列化的诊断快照
 */
function createCzgDebugSnapshot({ policy, context, env = process.env, phase = "rules" }) {
  const disabled = env.CZG_NO_RULES === "1";
  const rules = inspectRuleMatches(policy.pathRules?.rules || [], context.staged.files, disabled);
  const matchedRules = rules.filter(({ matched }) => matched);
  const scopeOptions = createContextScopeOptions(policy, context);

  return {
    phase,
    pathRules: {
      typeMode: policy.pathRules?.typeMode,
      scopeMode: policy.pathRules?.scopeMode,
      disabled,
    },
    environment: visibleEnvironment(env),
    internalContextInjected: Boolean(env.CZG_COMMIT_CONTEXT),
    stagedFiles: context.staged.files,
    matchedRules: matchedRules.map(({ name }) => name),
    matchedTypes: [...new Set(matchedRules.map(({ type }) => type).filter(Boolean))],
    rules,
    ruleResult: {
      ...context.rule,
      breaking: context.rule.breaking ?? null,
    },
    final: {
      ...context.commit,
      breaking: context.commit.breaking ?? null,
    },
    interaction: context.interaction,
    czgPrompt: {
      defaultType: context.commit.type,
      defaultScope: context.commit.scope,
      defaultSubject: context.commit.subject,
      defaultBody: context.commit.body,
      defaultIssues: context.commit.footer,
      markBreaking: context.commit.breaking ?? null,
      scopes: scopeOptions.scopes,
      scopeOverrides: scopeOptions.scopeOverrides,
      skipQuestions: czgSkipQuestions(context),
    },
  };
}

/**
 * 把诊断快照写入 stderr。
 *
 * @param {object} snapshot 诊断快照
 * @param {(message: string) => void} [write] 输出函数，测试时可替换
 * @returns {void}
 */
function printCzgDebugSnapshot(snapshot, write = console.error) {
  write(
    `[czg-debug] czg 启动前诊断（phase=${snapshot.phase}）\n${JSON.stringify(snapshot, null, 2)}`,
  );
}

module.exports = {
  DEBUG_ENV,
  DEBUG_ENV_KEYS,
  createCzgDebugSnapshot,
  isDebugEnabled,
  printCzgDebugSnapshot,
  visibleEnvironment,
};
