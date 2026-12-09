"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const policy = require("../policy.cjs");
const { prepareContext, enrichWithAi } = require("../core/workflow.cjs");

function response(value) {
  return JSON.stringify(value);
}

test("path-rule type wins while a valid AI scope is retained", async () => {
  const original = prepareContext({
    policy,
    files: ["package.json"],
    env: { CZG_TYPE_MODE: "matched" },
  });
  const context = await enrichWithAi({
    policy,
    context: original,
    diff: "diff",
    settings: {},
    request: async () =>
      response({
        type: "feat",
        scope: "📦 deps",
        subject: "feat: update packages",
        body: "upgrade dependencies",
      }),
    env: { CZG_TYPE_MODE: "matched" },
  });

  assert.equal(context.commit.type, "chore");
  assert.equal(context.commit.scope, "📦 deps");
  assert.equal(context.commit.subject, "update packages");
  assert.equal(context.commit.body, "upgrade dependencies");
  assert.ok(context.interaction.skip.includes("subject"));
  assert.ok(context.interaction.skip.includes("body"));
});

test("AI type priority resolves a code-path type conflict", async () => {
  const context = prepareContext({
    policy,
    files: ["app/feature.tsx"],
    env: {
      CZG_TYPE_MODE: "matched",
      CZG_AI_TYPE_PRIORITY: "ai",
      CZG_AI_SCOPE_PRIORITY: "ai",
    },
  });
  const enriched = await enrichWithAi({
    policy,
    context,
    diff: "diff",
    settings: {},
    request: async () =>
      response({
        type: "feat",
        scope: "api",
        subject: "add feature",
      }),
    env: {
      CZG_TYPE_MODE: "matched",
      CZG_AI_TYPE_PRIORITY: "ai",
      CZG_AI_SCOPE_PRIORITY: "ai",
    },
  });

  assert.equal(enriched.commit.type, "feat");
  assert.equal(enriched.commit.scope, "site");
});

test("AI only sees path-matched types when rules have matches", async () => {
  const env = {
    CZG_TYPE_MODE: "matched",
    CZG_AI_TYPE_PRIORITY: "ai",
    CZG_AI_SCOPE_PRIORITY: "ai",
  };
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx", "package.json"],
    env,
  });
  let question = "";
  const enriched = await enrichWithAi({
    policy,
    context,
    diff: "diff",
    settings: {},
    request: async (payload) => {
      question = payload.question;
      return response({
        type: "docs",
        scope: "docs",
        subject: "update docs",
      });
    },
    env,
  });

  assert.match(question, /Available types: docs, chore\n/);
  assert.equal(enriched.commit.type, "docs");
});

test("explicit type restricts the AI prompt to that type", async () => {
  const env = {
    CZG_TYPE: "fix",
    CZG_TYPE_MODE: "matched",
    CZG_AI_TYPE_PRIORITY: "ai",
    CZG_AI_SCOPE_PRIORITY: "ai",
  };
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx", "package.json"],
    env,
  });
  let question = "";
  const enriched = await enrichWithAi({
    policy,
    context,
    diff: "diff",
    settings: {},
    request: async (payload) => {
      question = payload.question;
      return response({
        type: "fix",
        scope: "api",
        subject: "fix issue",
      });
    },
    env,
  });

  assert.match(question, /Available types: fix\n/);
  assert.match(question, /Current rule-selected type: fix\n/);
  assert.equal(enriched.commit.type, "fix");
});

test("fixed type cannot reuse a scope owned by another type", async () => {
  const env = {
    CZG_TYPE: "fix",
    CZG_TYPE_MODE: "matched",
    CZG_AI_TYPE_PRIORITY: "ai",
    CZG_AI_SCOPE_PRIORITY: "ai",
    CZG_AI_MANUAL_SCOPE: "1",
  };
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx", ".report-foundry/commit/cli/commit.cjs"],
    env,
  });
  let question = "";
  const enriched = await enrichWithAi({
    policy,
    context,
    diff: "diff",
    settings: {},
    request: async (payload) => {
      question = payload.question;
      return response({
        type: "fix",
        scope: "design",
        subject: "prevent scope leak",
      });
    },
    env,
  });

  assert.match(question, /Available scopes: site\n/);
  assert.doesNotMatch(question, /design/);
  assert.equal(enriched.commit.type, "fix");
  assert.equal(enriched.commit.scope, "");
});

test("fixed type rejects another type's scope when no rule scope exists", async () => {
  const env = {
    CZG_TYPE: "fix",
    CZG_TYPE_MODE: "matched",
    CZG_AI_TYPE_PRIORITY: "ai",
    CZG_AI_SCOPE_PRIORITY: "ai",
  };
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx"],
    env,
  });
  const enriched = await enrichWithAi({
    policy,
    context,
    diff: "diff",
    settings: {},
    request: async () =>
      response({
        type: "fix",
        scope: "design",
        subject: "prevent scope leak",
      }),
    env,
  });

  assert.equal(enriched.commit.type, "fix");
  assert.equal(enriched.commit.scope, "");
});

test("manual type keeps defaults from the AI-selected type after a type conflict", async () => {
  const env = {
    CZG_TYPE_MODE: "matched",
    CZG_AI_TYPE_PRIORITY: "ai",
    CZG_AI_SCOPE_PRIORITY: "ai",
    CZG_AI_MANUAL_TYPE: "1",
    CZG_AI_MANUAL_SCOPE: "1",
  };
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx", ".lefthook.yaml"],
    env,
  });
  const enriched = await enrichWithAi({
    policy,
    context,
    diff: "diff",
    settings: {},
    request: async () =>
      response({
        type: "docs",
        scope: "docs",
        subject: "update docs",
      }),
    env,
  });

  assert.equal(enriched.commit.type, "docs");
  assert.equal(enriched.commit.scope, "docs");
  assert.equal(enriched.commit.breaking, false);
  assert.equal(enriched.interaction.typeInteractive, true);
  assert.ok(!enriched.interaction.skip.includes("type"));
  assert.ok(!enriched.interaction.skip.includes("scope"));
  assert.ok(enriched.interaction.skip.includes("markBreaking"));
  assert.ok(enriched.interaction.skip.includes("breaking"));
});

test("manual scope restores the scope question without clearing the rule default", () => {
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx"],
    env: { CZG_AI_MANUAL_SCOPE: "1" },
  });

  assert.equal(context.commit.scope, "docs");
  assert.ok(!context.interaction.skip.includes("scope"));
});

test("manual scope keeps the AI-selected value but reopens the question", async () => {
  const env = {
    CZG_TYPE_MODE: "matched",
    CZG_AI_TYPE_PRIORITY: "ai",
    CZG_AI_SCOPE_PRIORITY: "ai",
    CZG_AI_MANUAL_SCOPE: "1",
  };
  const context = prepareContext({
    policy,
    files: ["app/feature.tsx"],
    env,
  });
  const enriched = await enrichWithAi({
    policy,
    context,
    diff: "diff",
    settings: {},
    request: async () =>
      response({
        type: "feat",
        scope: "site",
        subject: "add feature",
      }),
    env,
  });

  assert.equal(enriched.commit.type, "feat");
  assert.equal(enriched.commit.scope, "site");
  assert.ok(enriched.interaction.skip.includes("type"));
  assert.ok(!enriched.interaction.skip.includes("scope"));
});

test("AI-selected type and scope skip duplicate questions", async () => {
  const context = prepareContext({
    policy,
    files: ["app/feature.tsx"],
    env: { CZG_TYPE_MODE: "matched", CZG_AI_TYPE_PRIORITY: "ai" },
  });
  const enriched = await enrichWithAi({
    policy,
    context,
    diff: "diff",
    settings: {},
    request: async () =>
      response({
        type: "feat",
        scope: "site",
        subject: "add feature",
      }),
    env: { CZG_TYPE_MODE: "matched", CZG_AI_TYPE_PRIORITY: "ai" },
  });

  assert.equal(enriched.commit.type, "feat");
  assert.equal(enriched.commit.scope, "site");
  assert.ok(enriched.interaction.skip.includes("type"));
  assert.ok(enriched.interaction.skip.includes("scope"));
  assert.ok(enriched.interaction.skip.includes("subject"));
});

test("typeMode all does not force type selection for one matched type", async () => {
  const env = { CZG_TYPE_MODE: "all" };
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx"],
    env,
  });
  const enriched = await enrichWithAi({
    policy,
    context,
    diff: "diff",
    settings: {},
    request: async () =>
      response({
        type: "docs",
        scope: "docs",
        subject: "update docs",
      }),
    env,
  });

  assert.equal(enriched.interaction.typeInteractive, false);
  assert.equal(enriched.commit.type, "docs");
  assert.equal(enriched.commit.scope, "docs");
  assert.ok(enriched.interaction.skip.includes("type"));
  assert.ok(enriched.interaction.skip.includes("scope"));
});

test("AI does not hide type selection when multiple types match", async () => {
  const context = prepareContext({
    policy,
    files: ["content/docs/guide.mdx", "package.json"],
    env: {},
  });
  const enriched = await enrichWithAi({
    policy,
    context,
    diff: "diff",
    settings: {},
    request: async () =>
      response({
        type: "docs",
        scope: "docs",
        subject: "update docs",
      }),
    env: {},
  });

  assert.deepEqual(enriched.interaction.candidates.type, ["docs", "chore"]);
  assert.ok(!enriched.interaction.skip.includes("type"));
  assert.ok(!enriched.interaction.skip.includes("scope"));
  assert.equal(enriched.commit.scope, "");
});

test("uses the rule scope without retrying when a strict scope already exists", async () => {
  const context = prepareContext({
    policy,
    files: ["package.json"],
    env: { CZG_TYPE_MODE: "matched", CZG_AI_TYPE_PRIORITY: "ai" },
  });
  const replies = [
    response({
      type: "chore",
      scope: "invalid",
      subject: "update maintenance",
    }),
    response({
      type: "chore",
      scope: "📦 packaging",
      subject: "update maintenance",
    }),
  ];
  let calls = 0;
  const enriched = await enrichWithAi({
    policy,
    context,
    diff: "diff",
    settings: {},
    request: async () => replies[calls++],
    env: { CZG_TYPE_MODE: "matched", CZG_AI_TYPE_PRIORITY: "ai" },
  });

  assert.equal(calls, 1);
  assert.equal(enriched.commit.type, "chore");
  assert.equal(enriched.commit.scope, "📦 deps");
});

test("AI receives scopes discovered from conflicting path rules", async () => {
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
          scope: "http-api",
        },
      ],
    },
  };
  const context = prepareContext({
    policy: customPolicy,
    files: ["web/app.js", "api/server.js"],
    env: { CZG_AI_TYPE_PRIORITY: "ai" },
  });
  const enriched = await enrichWithAi({
    policy: customPolicy,
    context,
    diff: "diff",
    settings: {},
    request: async () =>
      response({
        type: "feat",
        scope: "web-client",
        subject: "add web client",
      }),
    env: { CZG_AI_TYPE_PRIORITY: "ai" },
  });

  assert.deepEqual(
    context.interaction.candidates.scopeByType.feat.map(({ name }) => name),
    ["web-client"],
  );
  assert.deepEqual(
    context.interaction.candidates.scopeByType.fix.map(({ name }) => name),
    ["http-api"],
  );
  assert.deepEqual(
    Object.values(context.interaction.candidates.scopeByType).flatMap((items) =>
      items.map(({ name }) => name),
    ),
    ["web-client", "http-api"],
  );
  assert.equal(enriched.commit.type, "feat");
  assert.equal(enriched.commit.scope, "web-client");
  assert.ok(enriched.interaction.skip.includes("type"));
  assert.ok(enriched.interaction.skip.includes("scope"));
});

test("AI-selected type reapplies its breaking rule after a type conflict", async () => {
  const customPolicy = {
    ...policy,
    pathRules: {
      typeMode: "matched",
      scopeMode: "candidates",
      rules: [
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
          markBreaking: true,
        },
      ],
    },
  };
  const env = {
    CZG_AI_TYPE_PRIORITY: "ai",
    CZG_AI_SCOPE_PRIORITY: "ai",
  };
  const context = prepareContext({
    policy: customPolicy,
    files: ["docs/guide.md", "api/server.js"],
    env,
  });
  const enriched = await enrichWithAi({
    policy: customPolicy,
    context,
    diff: "diff",
    settings: {},
    request: async () =>
      response({
        type: "fix",
        scope: "api",
        subject: "replace endpoint",
      }),
    env,
  });

  assert.equal(context.commit.breaking, undefined);
  assert.equal(enriched.commit.type, "fix");
  assert.equal(enriched.commit.scope, "api");
  assert.equal(enriched.commit.breaking, true);
  assert.ok(enriched.interaction.skip.includes("type"));
  assert.ok(enriched.interaction.skip.includes("scope"));
  assert.ok(enriched.interaction.skip.includes("markBreaking"));
  assert.ok(!enriched.interaction.skip.includes("breaking"));
});

test("AI-selected type reapplies its footer skip rules after a type conflict", async () => {
  const customPolicy = {
    ...policy,
    pathRules: {
      typeMode: "matched",
      scopeMode: "candidates",
      rules: [
        {
          name: "changelog",
          files: ["CHANGELOG/**"],
          type: "docs",
          scope: "changelog",
          markBreaking: false,
          skip: ["scope", "footerPrefix"],
        },
        {
          name: "dependencies",
          files: ["package.json"],
          type: "chore",
          scope: "📦 deps",
          markBreaking: false,
          skip: ["breaking"],
        },
      ],
    },
  };
  const env = {
    CZG_AI_TYPE_PRIORITY: "ai",
    CZG_AI_SCOPE_PRIORITY: "ai",
  };
  const context = prepareContext({
    policy: customPolicy,
    files: ["CHANGELOG/v1.md", "package.json"],
    env,
  });
  const enriched = await enrichWithAi({
    policy: customPolicy,
    context,
    diff: "diff",
    settings: {},
    request: async () =>
      response({
        type: "docs",
        scope: "changelog",
        subject: "update changelog",
      }),
    env,
  });

  assert.equal(enriched.commit.type, "docs");
  assert.equal(enriched.commit.breaking, false);
  assert.ok(enriched.interaction.skip.includes("footerPrefix"));
  assert.ok(!enriched.interaction.skip.includes("footer"));
});

test("path-rule custom scopes survive AI despite default type scopes", async () => {
  const customPolicy = {
    ...policy,
    pathRules: {
      typeMode: "matched",
      scopeMode: "candidates",
      rules: [
        {
          name: "dependencies",
          files: ["package.json"],
          type: "chore",
          scope: "custom-deps",
          defaultSubject: "更新依赖",
        },
      ],
    },
  };
  const context = prepareContext({
    policy: customPolicy,
    files: ["package.json"],
    env: {},
  });
  const enriched = await enrichWithAi({
    policy: customPolicy,
    context,
    diff: "diff",
    settings: {},
    request: async () =>
      response({
        type: "chore",
        scope: "",
        subject: "update dependencies",
      }),
    env: {},
  });

  assert.equal(enriched.commit.type, "chore");
  assert.equal(enriched.commit.scope, "custom-deps");
  assert.ok(enriched.interaction.skip.includes("scope"));
});

test("AI body skips the body question while footer follows the rule skip", async () => {
  const context = prepareContext({
    policy,
    files: ["package.json"],
    env: {},
  });
  const enriched = await enrichWithAi({
    policy,
    context,
    diff: "diff",
    settings: {},
    request: async () =>
      response({
        type: "chore",
        scope: "📦 deps",
        subject: "update dependencies",
        body: "body",
      }),
    env: {},
  });

  assert.equal(enriched.commit.body, "body");
  assert.ok(enriched.interaction.skip.includes("body"));
  assert.ok(enriched.interaction.skip.includes("markBreaking"));
  assert.ok(enriched.interaction.skip.includes("breaking"));
  assert.ok(enriched.interaction.skip.includes("footer"));
});
