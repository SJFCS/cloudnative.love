"use strict";

/**
 * 提交流程的共享终端 spinner。
 *
 * 动画只写入传入的 stream（默认 stderr），因此不会污染 stdout；非 TTY、TERM=dumb 或
 * CZG_NO_SPINNER=1 时自动降级为普通状态行。finish 是一次性的，防止 stop/fail 重复输出。
 */

const DEFAULT_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const DEFAULT_INTERVAL = 80;
const SUCCESS_MARK = "✔";
const FAILURE_MARK = "✖";
const GREEN = "\x1b[32m";
const RED = "\x1b[31m";
const RESET = "\x1b[0m";

/**
 * 判断终端是否支持刷新行和颜色等控制序列。
 *
 * @param {NodeJS.WriteStream} stream 输出流
 * @param {NodeJS.ProcessEnv} env 环境变量
 * @returns {boolean} 是否为可用交互终端
 */
function terminalSupportsControls(stream, env) {
  return Boolean(stream?.isTTY) && String(env.TERM || "").toLowerCase() !== "dumb";
}

/**
 * 判断是否启用动态 spinner。
 *
 * @param {NodeJS.WriteStream} stream 输出流
 * @param {NodeJS.ProcessEnv} env 环境变量
 * @returns {boolean} 是否播放动画
 */
function spinnerEnabled(stream, env) {
  return terminalSupportsControls(stream, env) && env.CZG_NO_SPINNER !== "1";
}

/**
 * 格式化成功/失败状态行。
 *
 * NO_COLOR 只要存在就禁色，即使值为空字符串；这与 https://no-color.org/ 的约定一致。
 *
 * @param {string} mark 状态符号
 * @param {string} color ANSI 颜色码
 * @param {string} message 状态文字
 * @param {NodeJS.WriteStream} stream 输出流
 * @param {NodeJS.ProcessEnv} env 环境变量
 * @returns {string} 状态行文本
 */
function formatStatus(mark, color, message, stream, env) {
  const useColor = terminalSupportsControls(stream, env) && !Object.hasOwn(env, "NO_COLOR");

  return useColor ? `${color}${mark}${RESET} ${message}` : `${mark} ${message}`;
}

/**
 * 创建 spinner 控制器。
 *
 * @param {string} message 等待期间的提示
 * @param {object} [options]
 * @param {NodeJS.WriteStream} [options.stream] 输出流
 * @param {NodeJS.ProcessEnv} [options.env] 环境变量
 * @param {string[]} [options.frames] 自定义动画帧
 * @param {number} [options.interval] 帧间隔，单位毫秒
 * @returns {{stop: (message?: string) => void, fail: (message?: string) => void}}
 *   stop 和 fail 均幂等
 */
function createSpinner(message, options = {}) {
  const stream = options.stream || process.stderr;
  const env = options.env || process.env;
  const frames = options.frames || DEFAULT_FRAMES;
  const enabled = spinnerEnabled(stream, env);
  let timer = null;
  let frame = 0;
  let stopped = false;

  if (enabled) {
    // 每次绘制先回车并清行，保证无论文字长短都覆盖上一帧。
    const draw = () => {
      stream.write(`\r\x1b[K${frames[frame]} ${message}`);
      frame = (frame + 1) % frames.length;
    };
    draw();
    timer = setInterval(draw, options.interval ?? DEFAULT_INTERVAL);
    timer.unref?.();
  } else {
    stream.write(`${message}\n`);
  }

  const finish = (mark, color, message) => {
    // stop() 和 fail() 共享同一终止状态，避免失败后再输出成功标记。
    if (stopped) return;
    stopped = true;
    if (timer) clearInterval(timer);
    if (enabled) stream.write("\r\x1b[K");
    if (message) {
      stream.write(`${formatStatus(mark, color, message, stream, env)}\n`);
    }
  };

  return {
    stop(doneMessage = "") {
      finish(SUCCESS_MARK, GREEN, doneMessage);
    },
    fail(failureMessage = "执行失败") {
      finish(FAILURE_MARK, RED, failureMessage);
    },
  };
}

module.exports = {
  DEFAULT_FRAMES,
  createSpinner,
  spinnerEnabled,
};
