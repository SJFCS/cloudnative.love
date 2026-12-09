"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const policy = require("../../policy.cjs");
const { parseAiResponse, normalizeScope } = require("../../ai/parser.cjs");

const types = policy.types.map(({ value }) => value);

test("parses fenced JSON and cleans commit fields", () => {
  const result = parseAiResponse(
    [
      "```json",
      JSON.stringify({
        type: "FEAT",
        scope: "chore(api)",
        subject: "feat(api): add parser.",
        body: "line 1\n\n\n\nline 2",
      }),
      "```",
    ].join("\n"),
    types,
  );

  assert.deepEqual(result, {
    type: "feat",
    scope: "api",
    subject: "add parser",
    body: "line 1\n\nline 2",
  });
});

test("falls back to plain text subject for non-JSON responses", () => {
  const result = parseAiResponse("fix: 修正 AI 返回格式。", types);

  assert.deepEqual(result, {
    type: "",
    scope: "",
    subject: "修正 AI 返回格式",
    body: "",
  });
});

test("removes a duplicated gitmoji and normalizes array bodies", () => {
  const result = parseAiResponse(
    JSON.stringify({
      type: "chore",
      scope: "repo-foundry",
      subject: "🔧 集成提交与发布工具链",
      body: ["配置提交校验", "- 引入发布脚本"],
    }),
    types,
    policy.types.map(({ emoji }) => emoji),
  );

  assert.deepEqual(result, {
    type: "chore",
    scope: "repo-foundry",
    subject: "集成提交与发布工具链",
    body: "- 配置提交校验\n- 引入发布脚本",
  });
});

test("rejects unknown scopes when custom scopes are disabled", () => {
  assert.equal(normalizeScope("unknown", ["api"], ",", false), "");
  assert.equal(normalizeScope("unknown", ["api"], ",", true), "unknown");
});
