"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const policy = require("../../policy.cjs");
const { resolveCommitContext } = require("../../core/resolver.cjs");
const { prepareContext, serializeContext, parseContext } = require("../../core/workflow.cjs");

function createPathPolicy(rules, scopeMode = "candidates") {
  return {
    ...policy,
    pathRules: {
      typeMode: "matched",
      scopeMode,
      rules,
    },
  };
}

test("repo-foundry rule fills chore scope for engineering config", () => {
  const context = resolveCommitContext({
    policy,
    files: [".lefthook.yaml", ".mise.toml", ".report-foundry/commit/policy.cjs"],
  });

  assert.equal(context.rule.name, "repo-foundry");
  assert.equal(context.commit.type, "chore");
  assert.equal(context.commit.scope, "🌲 repo-foundry");
  assert.equal(context.commit.subject, "更新工程配置");
  assert.ok(context.interaction.skip.includes("scope"));
  assert.ok(context.interaction.skip.includes("type"));
});

test("blogs rule fills docs type and blogs scope for blog content", () => {
  const context = resolveCommitContext({
    policy,
    files: ["content/blog/hello-world.mdx"],
  });

  assert.equal(context.rule.name, "blogs");
  assert.equal(context.commit.type, "docs");
  assert.equal(context.commit.scope, "blogs");
  assert.equal(context.commit.subject, "更新博客");
  assert.ok(context.interaction.skip.includes("scope"));
  assert.ok(context.interaction.skip.includes("type"));
});

test("docs rule fills type and subject and skips scope", () => {
  const context = resolveCommitContext({
    policy,
    files: ["content/docs/guide.mdx"],
    overrides: { typeMode: "matched" },
  });

  assert.equal(context.rule.name, "docs");
  assert.equal(context.commit.type, "docs");
  assert.equal(context.commit.scope, "docs");
  assert.equal(context.commit.subject, "更新文档");
  assert.equal(context.commit.breaking, false);
  assert.deepEqual(context.interaction.skip, [
    "scope",
    "breaking",
    "footerPrefix",
    "footer",
    "markBreaking",
    "type",
  ]);
});

test("excluded files do not activate a rule", () => {
  const excludedPolicy = createPathPolicy([
    {
      name: "docs",
      files: ["docs/**", "!docs/draft/**"],
      type: "docs",
      scope: "docs",
      defaultSubject: "更新文档",
    },
    {
      name: "dependencies",
      files: ["package.json"],
      type: "chore",
      scope: "📦 deps",
      defaultSubject: "更新依赖",
    },
  ]);
  const context = resolveCommitContext({
    policy: excludedPolicy,
    files: ["docs/draft/guide.md", "package.json"],
  });

  assert.equal(context.rule.name, "dependencies");
  assert.deepEqual(
    context.rule.matched.map(({ name }) => name),
    ["dependencies"],
  );
  assert.equal(context.commit.type, "chore");
  assert.equal(context.commit.scope, "📦 deps");
  assert.equal(context.commit.subject, "更新依赖");
  assert.ok(context.interaction.skip.includes("type"));
  assert.ok(context.interaction.skip.includes("scope"));
  assert.equal(context.interaction.candidates.scope, undefined);
});

test("scopeMode first selects one scope and join merges same-type scopes", () => {
  const scopedPolicy = createPathPolicy([
    {
      name: "dependencies",
      files: ["package.json"],
      type: "chore",
      scope: "📦 deps",
      defaultSubject: "更新依赖",
    },
    {
      name: "ci",
      files: [".github/**"],
      type: "chore",
      scope: "🤖 ci",
      defaultSubject: "更新 CI 配置",
    },
  ]);
  const files = ["package.json", ".github/workflows/release.yml"];
  const first = prepareContext({
    policy: scopedPolicy,
    files,
    env: { CZG_SCOPE_MODE: "first" },
  });
  const joined = prepareContext({
    policy: scopedPolicy,
    files,
    env: { CZG_SCOPE_MODE: "join" },
  });

  assert.equal(first.commit.scope, "📦 deps");
  assert.equal(joined.commit.scope, "📦 deps,🤖 ci");
});

test("same-type rules merge scopes even when manual scope input is skipped", () => {
  const context = resolveCommitContext({
    policy,
    files: ["content/docs/guide.mdx", "CHANGELOG/CHANGELOG-v1.md"],
    overrides: { scopeMode: "join", typeMode: "matched" },
  });

  assert.equal(context.commit.type, "docs");
  assert.equal(context.commit.scope, "docs,changelog");
  assert.ok(context.interaction.skip.includes("scope"));
});

test("candidates keeps same-type scopes for manual selection", () => {
  const context = resolveCommitContext({
    policy,
    files: ["content/docs/guide.mdx", "CHANGELOG/CHANGELOG-v1.md"],
    overrides: { scopeMode: "candidates", typeMode: "matched" },
  });

  assert.equal(context.commit.type, "docs");
  assert.equal(context.commit.scope, "");
  assert.ok(!context.interaction.skip.includes("scope"));
  assert.deepEqual(
    context.interaction.candidates.scope.map(({ name }) => name),
    ["docs", "changelog"],
  );
});

test("multiple type matches restore the type question", () => {
  const context = resolveCommitContext({
    policy,
    files: ["content/docs/guide.mdx", "package.json"],
  });

  assert.equal(context.commit.type, "docs");
  assert.equal(context.commit.scope, "");
  assert.equal(context.commit.subject, "");
  assert.ok(!context.interaction.skip.includes("type"));
  assert.ok(!context.interaction.skip.includes("scope"));
  assert.deepEqual(context.interaction.candidates.type, ["docs", "chore"]);
  assert.deepEqual(
    context.interaction.candidates.scopeByType.docs.map(({ name }) => name),
    ["docs"],
  );
  assert.deepEqual(
    context.interaction.candidates.scopeByType.chore.map(({ name }) => name),
    ["📦 deps"],
  );
});

test("multiple matching types keep type interactive", () => {
  const context = resolveCommitContext({
    policy,
    files: ["content/docs/guide.mdx", "package.json"],
    overrides: { typeMode: "matched" },
  });

  assert.equal(context.commit.type, "docs");
  assert.ok(!context.interaction.skip.includes("type"));
  assert.equal(context.interaction.typeMode, "matched");
  assert.deepEqual(context.interaction.candidates.type, ["docs", "chore"]);
});

test("multiple types do not inherit the first rule's breaking defaults", () => {
  const conflictPolicy = createPathPolicy([
    {
      name: "docs",
      files: ["docs/**"],
      type: "docs",
      scope: "docs",
      markBreaking: false,
      skip: ["breaking"],
    },
    {
      name: "api",
      files: ["api/**"],
      type: "fix",
      scope: "api",
    },
  ]);
  const context = resolveCommitContext({
    policy: conflictPolicy,
    files: ["docs/guide.md", "api/server.js"],
  });

  assert.equal(context.interaction.typeInteractive, true);
  assert.equal(context.commit.breaking, undefined);
  assert.ok(!context.interaction.skip.includes("breaking"));
  assert.ok(!context.interaction.skip.includes("markBreaking"));
});

test("manual type keeps a unique type's breaking defaults while reopening type", () => {
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx"],
    env: {
      CZG_AI_MANUAL_TYPE: "1",
      CZG_AI_MANUAL_SCOPE: "1",
    },
  });

  assert.equal(context.interaction.typeInteractive, true);
  assert.equal(context.commit.breaking, false);
  assert.ok(!context.interaction.skip.includes("type"));
  assert.ok(!context.interaction.skip.includes("scope"));
  assert.ok(context.interaction.skip.includes("markBreaking"));
  assert.ok(context.interaction.skip.includes("breaking"));
});

test("same-type rules merge breaking and request confirmation when they disagree", () => {
  const conflictPolicy = createPathPolicy([
    {
      name: "breaking",
      files: ["api/breaking/**"],
      type: "fix",
      scope: "api",
      markBreaking: true,
    },
    {
      name: "compatible",
      files: ["api/compatible/**"],
      type: "fix",
      scope: "api",
      markBreaking: false,
    },
  ]);
  const context = resolveCommitContext({
    policy: conflictPolicy,
    files: ["api/breaking/old.js", "api/compatible/new.js"],
  });

  assert.equal(context.commit.breaking, undefined);
  assert.ok(!context.interaction.skip.includes("markBreaking"));
  assert.ok(!context.interaction.skip.includes("breaking"));
});

test("same-type rules merge skip flags and unanimous breaking values", () => {
  const mergedPolicy = createPathPolicy([
    {
      name: "docs",
      files: ["docs/**"],
      type: "docs",
      scope: "docs",
      markBreaking: false,
      skip: ["scope", "breaking"],
    },
    {
      name: "changelog",
      files: ["CHANGELOG/**"],
      type: "docs",
      scope: "changelog",
      markBreaking: false,
      skip: ["scope", "footerPrefix"],
    },
  ]);
  const context = resolveCommitContext({
    policy: mergedPolicy,
    files: ["docs/guide.md", "CHANGELOG/v1.md"],
  });

  assert.equal(context.commit.breaking, false);
  assert.ok(context.interaction.skip.includes("breaking"));
  assert.ok(context.interaction.skip.includes("markBreaking"));
  assert.ok(context.interaction.skip.includes("footerPrefix"));
  assert.ok(!context.interaction.skip.includes("footer"));
});

test("every matching path rule contributes its type in matched mode", () => {
  const context = resolveCommitContext({
    policy,
    files: ["content/docs/guide.mdx", ".github/workflows/ci.yml", ".commitlintrc.cjs"],
  });

  assert.deepEqual(context.interaction.candidates.type, ["docs", "chore"]);
  assert.ok(!context.interaction.skip.includes("type"));
  assert.deepEqual(Object.keys(context.interaction.candidates.scopeByType), ["docs", "chore"]);
});

test("typeMode all still auto-selects one matched type", () => {
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx"],
    env: { CZG_TYPE_MODE: "all" },
  });

  assert.equal(context.interaction.typeMode, "all");
  assert.equal(context.interaction.typeInteractive, false);
  assert.ok(context.interaction.skip.includes("type"));
  assert.ok(context.interaction.skip.includes("scope"));
  assert.equal(context.commit.type, "docs");
  assert.equal(context.commit.scope, "docs");
  assert.equal(context.interaction.candidates.scopeByType, undefined);
});

test("CZG_TYPE_MODE=all only changes the conflict candidate universe", () => {
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx", "package.json"],
    env: { CZG_TYPE_MODE: "all" },
  });

  assert.equal(context.interaction.typeMode, "all");
  assert.equal(context.interaction.typeInteractive, true);
  assert.ok(!context.interaction.skip.includes("type"));
  assert.deepEqual(context.interaction.candidates.type, ["docs", "chore"]);
});

test("explicit type wins over multiple matching types", () => {
  const context = resolveCommitContext({
    policy,
    files: ["content/docs/guide.mdx", "package.json"],
    overrides: { type: "fix" },
  });

  assert.equal(context.commit.type, "fix");
  assert.ok(context.interaction.skip.includes("type"));
  assert.deepEqual(context.interaction.candidates.type, undefined);
});

test("explicit type uses that type's rule defaults", () => {
  const context = resolveCommitContext({
    policy,
    files: ["content/docs/guide.mdx", "package.json"],
    overrides: { type: "chore" },
  });

  assert.equal(context.commit.type, "chore");
  assert.equal(context.commit.scope, "📦 deps");
  assert.equal(context.commit.subject, "更新依赖");
});

test("explicit overrides and issues are applied once", () => {
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx"],
    env: {
      CZG_TYPE: "fix",
      CZG_SCOPE: "api",
      CZG_SUBJECT: "修正说明",
      CZG_MARK_BREAKING: "1",
      CZG_ISSUES: "closes #12, #13",
    },
  });

  assert.equal(context.rule.type, "docs");
  assert.equal(context.commit.type, "fix");
  assert.equal(context.commit.scope, "api");
  assert.equal(context.commit.subject, "修正说明");
  assert.equal(context.commit.breaking, true);
  assert.equal(context.commit.footer, "closes #12, #13");
  assert.ok(context.interaction.skip.includes("footer"));
  assert.ok(context.interaction.skip.includes("footerPrefix"));
});

test("serialized context round-trips without the diff", () => {
  const context = resolveCommitContext({
    policy,
    files: ["content/docs/guide.mdx"],
    diff: "large diff",
  });
  const parsed = parseContext(serializeContext(context));

  assert.equal(parsed.staged.diff, "");
  assert.deepEqual(parsed.staged.files, ["content/docs/guide.mdx"]);
  assert.deepEqual(parsed.commit, context.commit);
  assert.deepEqual(parsed.interaction.skip, context.interaction.skip);
});
