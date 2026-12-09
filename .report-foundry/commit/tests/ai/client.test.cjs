"use strict";

const assert = require("node:assert/strict");
const { mkdtempSync, mkdirSync, rmSync, writeFileSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { loadAiSettings, requestCompletion } = require("../../ai/client.cjs");

test("loads repository settings after global settings", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "commit-client-"));
  const home = path.join(root, "home");
  const repo = path.join(root, "repo");
  mkdirSync(path.join(home, ".config"), { recursive: true });
  mkdirSync(repo);
  writeFileSync(
    path.join(home, ".config", ".czrc"),
    JSON.stringify({
      apiEndpoint: "https://global.example/v1",
      apiModel: "global-model",
    }),
  );
  writeFileSync(
    path.join(repo, ".czrc"),
    JSON.stringify({
      apiModel: "repo-model",
      apiExtraBody: { temperature: 0 },
    }),
  );

  const settings = loadAiSettings({
    repoRoot: repo,
    homeDir: home,
    env: { CZ_OPENAI_API_KEY: "secret" },
    defaultEndpoint: "https://default.example/v1",
    defaultModel: "default-model",
  });

  assert.deepEqual(settings, {
    token: "secret",
    endpoint: "https://global.example/v1",
    model: "repo-model",
    extraBody: { temperature: 0 },
  });
  rmSync(root, { recursive: true, force: true });
});

test("sends an OpenAI-compatible chat completion request", async () => {
  let captured;
  const content = await requestCompletion({
    settings: {
      token: "secret",
      endpoint: "https://api.example/v1/",
      model: "model",
      extraBody: { temperature: 0 },
    },
    question: "make a commit",
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: '{"subject":"ok"}' } }],
        }),
      };
    },
  });

  assert.equal(content, '{"subject":"ok"}');
  assert.equal(captured.url, "https://api.example/v1/chat/completions");
  assert.equal(captured.init.headers.Authorization, "Bearer secret");
  const body = JSON.parse(captured.init.body);
  assert.equal(body.model, "model");
  assert.equal(body.messages[0].content, "make a commit");
  assert.equal(body.temperature, 0);
});
