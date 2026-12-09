"use strict";

const { spawnSync } = require("node:child_process");

/**
 * Git 读取边界。
 *
 * 本模块是提交流程中唯一直接执行 Git 查询的地方。上层只接收纯数据，因此规则解析、
 * AI 编排和 czg 适配都可以在不创建真实提交的情况下测试。
 *
 * 设计约束：
 *   - 所有命令都使用参数数组执行，不经过 shell，避免路径中的空格或元字符被解释；
 *   - stderr 被丢弃，调用方通过空结果或上层回退处理“当前不是 Git 仓库”等场景；
 *   - 暂存区 diff 统一限制在 20 MiB，防止大型二进制变更耗尽内存。
 */

const GIT_MAX_BUFFER_BYTES = 20 * 1024 * 1024;

/**
 * 同步执行 Git 并返回 stdout。
 *
 * Git 非零退出、无法启动或输出为空时统一返回空字符串。这种“查询失败即空值”的契约
 * 适合本地提交钩子：调用方可以据此回退到普通交互流程，而不必区分每一种 Git 错误。
 *
 * @param {string[]} args 传给 git 的参数
 * @param {{cwd?: string}} [options] 执行目录
 * @returns {string} 成功时的 stdout，失败时为空字符串
 */
function runGit(args, options = {}) {
  const result = spawnSync("git", args, {
    cwd: options.cwd || process.cwd(),
    encoding: "utf8",
    maxBuffer: GIT_MAX_BUFFER_BYTES,
    stdio: ["ignore", "pipe", "ignore"],
  });
  return result.status === 0 ? result.stdout : "";
}

/**
 * 读取当前仓库根目录。
 *
 * 返回空字符串表示当前目录不在 Git 工作树中；调用方需要自行决定是否回退到 cwd。
 *
 * @param {string} [cwd] 查询起点
 * @returns {string} 绝对仓库根目录或空字符串
 */
function readRepositoryRoot(cwd = process.cwd()) {
  return runGit(["rev-parse", "--show-toplevel"], { cwd }).trim();
}

/**
 * 列出暂存区中的文件路径。
 *
 * 使用 `git diff --cached --name-only` 而不是扫描工作区，确保规则只根据本次将提交
 * 的内容做判断。输出按行拆分并过滤空行，保留 Git 返回的相对路径。
 *
 * @param {string} [cwd] 仓库目录
 * @returns {string[]} 暂存文件相对路径
 */
function readStagedFiles(cwd = process.cwd()) {
  return runGit(["diff", "--cached", "--name-only"], { cwd }).split(/\r?\n/).filter(Boolean);
}

/**
 * 读取用于 AI 分析的 diff。
 *
 * @param {object} [options]
 * @param {string} [options.cwd] 仓库目录
 * @param {string[]} [options.ignore] 需要排除的 pathspec
 * @param {boolean} [options.allChanges] true 时比较 HEAD，包含暂存与未暂存变更
 * @param {number} [options.limit] 最大字符数；Infinity 表示不截断
 * @returns {string} Git diff 文本
 */
function readStagedDiff({
  cwd = process.cwd(),
  ignore = [],
  allChanges = false,
  limit = Infinity,
} = {}) {
  // 普通模式只读取 index（--cached）；CZ_ALL_CHANGE_MODE 允许把工作区变更也送给 AI。
  const revision = allChanges ? "HEAD" : "--cached";
  // `:(exclude)` 是 Git pathspec 的排除语法，可避免把锁文件或大生成物发给模型。
  const excludes = ignore.map((item) => `:(exclude)${item}`);
  const diff = runGit(["diff", "--no-ext-diff", revision, "--", ...excludes], { cwd });
  return Number.isFinite(limit) ? diff.slice(0, limit) : diff;
}

/**
 * 创建统一 staged 数据结构。
 *
 * 复制 files 数组，避免调用方后续修改原数组时污染上下文。
 *
 * @param {string[]} [files] 暂存文件
 * @param {string} [diff] diff 文本
 * @returns {{files: string[], diff: string}} staged 上下文
 */
function createStagedContext(files = [], diff = "") {
  return {
    files: [...files],
    diff,
  };
}

module.exports = {
  runGit,
  readRepositoryRoot,
  readStagedFiles,
  readStagedDiff,
  createStagedContext,
};
