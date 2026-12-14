"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const test = require("node:test");

const policy = require("../policy.cjs");
const { createCzgPrompt } = require("../adapters/czg.cjs");
const {
  createCommitlintConfig,
  validateScopeForType,
  validateSubjectEmoji,
  validateSubjectLength,
} = require("../adapters/commitlint.cjs");
const { prepareContext, serializeContext } = require("../core/workflow.cjs");

test("typeMode controls which types appear in the prompt", () => {
  const files = ["content/docs/guide.mdx", "package.json"];
  const matched = createCzgPrompt(
    policy,
    prepareContext({ policy, files, env: { CZG_TYPE_MODE: "matched" } }),
  );
  const all = createCzgPrompt(
    policy,
    prepareContext({ policy, files, env: { CZG_TYPE_MODE: "all" } }),
  );

  assert.deepEqual(
    matched.types.map(({ value }) => value),
    ["docs", "chore"],
  );
  assert.deepEqual(
    all.types.map(({ value }) => value),
    policy.types.map(({ value }) => value),
  );
  assert.ok(all.types.every(({ emoji }) => typeof emoji === "string"));
  assert.deepEqual(
    matched.scopeOverrides.docs.map(({ value }) => value),
    ["docs"],
  );
  assert.deepEqual(
    matched.scopeOverrides.chore.map(({ value }) => value),
    ["📦 deps"],
  );
});

test("typeMode all still skips type when only one type matched", () => {
  const prompt = createCzgPrompt(
    policy,
    prepareContext({
      policy,
      files: ["content/docs/guide.mdx"],
      env: { CZG_TYPE_MODE: "all" },
    }),
  );

  assert.ok(prompt.skipQuestions.includes("type"));
  assert.ok(prompt.skipQuestions.includes("scope"));
  assert.equal(prompt.defaultType, "docs");
  assert.equal(prompt.defaultScope, "docs");
  assert.deepEqual(
    prompt.types.map(({ value }) => value),
    policy.types.map(({ value }) => value),
  );
});

test("conflicting types keep their scope candidates isolated", () => {
  const customPolicy = {
    ...policy,
    pathRules: {
      typeMode: "matched",
      scopeMode: "candidates",
      rules: [
        {
          name: "frontend",
          files: ["web/**"],
          type: "feat",
          scope: "web-client",
        },
        {
          name: "backend",
          files: ["api/**"],
          type: "fix",
        },
      ],
    },
  };
  const prompt = createCzgPrompt(
    customPolicy,
    prepareContext({
      policy: customPolicy,
      files: ["web/app.js", "api/server.js"],
    }),
  );

  assert.deepEqual(
    prompt.scopeOverrides.feat.map(({ value }) => value),
    ["web-client"],
  );
  assert.deepEqual(prompt.scopeOverrides.fix, []);
});

test("scope prompt follows the selected type", () => {
  const prompt = createCzgPrompt(
    policy,
    prepareContext({
      policy,
      files: ["content/docs/guide.mdx", "package.json"],
      env: {},
    }),
  );

  assert.equal(
    prompt.messages.scope({ type: "chore" }),
    "🔧 chore: 选择本次变更的组件/范围（可选）：",
  );
  assert.equal(prompt.customScopesAlign, "top");
});

test("scope menu keeps skip and custom below a selected scope", () => {
  const prompt = createCzgPrompt(
    policy,
    prepareContext({
      policy,
      files: ["app/page.tsx"],
      env: {
        CZG_TYPE: "fix",
        CZG_AI_MANUAL_SCOPE: "1",
      },
    }),
  );

  assert.equal(prompt.defaultScope, "site");
  assert.equal(prompt.customScopesAlign, "bottom");
});

test("manual scope keeps a path-rule scope in the selected type menu", () => {
  const context = prepareContext({
    policy,
    files: ["app/page.tsx"],
    env: {
      CZG_TYPE: "fix",
      CZG_AI_MANUAL_SCOPE: "1",
    },
  });
  const prompt = createCzgPrompt(policy, context);

  assert.equal(prompt.defaultScope, "site");
  assert.deepEqual(prompt.scopeOverrides.fix, ["site"]);
});

test("commitlint rejects scopes owned by another type and keeps custom scopes", () => {
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx", ".report-foundry/commit/cli/commit.cjs"],
    env: {},
  });

  assert.deepEqual(validateScopeForType({ type: "fix", scope: "docs" }, policy, context), [
    false,
    'scope "docs" does not belong to type "fix"',
  ]);
  assert.deepEqual(validateScopeForType({ type: "fix", scope: "site" }, policy, context), [true]);
  assert.deepEqual(validateScopeForType({ type: "fix", scope: "custom" }, policy, context), [true]);
});

test("commitlint enforces the gitmoji and subject length", () => {
  assert.deepEqual(validateSubjectEmoji({ type: "fix", subject: "adjust layout" }, policy), [
    false,
    'subject must start with "🐛" for type "fix"',
  ]);
  assert.deepEqual(validateSubjectEmoji({ type: "fix", subject: "🐛 adjust layout" }, policy), [
    true,
  ]);
  assert.deepEqual(validateSubjectEmoji({ type: "chore", subject: "🔧 bump to v0.1.1" }, policy), [
    true,
  ]);
  assert.deepEqual(validateSubjectEmoji({ type: "chore", subject: "🎉 bump to v0.1.1" }, policy), [
    true,
  ]);
  assert.deepEqual(validateSubjectEmoji({ type: "chore", subject: "✨ bump to v0.1.1" }, policy), [
    false,
    'subject must start with "🔧" or "🎉" for type "chore"',
  ]);
  assert.deepEqual(
    validateSubjectLength({ type: "fix", subject: `🐛 ${"x".repeat(66)}` }, policy),
    [false, "subject is 66 characters; maximum is 65"],
  );
  assert.deepEqual(
    validateSubjectLength({ type: "fix", subject: `🐛 ${"x".repeat(65)}` }, policy),
    [true],
  );
});

test("commitlint config registers the policy plugin", () => {
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx", ".report-foundry/commit/cli/commit.cjs"],
    env: {},
  });
  const config = createCommitlintConfig(policy, createCzgPrompt(policy, context), context);
  const plugin = config.plugins[0].rules;

  assert.equal(config.rules["czg-scope-type"][0], 2);
  assert.equal(typeof plugin["czg-scope-type"], "function");
  assert.deepEqual(plugin["czg-scope-type"]({ type: "fix", scope: "docs" }), [
    false,
    'scope "docs" does not belong to type "fix"',
  ]);
});

test("commitlint entry consumes the serialized context", () => {
  const context = prepareContext({
    policy,
    files: ["package.json"],
    env: {
      CZG_TYPE: "fix",
      CZG_SCOPE: "📦 deps",
      CZG_SUBJECT: "修复依赖锁定",
    },
  });
  const root = path.resolve(__dirname, "../../..");
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      [
        "const config = require('./.commitlintrc.cjs')",
        "console.log(JSON.stringify({",
        "  type: config.prompt.defaultType,",
        "  scope: config.prompt.defaultScope,",
        "  subject: config.prompt.defaultSubject,",
        "  skip: config.prompt.skipQuestions,",
        '  types: config.rules["type-enum"][2],',
        "}))",
      ].join("\n"),
    ],
    {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        CZG_COMMIT_CONTEXT: serializeContext(context),
      },
    },
  );

  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.type, "fix");
  assert.equal(output.scope, "📦 deps");
  assert.equal(output.subject, "修复依赖锁定");
  assert.ok(output.skip.includes("type"));
  assert.ok(output.skip.includes("scope"));
  assert.ok(output.types.includes("refactor"));
});
