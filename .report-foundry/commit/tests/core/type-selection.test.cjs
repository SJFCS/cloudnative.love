"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const policy = require("../../policy.cjs");
const { createTypeChoices, needsTypeSelection } = require("../../core/type-selection.cjs");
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

test("front type choices keep only matched types and include rule evidence", () => {
  const customPolicy = createPathPolicy([
    {
      name: "docs",
      files: ["docs/**"],
      type: "docs",
      scope: "docs",
      markBreaking: false,
      skip: ["breaking"],
    },
    {
      name: "commit-config",
      files: [".report-foundry/commit/**"],
      type: "fix",
      scope: "🤖 commit",
    },
  ]);
  const context = prepareContext({
    policy: customPolicy,
    files: ["docs/guide.md", ".report-foundry/commit/cli/commit.cjs"],
    env: {},
  });
  const choices = createTypeChoices({ policy: customPolicy, context });

  assert.deepEqual(
    choices.map(({ value }) => value),
    ["docs", "fix"],
  );
  assert.deepEqual(choices[0].ruleNames, ["docs"]);
  assert.deepEqual(choices[0].matchedFiles, ["docs/guide.md"]);
  assert.deepEqual(choices[0].scopes, ["docs"]);
  assert.equal(choices[0].breaking, false);
  assert.equal(needsTypeSelection(context), true);
});

test("typeMode all exposes the full list and no matches also falls back to all types", () => {
  const allContext = prepareContext({
    policy,
    files: ["docs/guide.md", ".lefthook.yaml"],
    env: { CZG_TYPE_MODE: "all" },
  });
  const emptyPolicy = createPathPolicy([]);
  const emptyContext = prepareContext({
    policy: emptyPolicy,
    files: ["unknown.txt"],
    env: {},
  });

  assert.deepEqual(
    createTypeChoices({ policy, context: allContext }).map(({ value }) => value),
    policy.types.map(({ value }) => value),
  );
  assert.deepEqual(
    createTypeChoices({ policy: emptyPolicy, context: emptyContext }).map(({ value }) => value),
    policy.types.map(({ value }) => value),
  );
  assert.equal(needsTypeSelection(emptyContext), true);
});

test("a selected type clears the need for a front selection", () => {
  const context = prepareContext({
    policy,
    files: ["docs/guide.md", ".lefthook.yaml"],
    env: { CZG_TYPE: "docs" },
  });

  assert.equal(context.interaction.typeInteractive, false);
  assert.equal(needsTypeSelection(context), false);
});

test("CZG_NO_RULES exposes all types without rule evidence", () => {
  const context = prepareContext({
    policy,
    files: ["docs/guide.md"],
    env: { CZG_NO_RULES: "1" },
  });
  const choices = createTypeChoices({ policy, context, disabled: true });

  assert.deepEqual(
    choices.map(({ value }) => value),
    policy.types.map(({ value }) => value),
  );
  assert.ok(choices.every(({ ruleNames }) => ruleNames.length === 0));
});
