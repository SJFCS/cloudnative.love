"use strict";

const { readFileSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { responseText } = require("./parser.cjs");

/**
 * OpenAI-compatible AI 配置与 HTTP 客户端。
 *
 * 安全边界：
 *   - Token 只从 CZ_OPENAI_TOKEN / CZ_OPENAI_API_KEY 或本地 .czrc 读取；
 *   - Token 仅写入 Authorization 请求头，不写日志、不进入错误消息；
 *   - 响应体错误只保留前 300 个字符，避免终端被网关页面刷屏。
 */

const DEFAULT_TIMEOUT_MS = 60 * 1000;
const MAX_ERROR_BODY_CHARS = 300;
const CHAT_COMPLETIONS_PATH = "/chat/completions";

/**
 * 读取 JSON 配置；文件不存在或内容非法时返回空对象。
 *
 * 配置读取失败不应阻止普通提交流程，因此这里有意吞掉异常。
 *
 * @param {string} file 配置文件路径
 * @returns {object} 配置对象
 */
function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

/**
 * 加载 AI 设置。
 *
 * 配置文件按“用户配置目录 -> 用户 home 根目录 -> 仓库根目录”合并，后者覆盖前者。
 * Token 优先使用环境变量，便于 Bitwarden/CI 注入；endpoint/model/extraBody 来自 .czrc。
 *
 * @param {object} [options]
 * @param {string} [options.repoRoot] 仓库根目录
 * @param {NodeJS.ProcessEnv} [options.env] 环境变量
 * @param {string} [options.homeDir] 用户主目录
 * @param {string} [options.defaultEndpoint] 默认 API endpoint
 * @param {string} [options.defaultModel] 默认模型
 * @returns {{token: string, endpoint: string, model: string, extraBody: object}}
 *   AI 设置
 */
function loadAiSettings({
  repoRoot,
  env = process.env,
  homeDir = os.homedir(),
  defaultEndpoint,
  defaultModel,
} = {}) {
  const configs = [
    readJson(path.join(homeDir, ".config", ".czrc")),
    readJson(path.join(homeDir, ".czrc")),
    readJson(path.join(repoRoot, ".czrc")),
  ];
  // Object.assign 按数组顺序合并，仓库配置最后应用，因此拥有最高优先级。
  const fileConfig = Object.assign({}, ...configs);
  return {
    token: env.CZ_OPENAI_TOKEN || env.CZ_OPENAI_API_KEY || fileConfig.openAIToken || "",
    endpoint: fileConfig.apiEndpoint || defaultEndpoint,
    model: fileConfig.apiModel || defaultModel,
    extraBody: fileConfig.apiExtraBody || {},
  };
}

/**
 * 从 chat completion 响应中提取文本。
 *
 * 同时兼容新式 `choices[0].message.content` 与部分代理的 `choices[0].text`。
 *
 * @param {object} data 响应 JSON
 * @returns {string} 模型文本
 */
function apiContent(data) {
  const choice = data?.choices?.[0];
  if (!choice) return "";
  if (choice.message) return responseText(choice.message.content);
  return responseText(choice.text);
}

/**
 * 移除 endpoint 末尾斜杠，避免拼出双斜杠路径。
 *
 * @param {unknown} value endpoint
 * @returns {string} 规范化 endpoint
 */
function normalizeEndpoint(value) {
  return String(value || "").replace(/\/+$/, "");
}

/**
 * 构造 OpenAI-compatible chat completion 请求体。
 *
 * extraBody 最后展开，允许用户在 .czrc 中覆盖默认 temperature、max_tokens 等参数。
 *
 * @param {object} settings AI 设置
 * @param {string} question Prompt
 * @returns {object} 请求 JSON
 */
function createRequestBody(settings, question) {
  return {
    model: settings.model,
    messages: [{ role: "user", content: question }],
    stream: false,
    top_p: 1,
    temperature: 0.2,
    max_tokens: 4096,
    ...settings.extraBody,
  };
}

/**
 * 请求一次非流式 chat completion。
 *
 * fetchImpl 和 timeoutMs 可注入，便于测试和上层统一控制超时。HTTP 非 2xx 会抛出
 * 包含状态码的异常；空内容也会失败，让 workflow 回退到普通提交模式。
 *
 * @param {object} options
 * @param {object} options.settings AI 设置
 * @param {string} options.question Prompt
 * @param {Function} [options.fetchImpl] fetch 实现
 * @param {number} [options.timeoutMs] 超时毫秒数
 * @returns {Promise<string>} 模型返回文本
 */
async function requestCompletion({
  settings,
  question,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  if (!settings?.token) {
    throw new Error("未配置 AI Key");
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("当前 Node.js 环境不支持 fetch");
  }

  const response = await fetchImpl(
    `${normalizeEndpoint(settings.endpoint)}${CHAT_COMPLETIONS_PATH}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${settings.token}`,
      },
      body: JSON.stringify(createRequestBody(settings, question)),
      signal: AbortSignal.timeout(timeoutMs),
    },
  );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`HTTP ${response.status}: ${body.slice(0, MAX_ERROR_BODY_CHARS)}`);
  }

  const content = apiContent(await response.json());
  if (!content.trim()) throw new Error("AI 返回了空内容");
  return content;
}

module.exports = {
  readJson,
  loadAiSettings,
  requestCompletion,
};
