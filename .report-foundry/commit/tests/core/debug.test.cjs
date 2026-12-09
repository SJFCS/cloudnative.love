"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const policy = require("../../policy.cjs");
const {
  createCzgDebugSnapshot,
  isDebugEnabled,
  printCzgDebugSnapshot,
  visibleEnvironment,
} = require("../../core/debug.cjs");
const { resolveCommitContext } = require("../../core/resolver.cjs");
const { prepareContext } = require("../../core/workflow.cjs");

function createPathPolicy(rules) {
  return {
    ...policy,
    pathRules: {
      typeMode: "matched",
      scopeMode: "candidates",
      rules,
    },
  };
}

test("debug snapshot reports matched and excluded files per rule", () => {
  const customPolicy = createPathPolicy([
    {
      name: "docs",
      files: ["docs/**", "!docs/draft/**"],
      type: "docs",
      scope: "docs",
      defaultSubject: "更新文档",
      markBreaking: false,
      skip: ["scope", "breaking"],
    },
    {
      name: "dependencies",
      files: ["package.json"],
      type: "chore",
      scope: "📦 deps",
      defaultSubject: "更新依赖",
    },
  ]);
  const files = ["docs/guide.md", "docs/draft/note.md", "package.json"];
  const context = resolveCommitContext({ policy: customPolicy, files });
  const snapshot = createCzgDebugSnapshot({
    policy: customPolicy,
    context,
    env: { CZG_DEBUG: "1" },
    phase: "rules",
  });
  const docs = snapshot.rules.find(({ name }) => name === "docs");

  assert.equal(snapshot.phase, "rules");
  assert.deepEqual(snapshot.matchedRules, ["docs", "dependencies"]);
  assert.deepEqual(snapshot.matchedTypes, ["docs", "chore"]);
  assert.deepEqual(docs.matchedFiles, ["docs/guide.md"]);
  assert.deepEqual(docs.excludedFiles, ["docs/draft/note.md"]);
  assert.deepEqual(docs.includePatterns, ["docs/**"]);
  assert.deepEqual(docs.excludePatterns, ["docs/draft/**"]);
});

test("debug snapshot shows effective czg skips without exposing sensitive values", () => {
  const secret = "super-secret";
  const env = {
    CZG_DEBUG: "1",
    CZG_ISSUES: "refs #42",
    CZ_OPENAI_API_KEY: secret,
    CZG_COMMIT_CONTEXT: '{"private":"context"}',
  };
  const context = prepareContext({
    policy,
    files: ["docs/guide.md"],
    env,
  });
  const snapshot = createCzgDebugSnapshot({
    policy,
    context,
    env,
  });
  const serialized = JSON.stringify(snapshot);

  assert.equal(snapshot.internalContextInjected, true);
  assert.equal(snapshot.environment.CZG_ISSUES, "refs #42");
  assert.ok(snapshot.czgPrompt.skipQuestions.includes("scope"));
  assert.ok(snapshot.czgPrompt.skipQuestions.includes("breaking"));
  assert.ok(snapshot.czgPrompt.skipQuestions.includes("footerPrefix"));
  assert.ok(snapshot.czgPrompt.skipQuestions.includes("footer"));
  assert.ok(!serialized.includes(secret));
  assert.ok(!serialized.includes('"private":"context"'));
  assert.ok(!Object.hasOwn(snapshot.environment, "CZ_OPENAI_API_KEY"));
});

test("debug snapshot marks rules disabled by CZG_NO_RULES", () => {
  const context = resolveCommitContext({
    policy,
    files: ["docs/guide.md"],
    overrides: { noRules: true },
  });
  const snapshot = createCzgDebugSnapshot({
    policy,
    context,
    env: { CZG_DEBUG: "1", CZG_NO_RULES: "1" },
  });

  assert.equal(snapshot.pathRules.disabled, true);
  assert.deepEqual(snapshot.matchedRules, []);
  assert.ok(snapshot.rules.every(({ matched }) => matched === false));
});

test("debug snapshot shows the selected type's final scope menu", () => {
  const context = prepareContext({
    policy,
    files: [".report-foundry/commit/cli/commit.cjs"],
    env: {
      CZG_TYPE: "fix",
      CZG_AI_MANUAL_SCOPE: "1",
    },
  });
  const snapshot = createCzgDebugSnapshot({
    policy,
    context,
    env: {
      CZG_DEBUG: "1",
      CZG_TYPE: "fix",
      CZG_AI_MANUAL_SCOPE: "1",
    },
  });

  assert.equal(snapshot.czgPrompt.defaultScope, "🤖 哈哈哈");
  assert.deepEqual(
    snapshot.czgPrompt.scopeOverrides.fix.map(({ value }) => value),
    ["🤖 哈哈哈"],
  );
});

test("debug helpers use CZG_DEBUG and print a parseable snapshot", () => {
  assert.equal(isDebugEnabled({ CZG_DEBUG: "1" }), true);
  assert.equal(isDebugEnabled({ CZG_DEBUG: "0" }), false);
  assert.deepEqual(visibleEnvironment({ CZG_TYPE: "docs", CZ_OPENAI_TOKEN: "secret" }), {
    CZG_TYPE: "docs",
  });

  const messages = [];
  printCzgDebugSnapshot({ phase: "test" }, (message) => messages.push(message));
  assert.match(messages[0], /^\[czg-debug\]/);
  assert.deepEqual(JSON.parse(messages[0].slice(messages[0].indexOf("\n") + 1)), {
    phase: "test",
  });
});

test("commit entry prints the debug snapshot before launching czg", (t) => {
  const root = path.resolve(__dirname, "../../../..");
  const binDir = fs.mkdtempSync(path.join(os.tmpdir(), "czg-debug-"));
  const stubPath = path.join(binDir, "czg");
  t.after(() => fs.rmSync(binDir, { recursive: true, force: true }));
  fs.writeFileSync(stubPath, '#!/usr/bin/env node\nconsole.log("[stub-czg] launched");\n');
  fs.chmodSync(stubPath, 0o755);

  const result = spawnSync(process.execPath, [".report-foundry/commit/cli/commit.cjs", "--no-ai"], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${binDir}${path.delimiter}${process.env.PATH || ""}`,
      CZG_DEBUG: "1",
    },
  });

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\[stub-czg\] launched/);
  const marker = "[czg-debug] czg 启动前诊断（phase=no-ai-flag）\n";
  const start = result.stderr.indexOf(marker);
  assert.notEqual(start, -1, result.stderr);
  const snapshot = JSON.parse(result.stderr.slice(start + marker.length));
  assert.equal(snapshot.phase, "no-ai-flag");
  assert.equal(snapshot.environment.CZG_DEBUG, "1");
});
