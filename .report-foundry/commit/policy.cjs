"use strict";

/**
 * 提交规范的唯一事实来源。
 *
 * 这里只描述规则，不读取 Git、不解析环境变量、不调用 AI，也不依赖 czg 或
 * commitlint。交互适配器负责把本文件转换成对应工具的配置。
 */

// -----------------------------------------------------------------------------
// 类型与 emoji
// -----------------------------------------------------------------------------
// 类型列表同时用于 czg 选择菜单、commitlint type-enum 和最终 emoji。
// value 是机器可读的约定；name 是交互菜单文案；emoji 由 message 模块写入 subject。
// emoji 可以是字符串或数组：第一项是菜单/自动补全的主 emoji，其余项是 subject 的合法替代值。
// https://github.com/ericrisco/rsc-harness/blob/2b316aab8a3d179e4e12db8cbd6f35c2e8f2c73b/skills/git-workflow/references/gitmoji.md
const types = [
  { value: "feat", name: "✨ feat:     新增功能", emoji: "✨" },
  { value: "fix", name: "🐛 fix:      修复缺陷", emoji: "🐛" },
  { value: "docs", name: "📝 docs:     文档变更", emoji: "📝" },
  { value: "perf", name: "⚡️ perf:     性能优化", emoji: "⚡️" },
  { value: "refactor", name: "💡 refactor: 重构代码，功能无关", emoji: "💡" },
  { value: "style", name: "🎨 style:    不影响逻辑的格式调整", emoji: "🎨" },
  { value: "revert", name: "⏪ revert:   回滚之前的提交", emoji: "⏪" },
  { value: "test", name: "✅ test:     新增或修正测试", emoji: "✅" },
  { value: "chore", name: "🔧 chore:    琐碎操作，杂项维护", emoji: ["🔧", "🎉"] },
];

// -----------------------------------------------------------------------------
// Issue 与 scope 默认值
// -----------------------------------------------------------------------------
// issuePrefixHint 在 czg prompt 中使用；不要在适配器中重复拼接前缀列表。
const issuePrefixes = [
  { value: "closes", name: "closes:   关闭相关 ISSUE" },
  { value: "refs", name: "refs:     引用相关 ISSUE" },
];

const defaultScopes = [""];
// scopeOverrides 是某些 type 下的默认 scope 菜单，不是强制白名单。
// pathRules 可以声明菜单之外的自定义 scope；空数组只表示没有默认项，仍可自定义输入。
const defaultScopeOverrides = {
  chore: ["🌲 repo-foundry", "📦 packaging", "🤖 ci", "📝 logging", "📦 deps", "🔖 version"],
  docs: ["readme", "agents", "docs", "blogs"],
  test: ["e2eTest", "unitTest"],
};

/**
 * 按暂存区路径自动填充答案或跳过问题。
 *
 * files: 路径 glob，可写字符串或数组；! 开头表示排除
 * type/scope: 自动填入答案，并跳过对应问题
 * scope 可使用 defaultScopeOverrides 之外的自定义值
 * markBreaking: true/false 自动回答破坏性变更
 * defaultSubject: subject 输入框的预置值
 */

// skip: 额外跳过的问题:
// - footerPrefix：关联动作，比如 closes、refs。
// - footer：具体的 Issue 内容，比如 #31, #34，或者完整的 closes #31, refs #34

// prefix 和 footer 是 Issue 引用的两个组成部分：
// closes  #31   ,  refs  #34
// └──┬─┘ └─┬─┘     └┬─┘ └─┬─┘
//  prefix footer  prefix footer

// 多条规则命中不同 type 时，第一条规则只提供默认 type；交互中仍会询问 type，subject
// 不跨 type 预填，不同 type 的 scope 也互相隔离。只有一个 type 时直接自动选用，不因
// typeMode 的设置而弹出手动选择。多条规则命中相同 type 时不会重复询问，scope 行为由
// scopeMode 决定。任一暂存文件命中规则后，该规则会参与 type 和 scope 解析。

// skip: ["scope", "breaking", "footerPrefix", "footer"],

// 不是“100% 匹配”，而是最终 type 必须先确定为 docs，并且要在生成 czg 配置之前确定。
// - 只暂存了 content/docs/**：docs 规则直接生效。
// - 同时暂存了 content/docs 和 .lefthook.yaml，但设置 CZG_TYPE=docs：docs 规则仍生效。
// - 同时暂存了多种文件，AI 选中 docs，用户接受该默认 type：当前实现会按 docs 规则计算 skip。
// - 用户在 czg 菜单里把 docs 改成 fix：已经生成的 skipQuestions 不会动态切换，不能可靠使用 fix 规则。
// - docs 文件没有暂存：docs 规则不生效，即使工作区里有 docs 改动。

// 路径匹配本身也不是比例判断：只要有一个暂存文件命中 content/docs/**，docs 规则就算命中。但多个不同 type 同时命中时，必须先解决 type，才能谈该 type 的 skip。

// czg 启动前必须先确定唯一 type，再按这个 type 生成一份静态配置。skip、markBreaking、scope 等规则本身支持按不同 type 分别配置，但一次 czg 进程只能让一个 type 的配置生效。

// - 规则唯一命中 docs，或 AI 先选中 docs：docs 的 skip: ["scope", "breaking"] 生效。
// - 进入 czg 菜单后又改选 feat：仍沿用启动时按 docs 生成的那份 skipQuestions，不会重新计算 feat 的规则。
// - 多个规则同属一个 type：可以合并生效；只有出现不同 type 时才需要先选唯一 type。

const pathRules = {
  // typeMode 只在多个不同 type 冲突时生效：
  // matched 只显示命中的 type；all 显示 policy.types 的完整列表。
  // 单 type 始终直接选用；CZG_AI_MANUAL_TYPE=1 可显式强制重新选择。
  typeMode: "matched",
  // scopeMode 仅在至少两条同 type 规则命中并提供 scope 时生效：
  // first 取第一个候选；join 自动合并；candidates 恢复 scope 问题，由用户手动选择。
  // CZG_AI_MANUAL_SCOPE=1 可在其他 scope 模式下强制恢复 scope 选择。
  scopeMode: "candidates",
  rules: [
    {
      name: "docs",
      files: ["content/docs/**"],
      type: "docs",
      scope: "docs",
      defaultSubject: "更新文档",
      markBreaking: false,
      skip: ["scope", "breaking", "footerPrefix", "footer"],
    },
    {
      name: "blogs",
      files: ["content/blog/**"],
      type: "docs",
      scope: "blogs",
      defaultSubject: "更新博客",
      markBreaking: false,
      skip: ["scope", "breaking", "footerPrefix", "footer"],
    },
    {
      name: "readme",
      files: ["README.md"],
      type: "docs",
      scope: "readme",
      defaultSubject: "更新说明文档",
      markBreaking: false,
      skip: ["scope", "breaking", "footerPrefix", "footer"],
    },
    {
      name: "agents",
      files: ["AGENTS.md"],
      type: "docs",
      scope: "agents",
      defaultSubject: "更新代理说明",
      markBreaking: false,
      skip: ["scope", "breaking", "footerPrefix", "footer"],
    },
    {
      name: "feat",
      files: ["app/**", "components/**", "lib/**", "proxy.ts"],
      type: "feat",
      defaultSubject: "新增特性",
      skip: ["scope", "footerPrefix", "footer"],
    },
    {
      name: "fix",
      files: ["app/**", "components/**", "lib/**", "proxy.ts"],
      type: "fix",
      defaultSubject: "修复缺陷",
      skip: ["scope", "footerPrefix", "footer"],
    },
    {
      name: "refactor",
      files: ["app/**", "components/**", "lib/**", "proxy.ts"],
      type: "refactor",
      defaultSubject: "重构",
      skip: ["scope", "footerPrefix", "footer"],
    },
    {
      name: "style",
      files: ["app/**", "components/**", "lib/**", "proxy.ts"],
      type: "style",
      defaultSubject: "样式调整",
      markBreaking: false,
      skip: ["scope", "breaking", "footerPrefix", "footer"],
    },
    {
      name: "perf",
      files: ["app/**", "components/**", "lib/**", "proxy.ts"],
      type: "perf",
      defaultSubject: "性能优化",
      markBreaking: false,
      skip: ["scope", "breaking", "footerPrefix", "footer"],
    },
    {
      name: "dependencies",
      files: [
        "package.json",
        "package-lock.json",
        "npm-shrinkwrap.json",
        "pnpm-lock.yaml",
        "yarn.lock",
        "bun.lock",
        "bun.lockb",
      ],
      type: "chore",
      scope: "📦 deps",
      defaultSubject: "更新依赖",
      markBreaking: false,
      skip: ["scope", "breaking", "footerPrefix", "footer"],
    },
    {
      name: "ci",
      files: [".github/**"],
      type: "chore",
      scope: "🤖 ci",
      defaultSubject: "更新 CI 配置",
      markBreaking: false,
      skip: ["scope", "breaking", "footerPrefix", "footer"],
    },
    {
      name: "repo-foundry",
      files: [
        ".report-foundry/**",
        ".gitignore",
        ".commitlintrc.cjs",
        ".cliff.toml",
        ".gitleaks.toml",
        ".lefthook.yaml",
        ".lychee.toml",
        ".markdownlint-cli2.yaml",
        ".mise.toml",
        ".prettierrc.yaml",
        ".ruff.toml",
        ".shellcheckrc",
        ".taplo.toml",
        ".vale.ini",
        ".vale/**",
        ".biome.jsonc",
        "next.config.mjs",
        "postcss.config.mjs",
        "tsconfig.json",
      ],
      type: "chore",
      scope: "🌲 repo-foundry",
      defaultSubject: "更新工程配置",
      markBreaking: false,
      skip: ["scope", "breaking", "footerPrefix", "footer"],
    },
  ],
};

module.exports = {
  types,
  issuePrefixes,
  issuePrefixHint: issuePrefixes.map(({ value }) => value).join(" / "),
  useEmoji: true,
  scopeEnumSeparator: ",",
  defaultScopes,
  defaultScopeOverrides,
  pathRules,
  // AI 配置只描述请求契约，真正的凭据读取和 HTTP 调用在 ai/ 与 workflow 中完成。
  ai: {
    diffLimit: 32000,
    subjectLimit: 65,
    subjectLimitThreshold: 90,
    defaultEndpoint: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    ignore: [],
  },
};
