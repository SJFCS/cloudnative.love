"use strict";

const path = require("node:path");

/**
 * 纯规则解析层。
 *
 * 输入暂存文件、diff 和显式覆盖项，输出 workflow、czg 与 AI 共用的统一上下文。这里
 * 不读取 process.env、不执行 Git，也不依赖 czg 或 commitlint，因此可以独立测试。
 *
 * 规则是否命中只看是否需要至少一个暂存文件匹配 include 且未被 exclude 排除。
 * 不存在“部分命中”这种中间状态，否则 type 冲突和 scope 候选都会失真。
 *
 * 状态机分为四个阶段：
 *   1. 收集命中的规则，并按 type 分组；
 *   2. 解析 type：唯一 type 自动选择，多 type 冲突才保留交互；
 *   3. 解析 scope：只从当前 type 的规则中取候选，不同 type 的 scope 完全隔离；
 *   4. 生成 rule / commit / interaction 三个稳定视图。
 *
 * typeMode 只决定 type 冲突时菜单显示“命中 type”还是“完整 type 列表”，不参与判断
 * 是否需要交互。这样单 type 不会被展示模式意外变成手动选择。
 */

const DEFAULT_SCOPE_MODE = "candidates";
const SCOPE_MODES = new Set(["candidates", "first", "join"]);
const DEFAULT_TYPE_MODE = "matched";
const TYPE_MODES = new Set(["matched", "all"]);

/**
 * 把单值或数组统一为过滤后的数组。
 *
 * @param {unknown} value 任意输入
 * @returns {unknown[]} 数组副本或单元素数组
 */
function asArray(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  return value ? [value] : [];
}

/**
 * 把逗号分隔文本或数组转换为去空白列表。
 *
 * @param {unknown} value 输入值
 * @returns {string[]} 非空文本列表
 */
function toList(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * 递归收集 scope 值，支持字符串、数组和 `{name}` / `{value}` 对象。
 *
 * @param {unknown} value scope 输入
 * @param {Set<string>} [values] 累积集合
 * @returns {Set<string>} 去重后的 scope 集合
 */
function collectScopes(value, values = new Set()) {
  if (value instanceof Set) {
    value.forEach((item) => {
      collectScopes(item, values);
    });
    return values;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => {
      collectScopes(item, values);
    });
    return values;
  }
  if (value && typeof value === "object") {
    return collectScopes(value.value || value.name, values);
  }
  const text = String(value || "").trim();
  if (text) values.add(text);
  return values;
}

/**
 * 根据冲突规则候选生成 czg scope 选项。
 *
 * 存在候选时只暴露规则推导出的 scope，避免回退到无关的默认 scope。type 冲突时每个
 * 命中 type 都写入 scopeOverrides，即使候选为空也要显式写入，防止 czg 回退后把其他
 * type 的 scope 暴露给当前 type。
 *
 * @param {object} policy 提交策略
 * @param {Array<{name: string, description?: string}>} [candidates] 冲突候选
 * @param {object|null} [candidatesByType] 按 type 隔离的冲突候选
 * @returns {{scopes: unknown[], scopeOverrides: object}} czg scope 配置
 */
function toScopeChoices(candidates) {
  return candidates.map(({ name, description }) => ({
    name: description ? `${name} — ${description}` : name,
    value: name,
  }));
}

function createScopeOptions(policy, candidates = [], candidatesByType = null) {
  if (candidatesByType && Object.keys(candidatesByType).length > 0) {
    const typeOverrides = {};
    for (const [type, typeCandidates] of Object.entries(candidatesByType)) {
      typeOverrides[type] = toScopeChoices(typeCandidates);
    }
    return {
      scopes: policy.defaultScopes,
      scopeOverrides: {
        ...(policy.defaultScopeOverrides || {}),
        ...typeOverrides,
      },
    };
  }

  const choices = toScopeChoices(candidates);
  if (choices.length > 0) {
    return { scopes: choices, scopeOverrides: {} };
  }
  return {
    scopes: policy.defaultScopes,
    scopeOverrides: policy.defaultScopeOverrides,
  };
}

/**
 * 把当前默认 scope 合并进菜单。
 *
 * type 已确定但 scope 问题被重新打开时，路径规则或 AI 给出的自定义 scope 可能不在
 * defaultScopeOverrides 中。此时必须把它补进该 type 的 scopeOverrides，否则 czg 只会
 * 显示“跳过”和“自定义”。
 *
 * @param {{scopes: unknown[], scopeOverrides: object}} options 原 scope 配置
 * @param {string} type 当前 type
 * @param {string[]} values 当前默认 scope
 * @returns {{scopes: unknown[], scopeOverrides: object}} 合并后的配置
 */
function includeScopeValues(options, type, values) {
  const names = [...collectScopes(values)];
  if (names.length === 0) return options;

  const mergeChoices = (existing) => {
    const choices = Array.isArray(existing) ? existing : [];
    const present = collectScopes(choices);
    return [
      ...choices,
      ...names.filter((name) => !present.has(name)).map((name) => ({ name, value: name })),
    ];
  };

  if (!type) {
    return {
      ...options,
      scopes: mergeChoices(options.scopes),
    };
  }

  return {
    ...options,
    scopeOverrides: {
      ...(options.scopeOverrides || {}),
      [type]: mergeChoices(options.scopeOverrides?.[type]),
    },
  };
}

/**
 * 根据统一上下文生成最终 scope 菜单。
 *
 * 同时合并 type 冲突候选、当前默认 scope 和 type 专属菜单，供 czg 与调试输出共用。
 *
 * @param {object} policy 提交策略
 * @param {object} context 统一上下文
 * @returns {{scopes: unknown[], scopeOverrides: object}} 最终 scope 配置
 */
function createContextScopeOptions(policy, context) {
  const separator = policy.scopeEnumSeparator || ",";
  const candidates = context.interaction?.candidates || {};
  return includeScopeValues(
    createScopeOptions(policy, candidates.scope || [], candidates.scopeByType || null),
    context.commit?.type || "",
    String(context.commit?.scope || "")
      .split(separator)
      .map((value) => value.trim())
      .filter(Boolean),
  );
}

/**
 * 汇总默认 scopes 与所有 type 专属 scopes。
 *
 * @param {{scopes: unknown[], scopeOverrides: object}} options scope 配置
 * @returns {string[]} 去重后的全部允许值
 */
function allowedScopeValues(options) {
  const values = collectScopes(options.scopes);
  for (const scopes of Object.values(options.scopeOverrides || {})) {
    collectScopes(scopes, values);
  }
  return [...values];
}

/**
 * 收集上下文中按 type 归属的 scope。
 *
 * 同时合并默认 type 菜单、已命中路径规则的 scope 和 type 冲突候选。执行结果只描述
 * 仓库已知的 scope，不会把用户临时输入的自定义 scope 当作其他 type 的专属值。
 *
 * @param {object} policy 提交策略
 * @param {object} context 统一上下文
 * @returns {Record<string, Set<string>>} type -> scope 集合
 */
function scopesByTypeFromContext(policy, context) {
  const byType = {};
  const add = (type, values) => {
    const key = String(type || "").trim();
    if (!key) return;
    if (!byType[key]) byType[key] = new Set();
    collectScopes(values, byType[key]);
  };

  for (const [type, values] of Object.entries(policy.defaultScopeOverrides || {})) {
    add(type, values);
  }
  for (const match of context.rule?.matched || []) {
    add(match.type, match.scopes);
  }
  for (const [type, values] of Object.entries(context.interaction?.candidates?.scopeByType || {})) {
    add(type, values);
  }
  return byType;
}

/**
 * 计算指定 type 可使用或已知的 scope。
 *
 * `policy.defaultScopes` 是所有 type 共用的基础 scope；type 专属值只来自该 type 的
 * 默认菜单、命中的路径规则和冲突候选。这样 AI 不会因为菜单里存在其他 type 的 scope
 * 就获得跨 type 选择权。
 *
 * @param {object} policy 提交策略
 * @param {object} context 统一上下文
 * @param {string} type 当前 type
 * @param {{includeCommitScope?: boolean}} [options] 是否把当前 commit scope 视为候选
 * @returns {string[]} 当前 type 的 scope
 */
function scopesForTypeContext(policy, context, type, { includeCommitScope = false } = {}) {
  const values = collectScopes(policy.defaultScopes);
  const byType = scopesByTypeFromContext(policy, context);
  collectScopes(byType[String(type || "").trim()], values);
  if (includeCommitScope) {
    const separator = policy.scopeEnumSeparator || ",";
    collectScopes(
      String(context.commit?.scope || "")
        .split(separator)
        .map((value) => value.trim())
        .filter(Boolean),
      values,
    );
  }
  return [...values];
}

/**
 * 计算指定 type 不应使用的已知 scope。
 *
 * 自定义 scope 仍然允许，但如果一个值已经被其他 type 的默
 * 认菜单或命中规则占用，就不能再被当前 type 借用。这个规则用于拦截
 * `fix(design)` 这类跨 type 结果，同时保留 `CZG_SCOPE=custom` 的能力。
 *
 * @param {object} policy 提交策略
 * @param {object} context 统一上下文
 * @param {string} type 当前 type
 * @param {{includeCommitScope?: boolean}} [options] 是否把当前 commit scope 视为候选
 * @returns {string[]} 当前 type 禁止使用的 scope
 */
function forbiddenScopesForTypeContext(policy, context, type, { includeCommitScope = false } = {}) {
  const allowed = new Set(
    scopesForTypeContext(policy, context, type, { includeCommitScope }).map((value) =>
      value.toLowerCase(),
    ),
  );
  const generic = new Set(
    [...collectScopes(policy.defaultScopes)].map((value) => value.toLowerCase()),
  );
  const known = new Map();
  for (const values of Object.values(scopesByTypeFromContext(policy, context))) {
    for (const value of values) {
      const key = value.toLowerCase();
      if (!known.has(key)) known.set(key, value);
    }
  }
  return [...known.entries()]
    .filter(([key]) => !allowed.has(key) && !generic.has(key))
    .map(([, value]) => value);
}

/**
 * 获取指定 type 可使用的 scope。
 *
 * 存在 type 专属配置时严格使用专属列表；否则允许全部默认 scope。调用方可用
 * hasScopeOverrideOptions() 判断“严格列表”还是“宽松回退”。
 *
 * @param {{scopes: unknown[], scopeOverrides: object}} options scope 配置
 * @param {string} type commit type
 * @returns {string[]} 允许的 scope 值
 */
function scopesForTypeOptions(options, type) {
  const overrides = options.scopeOverrides || {};
  if (type && Object.hasOwn(overrides, type)) {
    return [...collectScopes(overrides[type])];
  }
  return allowedScopeValues(options);
}

/**
 * 判断 type 是否在 scopeOverrides 中显式配置。
 *
 * @param {{scopeOverrides?: object}} options scope 配置
 * @param {string} type commit type
 * @returns {boolean} 是否存在专属 scope 配置
 */
function hasScopeOverrideOptions(options, type) {
  return Boolean(type && Object.hasOwn(options.scopeOverrides || {}, type));
}

/**
 * 将受限 glob 语法转换为 RegExp。
 *
 * 支持：
 *   - `*`：单层路径内任意字符；
 *   - `**`：跨目录任意字符；
 *   - `**\/`：零层或多层目录；
 *   - `?`：单个非斜杠字符。
 *
 * 该函数只在当前 Node 不提供 path.matchesGlob() 时作为后备实现。
 *
 * @param {string} pattern glob 模式
 * @returns {RegExp} 锚定到完整路径的正则
 */
function globToRegExp(pattern) {
  let source = "^";
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === "*") {
      if (pattern[index + 1] === "*") {
        index += 1;
        if (pattern[index + 1] === "/") {
          index += 1;
          source += "(?:.*/)?";
        } else {
          source += ".*";
        }
      } else {
        source += "[^/]*";
      }
    } else if (char === "?") {
      source += "[^/]";
    } else {
      source += char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`${source}$`);
}

/**
 * 判断文件是否匹配 glob，并优先使用 Node 内置实现。
 *
 * @param {string} file 文件路径
 * @param {string} pattern glob 模式
 * @returns {boolean} 是否匹配；异常输入视为不匹配
 */
function matchesPattern(file, pattern) {
  try {
    if (typeof path.matchesGlob === "function") {
      return path.matchesGlob(file, pattern);
    }
    const normalizedFile = file.replace(/\\/g, "/").replace(/^\.?\//, "");
    const normalizedPattern = pattern.replace(/\\/g, "/").replace(/^\.?\//, "");
    return globToRegExp(normalizedPattern).test(normalizedFile);
  } catch {
    return false;
  }
}

/**
 * 判断文件是否匹配 glob 列表中的任意一项。
 *
 * 同时测试相对路径和带前导斜杠的形式，兼容 Git 输出与 policy 中两种常见写法。
 *
 * @param {string} file 文件路径
 * @param {string[]|string} patterns glob 列表
 * @returns {boolean} 是否命中
 */
function matchesGlobList(file, patterns) {
  const values = [file, `/${file}`];
  return asArray(patterns).some((pattern) =>
    values.some((value) => matchesPattern(value, pattern)),
  );
}

/**
 * 判断一组暂存文件是否命中路径规则。
 *
 * `files` 中的 `!pattern` 表示排除。只要至少一个暂存文件命中 include 且未被
 * exclude 排除，规则就视为命中。
 *
 * @param {object} rule policy 路径规则
 * @param {string[]} files 暂存文件
 * @returns {boolean} 是否命中
 */
function matchesRule(rule, files) {
  const patterns = asArray(rule.files);
  const includes = patterns.filter((pattern) => !pattern.startsWith("!"));
  const excludes = patterns
    .filter((pattern) => pattern.startsWith("!"))
    .map((pattern) => pattern.slice(1));
  if (files.length === 0 || includes.length === 0) return false;

  const matched = (file) => matchesGlobList(file, includes) && !matchesGlobList(file, excludes);
  return files.some(matched);
}

/**
 * 生成路径规则的文件级诊断结果。
 *
 * 与 matchesRule() 使用相同的 include/exclude 语义，但额外记录最终命中的文件和
 * “先命中 include、后被 exclude 排除”的文件，供 CZG_DEBUG 定位规则。
 *
 * @param {object[]} rules 路径规则
 * @param {string[]} files 暂存文件
 * @param {boolean} [disabled] 是否禁用规则
 * @returns {object[]} 每条规则的匹配详情
 */
function inspectRuleMatches(rules, files, disabled = false) {
  return rules.filter(Boolean).map((rule) => {
    const patterns = asArray(rule.files);
    const includes = patterns.filter((pattern) => !pattern.startsWith("!"));
    const excludes = patterns
      .filter((pattern) => pattern.startsWith("!"))
      .map((pattern) => pattern.slice(1));
    const matchedFiles = [];
    const excludedFiles = [];

    if (!disabled) {
      for (const file of files) {
        if (!matchesGlobList(file, includes)) continue;
        if (matchesGlobList(file, excludes)) {
          excludedFiles.push(file);
        } else {
          matchedFiles.push(file);
        }
      }
    }

    return {
      name: rule.name || "",
      matched: matchedFiles.length > 0,
      type: String(rule.type || "").trim(),
      scope: asArray(rule.scope),
      defaultSubject: String(rule.defaultSubject || "").trim(),
      markBreaking: rule.markBreaking,
      skip: toList(rule.skip),
      includePatterns: includes,
      excludePatterns: excludes,
      matchedFiles,
      excludedFiles,
    };
  });
}

/**
 * 查找第一条命中的自动填充规则。
 *
 * 返回值保留 policy 中的顺序语义，调用方不应重新排序 rules。
 *
 * @param {object[]} rules 路径规则
 * @param {string[]} files 暂存文件
 * @param {boolean} [disabled] 是否禁用规则
 * @returns {object|undefined} 命中的规则
 */
function findRule(rules, files, disabled = false) {
  if (disabled || files.length === 0) return undefined;
  return rules.find((rule) => matchesRule(rule, files));
}

/**
 * 将路径规则转换为可合并的匹配摘要。
 *
 * 只暴露解析所需字段，隔离 policy 中未来可能增加的交互字段。
 *
 * @param {object} rule policy 路径规则
 * @returns {object} 规则匹配摘要
 */
function createRuleMatch(rule) {
  return {
    name: rule.name || "",
    type: String(rule.type || "").trim(),
    description: rule.description || "",
    defaultSubject: String(rule.defaultSubject || "").trim(),
    scopes: asArray(rule.scope)
      .map((value) => String(value || "").trim())
      .filter(Boolean),
    markBreaking: rule.markBreaking,
    skip: toList(rule.skip),
  };
}

/**
 * 收集所有命中的路径规则。
 *
 * @param {object[]} rules 路径规则
 * @param {string[]} files 暂存文件
 * @param {boolean} [disabled] 是否禁用规则
 * @returns {object[]} 规则匹配摘要
 */
function detectRuleMatches(rules, files, disabled = false) {
  if (disabled || files.length === 0) return [];

  return rules.filter((rule) => rule && matchesRule(rule, files)).map(createRuleMatch);
}

/**
 * 收集多个规则命中的不同 type。
 *
 * 多个 type 同时命中时不能只采用 policy 中第一条完整规则，否则用户无法选择真正的
 * 提交类型。显式 CZG_TYPE 已给出答案，因此不再视为需要交互的冲突。
 *
 * @param {object[]} matches 规则匹配摘要
 * @param {string} [explicitType] 显式指定的 type
 * @returns {string[]} 两个或更多冲突 type；无冲突时为空数组
 */
function conflictingRuleTypes(matches, explicitType = "") {
  if (explicitType) return [];
  const types = [...new Set(matches.map(({ type }) => type).filter(Boolean))];
  return types.length > 1 ? types : [];
}

/**
 * 规范化 typeMode。
 *
 * matched：type 冲突时只显示命中规则涉及的 type；
 * all：type 冲突时显示 policy.types 的完整列表。
 *
 * 两者都只在冲突状态下生效。没有冲突时 type 已被规则唯一确定，不需要询问。
 *
 * @param {unknown} value 用户配置
 * @param {unknown} fallback policy 默认值
 * @returns {string} matched / all
 */
function normalizeTypeMode(value, fallback) {
  const fallbackMode = String(fallback || "").toLowerCase();
  const resolvedFallback = TYPE_MODES.has(fallbackMode) ? fallbackMode : DEFAULT_TYPE_MODE;
  const mode = String(value || "").toLowerCase();
  return TYPE_MODES.has(mode) ? mode : resolvedFallback;
}

/**
 * 按 type 对命中的规则分组。
 *
 * @param {object[]} matches 规则匹配摘要
 * @returns {Record<string, object[]>} type -> 规则列表
 */
function groupMatchesByType(matches) {
  const groups = {};
  for (const match of matches) {
    if (!match.type) continue;
    if (!groups[match.type]) groups[match.type] = [];
    groups[match.type].push(match);
  }
  return groups;
}

/**
 * 合并同一 type 下所有命中规则的默认交互状态。
 *
 * breaking 采用保守策略：所有显式值一致才自动决定；同时出现 true/false 时交回用户
 * 确认。`skip` 取并集，但 `markBreaking: true` 会保留说明问题，除非所有声明 true 的
 * 规则都显式跳过 `breaking`。
 *
 * @param {object[]} matches 同一 type 的规则
 * @returns {{markBreaking: boolean|undefined, skip: Set<string>}} 合并结果
 */
function mergeRuleDefaults(matches) {
  const skip = new Set();
  for (const match of matches) {
    for (const question of match.skip) skip.add(question);
  }

  const values = matches
    .map(({ markBreaking }) => markBreaking)
    .filter((value) => typeof value === "boolean");
  const markBreaking =
    values.length === 0
      ? undefined
      : values.every((value) => value === values[0])
        ? values[0]
        : undefined;

  if (markBreaking === false) {
    skip.add("markBreaking");
    skip.add("breaking");
  } else if (markBreaking === true) {
    skip.add("markBreaking");
    const needsDescription = matches.some(
      (match) => match.markBreaking === true && !match.skip.includes("breaking"),
    );
    if (needsDescription) skip.delete("breaking");
  } else if (values.length > 0) {
    // 同一 type 的规则对 breaking 判断不一致，两个问题都保留。
    skip.delete("markBreaking");
    skip.delete("breaking");
  }

  return { markBreaking, skip };
}

/**
 * 把一个 type 下所有规则的 scope 展平并去重。
 *
 * @param {object[]} matches 同 type 规则
 * @returns {object[]} scope 候选
 */
function scopeChoices(matches) {
  const seen = new Set();
  const choices = [];
  for (const { name, scopes, description, type } of matches) {
    for (const scopeName of scopes) {
      if (seen.has(scopeName)) continue;
      seen.add(scopeName);
      choices.push({ name: scopeName, rule: name, description, type });
    }
  }
  return choices;
}

/**
 * 为每个 type 单独生成 scope 候选，供 type 冲突后的菜单切换。
 *
 * @param {Record<string, object[]>} groups type -> 规则列表
 * @returns {Record<string, object[]>} type -> scope 候选
 */
function scopeChoicesByType(groups) {
  const result = {};
  for (const [type, matches] of Object.entries(groups)) {
    result[type] = scopeChoices(matches);
  }
  return result;
}

/**
 * 根据 scopeMode 解析单一 type 下的 scope。
 *
 * 调用方保证 matches 都属于同一个 type，因此不会发生跨 type 的 scope 合并。
 *
 * @param {object[]} matches 同 type 规则
 * @param {string} scopeMode candidates / first / join
 * @param {string} separator 多 scope 分隔符
 * @returns {{scope: string, candidates: object[], skipScope: boolean}}
 */
function selectScopes(matches, scopeMode, separator) {
  if (!Array.isArray(matches) || matches.length === 0) {
    return {
      scope: "",
      candidates: [],
      skipScope: false,
    };
  }

  const candidates = scopeChoices(matches);
  const names = candidates.map(({ name }) => name);
  if (names.length === 0) {
    return { scope: "", candidates: [], skipScope: false };
  }

  if (matches.length === 1) {
    return {
      scope: names.join(separator),
      candidates: [],
      skipScope: true,
    };
  }

  if (scopeMode === "first") {
    return { scope: names[0], candidates: [], skipScope: true };
  }

  if (scopeMode === "join") {
    return { scope: names.join(separator), candidates: [], skipScope: true };
  }

  return { scope: "", candidates, skipScope: false };
}

/**
 * 解析 scope 阶段。
 *
 * - 显式 CZG_SCOPE 优先；
 * - type 冲突时清空默认 scope 并恢复提问，各 type 候选互不合并；
 * - type 唯一时才应用 scopeMode。
 *
 * @param {object} options
 * @param {string} options.type 当前默认 type
 * @param {boolean} options.typeInteractive 是否需要用户选择 type
 * @param {Record<string, object[]>} options.groups type -> 规则列表
 * @param {string} options.scopeMode scope 模式
 * @param {string} options.separator scope 分隔符
 * @param {string} [options.explicitScope] 显式 scope
 * @returns {{scope: string, candidates: object[], candidatesByType: object|null, skipScope: boolean}}
 */
function resolveScopeState({
  type,
  typeInteractive,
  groups,
  scopeMode,
  separator,
  explicitScope = "",
}) {
  const candidatesByType = typeInteractive ? scopeChoicesByType(groups) : null;
  if (explicitScope) {
    return {
      scope: explicitScope,
      candidates: [],
      candidatesByType,
      skipScope: true,
    };
  }

  if (typeInteractive) {
    return {
      scope: "",
      candidates: [],
      candidatesByType,
      skipScope: false,
    };
  }

  const matches = type ? groups[type] || [] : [];
  const selection = selectScopes(matches, scopeMode, separator);
  return {
    scope: selection.scope,
    candidates: selection.candidates,
    candidatesByType,
    skipScope: selection.skipScope,
  };
}

/**
 * type 阶段和 scope 阶段的状态机入口。
 *
 * 优先级：显式 overrides > 命中规则 > policy 默认值。skip 集合同时承载 policy 的
 * 规则性跳过和 CZG_* 环境变量带来的交互覆盖。
 *
 * @param {object} options
 * @param {object} options.policy 提交策略
 * @param {object[]} options.matches 命中的规则
 * @param {Record<string, object[]>} options.groups type -> 规则列表
 * @param {object} [options.overrides] 显式覆盖
 * @param {string} options.scopeMode scope 模式
 * @param {string} options.typeMode type 模式
 * @returns {{state: object, warning: string}} 解析状态
 */
function buildRuleState({ policy, matches, groups, overrides = {}, scopeMode, typeMode }) {
  const separator = policy.scopeEnumSeparator || ",";
  const defaultRule = matches[0] || {};
  const explicitType = String(overrides.type || "").trim();
  const resolvedTypeMode = normalizeTypeMode(typeMode, DEFAULT_TYPE_MODE);
  const typeCandidates = conflictingRuleTypes(matches, explicitType);
  const typeConflict = typeCandidates.length > 0;
  const typeInteractive = !explicitType && (typeConflict || overrides.manualType === true);
  const type = explicitType || String(defaultRule.type || "").trim();
  // 真正冲突时不能猜某一条规则的默认值；但手动确认 type 仍有唯一默认 type，
  // 可以继续应用该 type 的 skip/breaking 默认值。
  const typeRuleMatches = typeConflict || !type ? [] : groups[type] || [];
  const defaults = mergeRuleDefaults(typeRuleMatches);
  const skip = new Set(defaults.skip);

  if (type && !typeInteractive) skip.add("type");
  if (typeInteractive) skip.delete("type");
  if (typeof overrides.breaking === "boolean") {
    skip.add("markBreaking");
    if (overrides.breaking === false) skip.add("breaking");
  }
  if (overrides.manualType === true && !explicitType) skip.delete("type");

  const explicitScope = String(overrides.scope || "").trim();
  const scopeState = resolveScopeState({
    type,
    typeInteractive,
    groups,
    scopeMode,
    separator,
    explicitScope,
  });
  if (overrides.manualScope === true && !explicitScope) {
    skip.delete("scope");
  } else if (scopeState.skipScope) {
    skip.add("scope");
  } else if (scopeState.candidates.length > 0 || typeInteractive) {
    // candidates 和交互式 type 都必须恢复 scope 提问，不能沿用第一条规则的 skip。
    skip.delete("scope");
  }

  let warning = "";
  if (skip.has("type") && !type) {
    skip.delete("type");
    warning = "[commit-prompt] 跳过 type 但未提供 type，已恢复 type 提问。";
  }

  const state = {
    type,
    scope: scopeState.scope,
    body: String(overrides.body || policy.defaultBody || "").trim(),
    defaultSubject: "",
    markBreaking:
      typeof overrides.breaking === "boolean" ? overrides.breaking : defaults.markBreaking,
    skip,
    scopeCandidates: scopeState.candidates,
    scopeCandidatesByType: scopeState.candidatesByType,
    typeCandidates,
    typeConflict,
    typeInteractive,
    typeMode: resolvedTypeMode,
  };

  state.defaultSubject =
    overrides.subject ||
    (typeConflict
      ? ""
      : resolveDefaultSubject({
          policy,
          type: state.type,
          matches,
        }));

  return { state, warning };
}

/**
 * 计算 subject 输入框的默认值。
 *
 * 多个同 type 规则都有默认 subject 时用中文分号连接；否则依次回退到命中规则、policy
 * 默认值，最后才使用单条候选。
 *
 * @param {object} options
 * @param {object} options.policy 提交策略
 * @param {string} options.type 最终 type
 * @param {object[]} options.matches 命中的规则
 * @returns {string} 默认 subject
 */
function resolveDefaultSubject({ policy, type, matches }) {
  const candidates = matches.filter(({ type: matchType }) => !type || matchType === type);
  const subjects = [
    ...new Set(candidates.map(({ defaultSubject }) => defaultSubject).filter(Boolean)),
  ];
  if (
    candidates.length > 1 &&
    candidates.every(({ defaultSubject }) => defaultSubject) &&
    subjects.length > 0
  ) {
    return subjects.join("；");
  }

  return (subjects[0] || policy.defaultSubject || "").trim();
}

/**
 * 应用一轮路径规则与显式覆盖，生成内部解析状态。
 *
 * @param {object} options
 * @param {object} options.policy 提交策略
 * @param {string[]} options.files 暂存文件
 * @param {object} [options.overrides] 显式覆盖
 * @param {string} [options.scopeMode] scope 合并模式
 * @param {string} [options.typeMode] type 候选显示模式
 * @returns {{rule: object, ruleMatches: object[], state: object, warnings: string[]}}
 *   中间解析结果
 */
function resolveState({
  policy,
  files,
  overrides = {},
  scopeMode = policy.pathRules.scopeMode,
  typeMode = policy.pathRules.typeMode,
}) {
  const rules = policy.pathRules.rules || [];
  const disabled = overrides.noRules === true;
  const ruleMatches = detectRuleMatches(rules, files, disabled);
  const groups = groupMatchesByType(ruleMatches);
  const { state, warning } = buildRuleState({
    policy,
    matches: ruleMatches,
    groups,
    overrides,
    scopeMode,
    typeMode,
  });

  return {
    rule: ruleMatches[0] || {},
    ruleMatches,
    typeCandidates: state.typeCandidates,
    state,
    warnings: warning ? [warning] : [],
  };
}

/**
 * 规范化 scopeMode；未知值统一回退到 candidates。
 *
 * @param {unknown} value 用户配置
 * @param {unknown} fallback policy 默认值
 * @returns {string} candidates / first / join
 */
function normalizeScopeMode(value, fallback) {
  const fallbackMode = String(fallback || "").toLowerCase();
  const resolvedFallback = SCOPE_MODES.has(fallbackMode) ? fallbackMode : DEFAULT_SCOPE_MODE;
  const mode = String(value || "").toLowerCase();
  return SCOPE_MODES.has(mode) ? mode : resolvedFallback;
}

/**
 * 把单体或混合分隔的 scope 字符串转换为数组。
 *
 * @param {unknown} value scope 输入
 * @param {string} separator policy 使用的分隔符
 * @returns {string[]} scope 列表
 */
function scopeList(value, separator) {
  if (Array.isArray(value)) return value.filter(Boolean);
  return toList(
    String(value || "")
      .split(separator)
      .join(","),
  );
}

/**
 * 生成纯规则视图。
 *
 * @param {object} automatic 未应用显式覆盖的解析结果
 * @param {string} separator scope 分隔符
 * @returns {object} context.rule
 */
function createRuleContext(automatic, separator) {
  return {
    matched: automatic.ruleMatches,
    name: automatic.rule.name || "",
    type: automatic.state.type,
    scope: scopeList(automatic.state.scope, separator),
    subject: automatic.state.defaultSubject,
    breaking: automatic.state.markBreaking,
  };
}

/**
 * 生成应用显式覆盖后的 commit 视图。
 *
 * @param {object} state 最终解析状态
 * @returns {object} context.commit
 */
function createCommitContext(state) {
  return {
    type: state.type,
    scope: state.scope,
    subject: state.defaultSubject,
    body: state.body,
    breaking: state.markBreaking,
    footer: "",
  };
}

/**
 * 生成 czg/AI 需要的交互元数据。
 *
 * @param {object} state 最终解析状态
 * @returns {object} context.interaction
 */
function createInteractionContext(state) {
  const scopeCandidates = state.scopeCandidates.map(({ name, rule, description, type }) => ({
    name,
    rule,
    description,
    type,
  }));
  const candidates = {};
  if (scopeCandidates.length > 0) candidates.scope = scopeCandidates;
  if (state.scopeCandidatesByType) candidates.scopeByType = state.scopeCandidatesByType;
  if (state.typeCandidates.length > 0) candidates.type = state.typeCandidates;

  return {
    skip: [...state.skip],
    typeInteractive: state.typeInteractive,
    typeMode: state.typeMode,
    candidates,
    warnings: [],
  };
}

/**
 * 解析提交上下文。
 *
 * 需要执行两次规则解析：
 *   1. automatic 不应用 CZG_* 覆盖，用于记录“纯路径规则会选什么”；
 *   2. resolved 应用显式覆盖，用于最终 commit 和交互状态。
 *
 * 这种拆分让 AI/人工覆盖不会污染 `rule` 视图，同时保持 `commit` 是唯一最终答案。
 *
 * @param {object} options
 * @param {object} options.policy 提交策略
 * @param {string[]} [options.files] 暂存文件
 * @param {string} [options.diff] diff 文本
 * @param {object} [options.overrides] 显式覆盖
 * @returns {object} 统一提交上下文
 */
function resolveCommitContext({ policy, files = [], diff = "", overrides = {} }) {
  const scopeMode = normalizeScopeMode(overrides.scopeMode, policy.pathRules.scopeMode);
  const policyTypeMode = normalizeTypeMode(policy.pathRules.typeMode, DEFAULT_TYPE_MODE);
  const typeMode = normalizeTypeMode(overrides.typeMode, policyTypeMode);
  const baseOverrides = {
    noRules: overrides.noRules === true,
  };
  const automatic = resolveState({
    policy,
    files,
    overrides: baseOverrides,
    scopeMode,
    typeMode: policyTypeMode,
  });
  const resolved = resolveState({
    policy,
    files,
    overrides,
    scopeMode,
    typeMode,
  });
  const { state } = resolved;
  const separator = policy.scopeEnumSeparator || ",";
  const interaction = createInteractionContext(state);

  return {
    staged: {
      files: [...files],
      diff,
    },
    rule: createRuleContext(automatic, separator),
    commit: createCommitContext(state),
    interaction: {
      ...interaction,
      warnings: resolved.warnings,
    },
  };
}

module.exports = {
  resolveCommitContext,
  findRule,
  detectRuleMatches,
  inspectRuleMatches,
  matchesRule,
  createScopeOptions,
  includeScopeValues,
  createContextScopeOptions,
  allowedScopeValues,
  scopesByTypeFromContext,
  scopesForTypeContext,
  forbiddenScopesForTypeContext,
  scopesForTypeOptions,
  hasScopeOverrideOptions,
  collectScopes,
  normalizeScopeMode,
  normalizeTypeMode,
};
