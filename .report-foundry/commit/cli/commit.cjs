#!/usr/bin/env node
"use strict";

/**
 * 交互式提交入口。
 *
 * 职责：
 *   1. 切换到仓库根目录并清理旧的序列化上下文；
 *   2. 在显式禁用、已有 subject 或缺少 AI 凭据/ diff 时直接启动 czg；
 *   3. 其他情况下生成一次 AI 摘要，把结果写入 CZG_COMMIT_CONTEXT 后启动 czg。
 *
 * 无论 AI 是否可用，最终都由 czg 收集交互答案、由 commitlint 校验最终消息。
 */

const { spawnSync } = require("node:child_process");

const policy = require("../policy.cjs");
const { readRepositoryRoot, readStagedDiff, readStagedFiles } = require("../core/context.cjs");
const { loadAiSettings, requestCompletion } = require("../ai/client.cjs");
const {
  CONTEXT_ENV,
  prepareContext,
  serializeContext,
  enrichWithAi,
  normalizePriority,
} = require("../core/workflow.cjs");
const {
  createCzgDebugSnapshot,
  isDebugEnabled,
  printCzgDebugSnapshot,
} = require("../core/debug.cjs");
const { createTypeChoices, needsTypeSelection } = require("../core/type-selection.cjs");
const { selectType } = require("./type-picker.cjs");
const { createSpinner } = require("../core/spinner.cjs");

const NO_AI_FLAG = "--no-ai";

/**
 * 启动 czg，并把控制权和退出码交给它。
 *
 * 末尾统一追加 --no-ai，防止 czg 自己再次触发 AI，形成双请求或覆盖本仓库已生成的
 * 上下文。spawnSync 的 signal 终止没有数字状态码，这里按失败（1）处理。
 *
 * @param {string} repoRoot 仓库根目录
 * @param {string[]} args czg 参数
 * @param {NodeJS.ProcessEnv} env 子进程环境
 * @param {object} options
 * @param {object} options.context 启动 czg 使用的统一上下文
 * @param {string} options.phase 当前规则/AI 阶段
 * @returns {never} 函数通过 process.exit() 结束进程
 */
function runCzg(repoRoot, args, env, { context, phase }) {
  if (isDebugEnabled(env)) {
    printCzgDebugSnapshot(
      createCzgDebugSnapshot({
        policy,
        context,
        env,
        phase,
      }),
    );
  }

  const result = spawnSync("czg", args, {
    cwd: repoRoot,
    env,
    stdio: "inherit",
  });
  if (result.error) {
    console.error(`[czg-ai] 无法启动 czg：${result.error.message}`);
    process.exit(1);
  }
  process.exit(result.status === null ? 1 : result.status);
}

/**
 * 在 AI 和 czg 之前选定唯一 type，并按该 type 重新解析全部规则。
 *
 * 这一步把原本只能留到 czg 菜单里的 type 决策前置，使 breaking、footer、scope 和
 * skipQuestions 都能基于最终 type 一次性确定。返回新的 env，后续 AI 和 czg 共用。
 *
 * @param {object} options
 * @param {object} options.policy 提交策略
 * @param {object} options.context 首轮统一上下文
 * @param {string[]} options.files 暂存文件
 * @param {NodeJS.ProcessEnv} options.env 当前环境变量
 * @returns {{context: object, env: NodeJS.ProcessEnv}} 选定后的上下文与环境
 */
async function selectAndResolveType({ policy, context, files, env, picker = selectType }) {
  const choices = createTypeChoices({
    policy,
    context,
    disabled: env.CZG_NO_RULES === "1",
  });
  const type = await picker({
    choices,
    initialType: context.commit.type || context.rule.type,
    showDetails: env.CZG_DEBUG === "1",
  });
  const selectedEnv = {
    ...env,
    CZG_TYPE: type,
  };
  return {
    context: prepareContext({
      policy,
      files,
      env: selectedEnv,
    }),
    env: selectedEnv,
  };
}

/**
 * 执行主流程。
 *
 * @returns {Promise<void>}
 */
async function main() {
  const args = process.argv.slice(2);
  const czgArgs = args.includes(NO_AI_FLAG) ? args : [...args, NO_AI_FLAG];
  const repoRoot = readRepositoryRoot() || process.cwd();
  process.chdir(repoRoot);

  // 旧上下文可能来自外层调用；必须在生成新上下文前移除，避免 czg 误读 stale 数据。
  let baseEnv = { ...process.env };
  delete baseEnv[CONTEXT_ENV];

  // 提前解析统一上下文，确保所有启动 czg 的分支都能输出同一份诊断快照。
  const files = readStagedFiles(repoRoot);
  let context = prepareContext({
    policy,
    files,
    env: baseEnv,
  });

  const explicitType = String(baseEnv.CZG_TYPE || "").trim();
  if (baseEnv.CZG_AI_MANUAL_TYPE === "1" && !explicitType) {
    ({ context, env: baseEnv } = await selectAndResolveType({
      policy,
      context,
      files,
      env: baseEnv,
    }));
  }

  // 显式 --no-ai、环境禁用或已提供完整 subject 时，无需请求 AI。
  if (args.includes(NO_AI_FLAG) || baseEnv.CZG_NO_AI === "1" || baseEnv.CZG_SUBJECT) {
    if (!String(baseEnv.CZG_TYPE || "").trim() && needsTypeSelection(context)) {
      ({ context, env: baseEnv } = await selectAndResolveType({
        policy,
        context,
        files,
        env: baseEnv,
      }));
    }
    const phase = args.includes(NO_AI_FLAG)
      ? "no-ai-flag"
      : baseEnv.CZG_NO_AI === "1"
        ? "no-ai-env"
        : "explicit-subject";
    runCzg(repoRoot, czgArgs, baseEnv, { context, phase });
    return;
  }

  // 先解析规则上下文，再读取 AI 设置；缺少凭据时仍可把规则上下文交给普通 czg。
  const settings = loadAiSettings({
    repoRoot,
    env: baseEnv,
    defaultEndpoint: policy.ai.defaultEndpoint,
    defaultModel: policy.ai.defaultModel,
  });
  if (!settings.token) {
    if (!String(baseEnv.CZG_TYPE || "").trim() && needsTypeSelection(context)) {
      ({ context, env: baseEnv } = await selectAndResolveType({
        policy,
        context,
        files,
        env: baseEnv,
      }));
    }
    console.error("[czg-ai] 未配置 AI Key，使用普通提交模式。");
    runCzg(repoRoot, czgArgs, baseEnv, { context, phase: "rules-no-key" });
    return;
  }

  // 空 diff 没有可供模型分析的内容，直接保留纯规则流程。
  const diff = readStagedDiff({
    cwd: repoRoot,
    ignore: policy.ai.ignore,
    allChanges: baseEnv.CZ_ALL_CHANGE_MODE === "1",
  });
  if (!diff.trim()) {
    if (!String(baseEnv.CZG_TYPE || "").trim() && needsTypeSelection(context)) {
      ({ context, env: baseEnv } = await selectAndResolveType({
        policy,
        context,
        files,
        env: baseEnv,
      }));
    }
    runCzg(repoRoot, czgArgs, baseEnv, { context, phase: "rules-empty-diff" });
    return;
  }

  // rule 优先级下 AI 不会替用户选 type；先选定并重算规则，避免 czg 静态 skip 失真。
  if (
    normalizePriority(baseEnv.CZG_AI_TYPE_PRIORITY) !== "ai" &&
    !String(baseEnv.CZG_TYPE || "").trim() &&
    needsTypeSelection(context)
  ) {
    ({ context, env: baseEnv } = await selectAndResolveType({
      policy,
      context,
      files,
      env: baseEnv,
    }));
  }

  let enriched;
  const spinner = createSpinner("[czg-ai] 正在生成 AI 摘要...");
  try {
    enriched = await enrichWithAi({
      policy,
      context,
      diff,
      settings,
      env: baseEnv,
      request: requestCompletion,
    });
    spinner.stop("[czg-ai] AI 摘要已生成");
  } catch (error) {
    spinner.fail("[czg-ai] AI 生成失败");
    console.error(`[czg-ai] AI 生成失败，使用普通提交模式：${error.message}`);
    if (!String(baseEnv.CZG_TYPE || "").trim() && needsTypeSelection(context)) {
      ({ context, env: baseEnv } = await selectAndResolveType({
        policy,
        context,
        files,
        env: baseEnv,
      }));
    }
    runCzg(repoRoot, czgArgs, baseEnv, { context, phase: "rules-ai-error" });
    return;
  }

  for (const warning of enriched.interaction.warnings) {
    console.error(warning);
  }
  runCzg(
    repoRoot,
    czgArgs,
    {
      ...baseEnv,
      [CONTEXT_ENV]: serializeContext(enriched),
    },
    { context: enriched, phase: "ai-enriched" },
  );
}

if (require.main === module) {
  main().catch((error) => {
    if (error.code === "CANCELED") {
      console.error("[commit-type] 已取消提交");
      process.exit(130);
    }
    // main 内部对可预期失败均已回退；这里只处理初始化或未捕获异常。
    console.error(`[czg-ai] ${error.message}`);
    process.exit(1);
  });
}

module.exports = {
  selectAndResolveType,
};
