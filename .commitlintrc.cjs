"use strict";

/**
 * commitlint + czg 适配入口。
 *
 * 规则在 .report-foundry/commit。
 * 此文件只负责把统一上下文转换为 commitlint 和 cz-git 所需的格式。
 */

const policy = require("./.report-foundry/commit/policy.cjs");
const { createCommitlintConfig } = require("./.report-foundry/commit/adapters/commitlint.cjs");
const { createCzgPrompt, toPromptState } = require("./.report-foundry/commit/adapters/czg.cjs");
const { contextFromEnvironment } = require("./.report-foundry/commit/core/workflow.cjs");

const context = contextFromEnvironment(process.env, { policy });
const prompt = createCzgPrompt(policy, context);
const commitlintConfig = createCommitlintConfig(policy, prompt, context);

if (process.env.COMMITLINT_DEBUG === "1") {
  console.error(JSON.stringify(toPromptState(context), null, 2));
}

module.exports = commitlintConfig;
