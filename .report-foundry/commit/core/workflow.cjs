"use strict";

/**
 * 提交上下文编排层。
 *
 * 统一上下文是这个模块的核心数据契约：
 *   - staged：暂存文件与 diff；
 *   - rule：只反映路径规则，不受 CZG_* 或 AI 覆盖影响；
 *   - commit：应用所有覆盖后的最终答案；
 *   - interaction：skip 问题、scope 候选和 warning。
 *
 * 本模块负责读取环境变量、选择 AI/规则优先级、组织 Prompt 请求，并把最终上下文序列化
 * 给 czg 子进程；Git 读取、纯规则匹配、AI 文本解析分别留在独立模块。
 */

const { readStagedFiles } = require("./context.cjs");
const {
  resolveCommitContext,
  createScopeOptions,
  allowedScopeValues,
  scopesForTypeContext,
  forbiddenScopesForTypeContext,
} = require("./resolver.cjs");
const { buildAiPrompt, normalizeLanguageMode } = require("../ai/prompt.cjs");
const { parseAiResponse, normalizeScope } = require("../ai/parser.cjs");
const { allTypeEmojis } = require("./emoji.cjs");

const CONTEXT_ENV = "CZG_COMMIT_CONTEXT";

/**
 * 把稳定的 CZG_* 环境变量转换为 resolver 覆盖对象。
 *
 * 空字符串仍表示“未覆盖”；布尔值只接受明确的 1/0，避免把任意非空文本误判为 true。
 *
 * @param {NodeJS.ProcessEnv} [env] 环境变量
 * @returns {object} resolver overrides
 */
function readEnvironmentOverrides(env = process.env) {
  const overrides = {
    type: String(env.CZG_TYPE || "").trim(),
    scope: String(env.CZG_SCOPE || "").trim(),
    subject: String(env.CZG_SUBJECT || "").trim(),
    body: String(env.CZG_BODY || "").trim(),
    noRules: env.CZG_NO_RULES === "1",
    scopeMode: env.CZG_SCOPE_MODE,
    typeMode: env.CZG_TYPE_MODE,
    manualType: env.CZG_AI_MANUAL_TYPE === "1",
    manualScope: env.CZG_AI_MANUAL_SCOPE === "1",
  };
  if (env.CZG_MARK_BREAKING === "1") overrides.breaking = true;
  if (env.CZG_MARK_BREAKING === "0") overrides.breaking = false;
  return overrides;
}

/**
 * 将 CZG_ISSUES 写入上下文，并跳过重复的 footer 问题。
 *
 * 返回新对象而不是原地修改，确保调用方持有的纯规则上下文不会被意外污染。
 *
 * @param {object} context 统一上下文
 * @param {unknown} issues Issue 引用文本
 * @returns {object} 更新后的上下文
 */
function withIssues(context, issues) {
  const value = String(issues || "").trim();
  if (!value) return context;

  const skip = new Set(context.interaction.skip);
  skip.add("footerPrefix");
  skip.add("footer");
  return {
    ...context,
    commit: {
      ...context.commit,
      footer: value,
    },
    interaction: {
      ...context.interaction,
      skip: [...skip],
    },
  };
}

/**
 * 在 type 已经确定后重新解析该 type 对应的规则包。
 *
 * 首轮解析可能处于“多 type 冲突”状态，此时代码不能猜任何一条 type 的 breaking、
 * footer 或 subject 默认值。选定 type 后重新解析，可以恢复该 type 下所有同类型规则
 * 的合并结果，然后再叠加 AI 和显式覆盖。
 *
 * @param {object} options
 * @param {object} options.policy 提交策略
 * @param {object} options.context 首轮上下文
 * @param {string} options.diff 本次 diff
 * @param {string} options.type 最终选定的 type
 * @param {NodeJS.ProcessEnv} options.env 环境变量
 * @returns {object} 该 type 对应的新上下文
 */
function resolveSelectedTypeContext({ policy, context, diff, type, env }) {
  if (!type) return context;
  const selected = resolveCommitContext({
    policy,
    files: context.staged.files,
    diff,
    overrides: {
      ...readEnvironmentOverrides(env, policy),
      type,
    },
  });
  return withIssues(selected, env.CZG_ISSUES);
}

/**
 * 准备统一提交上下文。
 *
 * 数据来源优先级：显式 staged 对象 > 显式 files/diff > 读取 Git 暂存区。解析完成后
 * 再叠加 CZG_ISSUES，并把规则层 warning 输出到 stderr（不污染 stdout）。
 *
 * @param {object} options
 * @param {object} options.policy 提交策略
 * @param {{files?: string[], diff?: string}} [options.staged] 预读取的 staged 数据
 * @param {string[]} [options.files] 暂存文件
 * @param {string} [options.diff] diff
 * @param {NodeJS.ProcessEnv} [options.env] 环境变量
 * @returns {object} 统一上下文
 */
function prepareContext({ policy, staged, files, diff = "", env = process.env }) {
  const stagedFiles = staged ? staged.files || [] : files || readStagedFiles();
  const stagedDiff = staged ? staged.diff || "" : diff;
  const context = withIssues(
    resolveCommitContext({
      policy,
      files: stagedFiles,
      diff: stagedDiff,
      overrides: readEnvironmentOverrides(env),
    }),
    env.CZG_ISSUES,
  );

  for (const warning of context.interaction.warnings) {
    console.warn(warning);
  }
  return context;
}

/**
 * 序列化上下文给 czg 子进程。
 *
 * diff 可能很大且已经完成 AI 分析，因此不随环境变量传递；其余字段必须完整保留，保证
 * commit.cjs 与 czg/commitlint 看到同一份默认值和 skip 状态。
 *
 * @param {object} context 统一上下文
 * @returns {string} JSON 字符串
 */
function serializeContext(context) {
  return JSON.stringify({
    ...context,
    staged: {
      ...context.staged,
      diff: "",
    },
  });
}

/**
 * 解析并校验来自 CZG_COMMIT_CONTEXT 的上下文。
 *
 * 只有 `commit` 和 `interaction` 都存在时才视为有效；其余字段用稳定默认值重建，避免
 * 旧版本或外部注入的残缺 JSON 让后续代码访问 undefined。
 *
 * @param {unknown} value 环境变量值
 * @returns {object|null} 规范化上下文或 null
 */
function parseContext(value) {
  if (!value || typeof value !== "string") return null;
  try {
    const context = JSON.parse(value);
    if (
      !context ||
      typeof context !== "object" ||
      !context.commit ||
      typeof context.commit !== "object" ||
      !context.interaction ||
      typeof context.interaction !== "object"
    ) {
      return null;
    }
    return {
      staged: {
        files: Array.isArray(context.staged?.files) ? context.staged.files : [],
        diff: "",
      },
      rule: context.rule || {
        matched: [],
        name: "",
        type: "",
        scope: [],
        subject: "",
        breaking: undefined,
      },
      commit: {
        type: context.commit.type || "",
        scope: context.commit.scope || "",
        subject: context.commit.subject || "",
        body: context.commit.body || "",
        breaking: context.commit.breaking,
        footer: context.commit.footer || "",
      },
      interaction: {
        skip: Array.isArray(context.interaction.skip) ? context.interaction.skip : [],
        typeInteractive: context.interaction.typeInteractive === true,
        typeMode: context.interaction.typeMode || "matched",
        candidates: context.interaction.candidates || {},
        warnings: Array.isArray(context.interaction.warnings) ? context.interaction.warnings : [],
      },
    };
  } catch {
    return null;
  }
}

/**
 * 优先复用环境中的序列化上下文，否则根据当前暂存区重新解析。
 *
 * @param {NodeJS.ProcessEnv} [env] 环境变量
 * @param {object} [options] prepareContext 参数
 * @returns {object} 统一上下文
 */
function contextFromEnvironment(env = process.env, { policy, staged, files, diff } = {}) {
  return parseContext(env[CONTEXT_ENV]) || prepareContext({ policy, staged, files, diff, env });
}

/**
 * 规范化 AI 覆盖优先级。
 *
 * 只有显式值 `ai` 允许 AI 覆盖规则；其他值一律由规则优先。
 *
 * @param {unknown} value CZG_AI_*_PRIORITY
 * @returns {"rule"|"ai"} 优先级
 */
function normalizePriority(value) {
  return String(value || "rule").toLowerCase() === "ai" ? "ai" : "rule";
}

/**
 * 解释 CZG_AI_BILINGUAL 语言模式。
 *
 * 0：英文；1：中文；2：中英双语。空值默认双语。
 *
 * @param {unknown} value 环境变量
 * @returns {"en"|"zh"|"bilingual"} 语言模式
 */
function languageMode(value) {
  return normalizeLanguageMode(value);
}

/**
 * 兼容旧调用方的布尔语义。
 *
 * @param {unknown} value 环境变量
 * @returns {boolean} 是否要求中英双语
 */
function bilingualEnabled(value) {
  return languageMode(value) === "bilingual";
}

/**
 * 计算发送给 AI 的 subject 长度上限。
 *
 * czg 可能传入很大的内部默认上限；超过 policy 阈值的值不予采信，回退到 policy 尺寸。
 *
 * @param {object} policy 提交策略
 * @returns {number} subject 字符上限
 */
function subjectLimit(policy) {
  const value = Number(policy.ai.subjectLimit);
  const threshold = Number(policy.ai.subjectLimitThreshold);
  return !value || value > threshold ? policy.ai.subjectLimit : value;
}

/**
 * 提取当前上下文中的 scope 冲突候选。
 *
 * @param {object} context 统一上下文
 * @returns {object[]} scope 候选列表
 */
function scopeCandidates(context) {
  const candidates = context.interaction.candidates;
  return candidates?.scope || [];
}

/**
 * 提取按 type 隔离的 scope 候选。
 *
 * 仅当 type 冲突时存在；普通单 type 流程继续使用扁平的 scope 候选。
 *
 * @param {object} context 统一上下文
 * @returns {object|null} type -> scope 候选
 */
function scopeCandidatesByType(context) {
  return context.interaction.candidates?.scopeByType || null;
}

/**
 * 计算本次 AI 请求允许选择的 type。
 *
 * type 已通过 CZG_TYPE 或 fixedType 固定时只暴露该值；自动模式优先使用路径规则命中的
 * type，只有完全没有规则命中时才回退到 policy 的完整类型列表。
 *
 * @param {object} policy 提交策略
 * @param {object} context 统一上下文
 * @param {NodeJS.ProcessEnv} env 环境变量
 * @param {string} [fixedType] 固定 type
 * @returns {string[]} 可用 type
 */
function aiTypeValues(policy, context, env, fixedType = "") {
  if (fixedType) return [fixedType];
  const explicitType = String(env.CZG_TYPE || "").trim();
  if (explicitType) return [explicitType];
  const matchedTypes = [...new Set(context.rule.matched.map(({ type }) => type).filter(Boolean))];
  return matchedTypes.length > 0 ? matchedTypes : policy.types.map(({ value }) => value);
}

/**
 * 请求一次 AI 生成并解析结果。
 *
 * fixedType 用于“type 已确定，仅重试 scope”的场景；此时只向模型暴露该 type 以及其
 * 专属 scope，避免模型再次改变已经确认的提交类型。
 *
 * @param {object} options
 * @param {object} options.policy 提交策略
 * @param {object} options.context 统一上下文
 * @param {string} options.diff diff 文本
 * @param {object} options.settings AI 设置
 * @param {Function} options.request 请求函数
 * @param {string} [options.fixedType] 固定的 type
 * @param {object|null} [options.scopeOptions] czg scope 配置
 * @param {string[]|null} [options.scopeValues] 已计算的可选 scope
 * @param {"rule"|"ai"} [options.typePriority] type 优先级
 * @param {"rule"|"ai"} [options.scopePriority] scope 优先级
 * @param {NodeJS.ProcessEnv} [options.env] 环境变量
 * @returns {Promise<{type: string, scope: string, subject: string, body: string}>}
 *   AI 解析结果
 */
async function requestGeneratedCommit({
  policy,
  context,
  diff,
  settings,
  request,
  fixedType = "",
  scopeOptions = null,
  scopeValues = null,
  typePriority = "rule",
  scopePriority = "rule",
  env = process.env,
}) {
  const types = aiTypeValues(policy, context, env, fixedType);
  const selectedType = fixedType || String(env.CZG_TYPE || "").trim();
  const options =
    scopeOptions ||
    createScopeOptions(policy, scopeCandidates(context), scopeCandidatesByType(context));
  const scopes = scopeValues || allowedScopeValues(options);
  const separator = policy.scopeEnumSeparator || ",";
  const question = buildAiPrompt({
    policy,
    context,
    diff,
    types,
    scopes,
    scopeOverrides: selectedType ? { [selectedType]: scopes } : options.scopeOverrides,
    defaultType: selectedType || context.commit.type || context.rule.type,
    defaultScope: context.commit.scope || context.rule.scope.join(separator),
    maxSubjectLength: subjectLimit(policy),
    language: languageMode(env.CZG_AI_BILINGUAL),
    typePriority,
    scopePriority,
  });
  const content = await request({ settings, question });
  const result = parseAiResponse(content, types, allTypeEmojis(policy));
  if (!result.subject) throw new Error("AI 返回了空摘要");
  return result;
}

/**
 * 按最终 type/scope 优先级选择 type。
 *
 * 顺序：环境变量 CZG_TYPE > AI（仅 ai 优先级）> 规则 > AI 回退。
 *
 * @param {object} options
 * @param {NodeJS.ProcessEnv} options.env 环境变量
 * @param {"rule"|"ai"} options.typePriority type 优先级
 * @param {string} options.ruleType 规则选出的 type
 * @param {string} options.generatedType AI 返回的 type
 * @returns {string} 最终 type
 */
function resolveGeneratedType({ env, typePriority, ruleType, generatedType }) {
  return (
    String(env.CZG_TYPE || "").trim() ||
    (typePriority === "ai" ? generatedType : "") ||
    ruleType ||
    generatedType
  );
}

/**
 * 按最终 type/scope 优先级选择 scope，并在需要时重试一次。
 *
 * 首次 AI 结果可能给出了当前 type 下无效的 scope；如果规则也没有提供有效 scope，就
 * 固定 type 再请求一次。重试失败不会中断提交流程，最终由用户在 czg 中手动选择。
 *
 * @param {object} options
 * @param {object} options.policy 提交策略
 * @param {object} options.context 统一上下文
 * @param {string} options.diff diff
 * @param {object} options.settings AI 设置
 * @param {Function} options.request 请求函数
 * @param {NodeJS.ProcessEnv} options.env 环境变量
 * @param {string} options.resolvedType 已确定 type
 * @param {string} options.generatedScope AI 首次返回 scope
 * @param {string} options.ruleScope 规则 scope
 * @param {"rule"|"ai"} options.scopePriority scope 优先级
 * @returns {Promise<{resolvedScope: string, typeScopes: string[]}>}
 *   最终 scope 与该 type 下的允许值
 */
async function resolveGeneratedScope({
  policy,
  context,
  diff,
  settings,
  request,
  env,
  resolvedType,
  generatedScope,
  ruleScope,
  scopePriority,
}) {
  const typeScopes = scopesForTypeContext(policy, context, resolvedType, {
    includeCommitScope: true,
  });
  const forbiddenScopes = forbiddenScopesForTypeContext(policy, context, resolvedType, {
    includeCommitScope: true,
  });
  const aiScope = parseAiScope(policy, generatedScope, typeScopes, forbiddenScopes);
  const ruleScopeForType = parseRuleScope(policy, ruleScope, typeScopes);
  let retriedScope = aiScope;

  if (!retriedScope && !ruleScopeForType && resolvedType && typeScopes.length > 0) {
    try {
      const scopeResult = await requestGeneratedCommit({
        policy,
        context,
        diff,
        settings,
        request,
        fixedType: resolvedType,
        scopeValues: typeScopes,
        typePriority: "rule",
        scopePriority: "ai",
        env,
      });
      retriedScope = parseAiScope(policy, scopeResult.scope, typeScopes, forbiddenScopes);
    } catch {
      // 重试只用于提高命中率；失败时保留手动选择作为最终回退。
    }
  }

  return {
    resolvedScope:
      String(env.CZG_SCOPE || "").trim() ||
      (scopePriority === "ai" ? retriedScope : "") ||
      ruleScopeForType ||
      retriedScope,
    typeScopes,
  };
}

/**
 * 将 AI 结果合并到上下文。
 *
 * subject 始终采用 AI 结果；body 只有用户在 CZG_BODY 中显式提供时才保留规则/人工值。
 *
 * @param {object} options
 * @param {object} options.context 原上下文
 * @param {string} options.diff 本次分析的 diff
 * @param {object} options.generated AI 解析结果
 * @param {string} options.type 最终 type
 * @param {string} options.scope 最终 scope
 * @param {NodeJS.ProcessEnv} options.env 环境变量
 * @returns {object} 新上下文
 */
function mergeGeneratedCommit({ context, diff, generated, type, scope, env }) {
  return {
    ...context,
    staged: {
      ...context.staged,
      diff,
    },
    commit: {
      ...context.commit,
      type,
      scope,
      subject: generated.subject,
      body: !env.CZG_BODY && generated.body ? generated.body : context.commit.body,
    },
    interaction: {
      ...context.interaction,
      skip: [...context.interaction.skip],
      warnings: [...(context.interaction.warnings || [])],
    },
  };
}

/**
 * 根据最终答案更新交互问题。
 *
 * breaking/footer 的 skip 由 resolver 按最终 type 计算；这里只处理 AI 已经确定的
 * type/scope/subject/body。body 只有 AI 真正返回内容时才跳过，footer 不再被 AI
 * 流程无条件隐藏。
 *
 * @param {object} context 合并 AI 结果后的上下文
 * @param {object} options
 * @param {NodeJS.ProcessEnv} options.env 环境变量
 * @param {object} options.generated AI 解析结果
 * @param {string[]} options.typeScopes 当前 type 的允许 scope
 * @param {string} options.resolvedScope 最终 scope
 * @returns {object} 更新后的上下文
 */
function applyAiInteractionPolicy(context, { env, generated, typeScopes, resolvedScope }) {
  const skip = new Set(context.interaction.skip);
  const warnings = [...context.interaction.warnings];
  const explicitType = String(env.CZG_TYPE || "").trim();
  const explicitScope = String(env.CZG_SCOPE || "").trim();
  const manualType = env.CZG_AI_MANUAL_TYPE === "1";
  const typeSelectionRequired =
    !explicitType && (context.interaction.typeInteractive === true || manualType);
  const scopeSelectionRequired =
    !explicitScope && (typeSelectionRequired || env.CZG_AI_MANUAL_SCOPE === "1");

  if (typeSelectionRequired) {
    // 需要用户选择 type 时，scope 必须等 type 选定后再选，避免沿用另一个 type 的答案。
    skip.delete("type");
  } else if (context.commit.type) {
    skip.add("type");
  }
  if (scopeSelectionRequired) skip.delete("scope");
  if (explicitScope || (!scopeSelectionRequired && context.commit.scope)) skip.add("scope");

  if (context.commit.subject) skip.add("subject");
  if (generated.body) skip.add("body");

  if (!typeSelectionRequired && !resolvedScope && typeScopes.length > 0) {
    warnings.push(
      `[czg-ai] AI 已选择 type=${context.commit.type}，但未返回有效 scope，请手动选择。`,
    );
  }

  return {
    ...context,
    commit: {
      ...context.commit,
      scope: typeSelectionRequired && !explicitScope && !manualType ? "" : context.commit.scope,
    },
    interaction: {
      ...context.interaction,
      typeInteractive: typeSelectionRequired || context.interaction.typeInteractive,
      skip: [...skip],
      warnings,
    },
  };
}

/**
 * 使用 AI 摘要增强统一上下文。
 *
 * 本函数只负责编排；Prompt 构造、HTTP 请求和响应解析分别由 ai/ 和调用方注入。任何
 * 单次 scope 重试失败都不会向上抛出，真正需要回退普通模式的是首次生成失败。
 *
 * @param {object} options
 * @param {object} options.policy 提交策略
 * @param {object} options.context 统一上下文
 * @param {string} options.diff diff
 * @param {object} options.settings AI 设置
 * @param {Function} options.request 请求函数
 * @param {NodeJS.ProcessEnv} [options.env] 环境变量
 * @returns {Promise<object>} 增强后的统一上下文
 */
async function enrichWithAi({ policy, context, diff, settings, request, env = process.env }) {
  const separator = policy.scopeEnumSeparator || ",";
  const typePriority = normalizePriority(env.CZG_AI_TYPE_PRIORITY);
  const scopePriority = normalizePriority(env.CZG_AI_SCOPE_PRIORITY);
  const ruleType = String(context.rule.type || "").trim();
  const explicitType = String(env.CZG_TYPE || "").trim();
  const scopeOptions = createScopeOptions(
    policy,
    scopeCandidates(context),
    scopeCandidatesByType(context),
  );
  const promptType =
    explicitType ||
    (context.interaction.typeInteractive === true
      ? ""
      : String(context.commit.type || ruleType || "").trim());
  const availableScopes = promptType
    ? scopesForTypeContext(policy, context, promptType, { includeCommitScope: true })
    : [
        ...new Set([
          ...allowedScopeValues(scopeOptions),
          ...context.commit.scope
            .split(separator)
            .map((value) => value.trim())
            .filter(Boolean),
        ]),
      ];
  const generated = await requestGeneratedCommit({
    policy,
    context,
    diff,
    settings,
    request,
    fixedType: promptType,
    scopeOptions,
    scopeValues: availableScopes,
    typePriority,
    scopePriority,
    env,
  });
  const aiTypeSelected = typePriority === "ai" && Boolean(String(generated.type || "").trim());
  const manualType = env.CZG_AI_MANUAL_TYPE === "1";
  const typeSelectionRequired =
    !explicitType &&
    (manualType || (context.interaction.typeInteractive === true && !aiTypeSelected));
  const resolvedType = resolveGeneratedType({
    env,
    typePriority,
    ruleType,
    generatedType: generated.type,
  });
  const baseContext =
    typeSelectionRequired && !manualType
      ? context
      : resolveSelectedTypeContext({
          policy,
          context,
          diff,
          type: resolvedType,
          env,
        });
  let resolvedScope =
    String(env.CZG_SCOPE || "").trim() || (typeSelectionRequired ? baseContext.commit.scope : "");
  let typeScopes = [];
  if (!typeSelectionRequired) {
    const scopeResult = await resolveGeneratedScope({
      policy,
      context: baseContext,
      diff,
      settings,
      request,
      env,
      resolvedType,
      generatedScope: generated.scope,
      ruleScope: baseContext.commit.scope,
      scopePriority,
    });
    resolvedScope = scopeResult.resolvedScope;
    typeScopes = scopeResult.typeScopes;
  }
  const merged = mergeGeneratedCommit({
    context: baseContext,
    diff,
    generated,
    type: resolvedType,
    scope: resolvedScope,
    env,
  });

  return applyAiInteractionPolicy(merged, {
    env,
    generated,
    typeScopes,
    resolvedScope,
  });
}

/**
 * 校验 AI scope，并阻止借用其他 type 已占用的 scope。
 *
 * @param {object} policy 提交策略
 * @param {string} value AI 返回 scope
 * @param {string[]} scopes 当前 type 允许 scope
 * @param {string[]} forbiddenScopes 当前 type 禁用的其他 type scope
 * @returns {string} 有效 scope 或空字符串
 */
function parseAiScope(policy, value, scopes, forbiddenScopes = []) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const separator = policy.scopeEnumSeparator || ",";
  const parts = raw
    .split(separator)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return "";

  const allowed = new Map(scopes.map((scope) => [scope.toLowerCase(), scope]));
  const forbidden = new Set(forbiddenScopes.map((scope) => scope.toLowerCase()));
  const strict = scopes.length > 0;
  const normalized = parts.map((part) => {
    const key = part.toLowerCase();
    if (forbidden.has(key) && !allowed.has(key)) return "";
    if (strict && !allowed.has(key)) return "";
    return allowed.get(key) || part;
  });
  return normalized.every(Boolean) ? normalized.join(separator) : "";
}

/**
 * 校验规则 scope。
 *
 * `defaultScopeOverrides` 是默认菜单而不是强制白名单，因此路径规则可以声明自定义
 * scope；规则本身是受信任的仓库配置，不应被菜单值反向丢弃。
 *
 * @param {object} policy 提交策略
 * @param {string} value 规则 scope
 * @param {string[]} scopes 当前 type 允许 scope
 * @returns {string} 有效 scope 或空字符串
 */
function parseRuleScope(policy, value, scopes) {
  return normalizeScope(value, scopes, policy.scopeEnumSeparator || ",", true);
}

module.exports = {
  CONTEXT_ENV,
  readEnvironmentOverrides,
  prepareContext,
  contextFromEnvironment,
  serializeContext,
  parseContext,
  enrichWithAi,
  normalizePriority,
  languageMode,
  bilingualEnabled,
};
