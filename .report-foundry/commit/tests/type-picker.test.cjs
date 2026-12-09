"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { PassThrough } = require("node:stream");
const test = require("node:test");

const policy = require("../policy.cjs");
const { selectAndResolveType } = require("../cli/commit.cjs");
const { choiceLines, renderChoices, selectType } = require("../cli/type-picker.cjs");
const { prepareContext } = require("../core/workflow.cjs");

const choices = [
  {
    value: "docs",
    label: "📝 docs: 文档变更",
    emoji: "📝",
    ruleNames: ["docs"],
    scopes: ["docs"],
    breaking: false,
    matchedFiles: ["docs/guide.md", "docs/config.md", "docs/api.md"],
  },
  {
    value: "fix",
    label: "🐛 fix: 修复缺陷",
    emoji: "🐛",
    ruleNames: ["commit-config"],
    scopes: ["🤖 commit"],
    breaking: undefined,
    matchedFiles: [".report-foundry/commit/cli/commit.cjs"],
  },
];

test("type picker renders rule evidence and breaking behavior", () => {
  assert.deepEqual(choiceLines(choices[0]), [
    "📝 docs: 文档变更",
    "规则 docs · scope docs · breaking 跳过 · docs/guide.md, docs/config.md 等 3 个",
  ]);
  const compact = renderChoices(choices, 1);
  const rendered = renderChoices(choices, 1, { showDetails: true });

  assert.doesNotMatch(compact, /规则 docs/);
  assert.match(rendered, /❯ 2\. 🐛 fix/);
  assert.match(rendered, /规则 commit-config/);
});

test("type picker falls back to the current type without a TTY", async () => {
  let output = "";
  const selected = await selectType({
    choices,
    initialType: "fix",
    input: { isTTY: false },
    output: {
      isTTY: false,
      write(value) {
        output += value;
      },
    },
  });

  assert.equal(selected, "fix");
  assert.match(output, /非交互终端，使用 type=fix/);
});

test("interactive type picker supports arrow and enter", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  input.isTTY = true;
  output.isTTY = true;
  input.setRawMode = () => {};
  let rendered = "";
  output.on("data", (chunk) => {
    rendered += chunk;
  });

  const selected = selectType({
    choices,
    initialType: "docs",
    input,
    output,
  });
  input.write("\x1b[B");
  await new Promise((resolve) => setImmediate(resolve));
  input.write("\r");

  assert.equal(await selected, "fix");
  assert.match(rendered, /已选择 type=fix/);
});

test("type selection awaits async pickers before resolving context", async () => {
  const files = ["content/docs/guide.mdx", ".lefthook.yaml"];
  const context = prepareContext({
    policy,
    files,
    env: {},
  });
  const result = await selectAndResolveType({
    policy,
    context,
    files,
    env: {},
    picker: async () => "docs",
  });

  assert.equal(result.env.CZG_TYPE, "docs");
  assert.equal(result.context.commit.type, "docs");
  assert.equal(result.context.commit.scope, "docs");
  assert.ok(result.context.interaction.skip.includes("type"));
  assert.ok(result.context.interaction.skip.includes("scope"));
  assert.ok(result.context.interaction.skip.includes("breaking"));
});

test("commit entry resolves a front type before launching czg", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "czg-type-picker-"));
  const repo = path.join(root, "repo");
  const bin = path.join(root, "bin");
  fs.mkdirSync(repo);
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(repo, "guide.md"), "guide\n");
  fs.mkdirSync(path.join(repo, "content/docs"), { recursive: true });
  fs.renameSync(path.join(repo, "guide.md"), path.join(repo, "content/docs/guide.mdx"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  assert.equal(spawnSync("git", ["init", "-q"], { cwd: repo }).status, 0);
  assert.equal(spawnSync("git", ["add", "content/docs/guide.mdx"], { cwd: repo }).status, 0);
  const stub = path.join(bin, "czg");
  fs.writeFileSync(stub, '#!/usr/bin/env node\nconsole.log("[stub-czg] launched");\n');
  fs.chmodSync(stub, 0o755);

  const result = spawnSync(
    process.execPath,
    [path.resolve(__dirname, "../cli/commit.cjs"), "--no-ai"],
    {
      cwd: repo,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${bin}${path.delimiter}${process.env.PATH || ""}`,
        CZG_AI_MANUAL_TYPE: "1",
        CZG_DEBUG: "1",
      },
    },
  );

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\[stub-czg\] launched/);
  const marker = "[czg-debug] czg 启动前诊断（phase=no-ai-flag）\n";
  const start = result.stderr.indexOf(marker);
  assert.notEqual(start, -1, result.stderr);
  const snapshot = JSON.parse(result.stderr.slice(start + marker.length));
  assert.equal(snapshot.environment.CZG_TYPE, "docs");
  assert.equal(snapshot.final.type, "docs");
  assert.equal(snapshot.final.scope, "docs");
  assert.ok(snapshot.czgPrompt.skipQuestions.includes("type"));
  assert.ok(snapshot.czgPrompt.skipQuestions.includes("scope"));
  assert.ok(snapshot.czgPrompt.skipQuestions.includes("breaking"));
});
