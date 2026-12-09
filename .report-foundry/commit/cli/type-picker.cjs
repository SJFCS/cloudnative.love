"use strict";

const readline = require("node:readline");

const ANSI_RESET = "\x1b[0m";

/**
 * 判断当前输出是否适合使用 ANSI 颜色。
 *
 * @param {NodeJS.WriteStream} output 输出流
 * @returns {boolean} 是否启用颜色
 */
function supportsColor(output) {
  return Boolean(
    output.isTTY && !process.env.NO_COLOR && String(process.env.TERM || "") !== "dumb",
  );
}

/**
 * 按需给文本添加 ANSI 样式。
 *
 * @param {string} text 文本
 * @param {string} code ANSI 样式码
 * @param {boolean} enabled 是否启用
 * @returns {string} 样式化文本
 */
function style(text, code, enabled) {
  return enabled ? `\x1b[${code}m${text}${ANSI_RESET}` : text;
}

/**
 * 把候选项格式化为两行展示：类型标题和规则依据。
 *
 * @param {object} choice type 候选项
 * @returns {string[]} 展示行
 */
function choiceLines(choice) {
  const details = [];
  if (choice.ruleNames.length > 0) details.push(`规则 ${choice.ruleNames.join(" + ")}`);
  if (choice.scopes.length > 0) details.push(`scope ${choice.scopes.join(", ")}`);
  if (choice.breaking === false) details.push("breaking 跳过");
  if (choice.breaking === true) details.push("breaking 需说明");
  if (choice.matchedFiles.length > 0) {
    const files =
      choice.matchedFiles.length <= 2
        ? choice.matchedFiles.join(", ")
        : `${choice.matchedFiles.slice(0, 2).join(", ")} 等 ${choice.matchedFiles.length} 个`;
    details.push(files);
  } else {
    details.push("无路径规则命中");
  }
  return [choice.label, details.join(" · ")];
}

/**
 * 生成完整选择器文本，不包含光标的上一帧清理序列。
 *
 * @param {object[]} choices type 候选项
 * @param {number} active 当前高亮索引
 * @param {object} [options]
 * @param {boolean} [options.color] 是否启用颜色
 * @param {boolean} [options.showDetails] 是否展示规则、scope 和文件依据
 * @returns {string} 可直接写入终端的文本
 */
function renderChoices(choices, active, { color = false, showDetails = false } = {}) {
  const border = style("│", "2", color);
  const lines = [style(`╭─ 选择本次提交的 type（${choices.length} 个候选）`, "1;36", color)];
  if (showDetails) lines.push(border);
  choices.forEach((choice, index) => {
    const selected = index === active;
    const marker = selected ? style("❯", "1;32", color) : " ";
    const [title, detail] = choiceLines(choice);
    const titleText = style(title, selected ? "1;36" : "0", color);
    lines.push(`${border} ${marker} ${index + 1}. ${titleText}`);
    if (showDetails) {
      lines.push(`${border}    ${style(detail, "2", color)}`);
      if (index < choices.length - 1) lines.push(border);
    }
  });
  if (showDetails) lines.push(border);
  lines.push(style("╰─ ↑/↓ 或 j/k 移动 · 1–9 快速选择 · Enter 确认 · Esc 取消", "2", color));
  return `${lines.join("\n")}\n`;
}

/**
 * 让用户在前置阶段选择唯一 type。
 *
 * 非 TTY 环境无法安全读取方向键，此时采用当前默认 type 并输出提示，避免提交钩子挂起。
 * 交互模式使用 stdin keypress + ANSI 重绘，不依赖第三方 prompt 库。
 *
 * @param {object} options
 * @param {object[]} options.choices type 候选项
 * @param {string} [options.initialType] 初始高亮 type
 * @param {NodeJS.ReadStream} [options.input] 输入流
 * @param {NodeJS.WriteStream} [options.output] 输出流
 * @param {boolean} [options.showDetails] 是否展示详细匹配信息
 * @returns {Promise<string>} 选中的 type
 */
async function selectType({
  choices,
  initialType = "",
  input = process.stdin,
  output = process.stdout,
  showDetails = false,
}) {
  if (!choices.length) throw new Error("没有可选择的提交 type");
  const matchedIndex = choices.findIndex(({ value }) => value === initialType);
  const fallbackIndex = Math.max(0, matchedIndex);
  const fallback = choices[fallbackIndex].value;
  if (!input.isTTY || !output.isTTY || typeof input.setRawMode !== "function") {
    output.write(`[commit-type] 非交互终端，使用 type=${fallback}\n`);
    return fallback;
  }

  const color = supportsColor(output);
  return new Promise((resolve, reject) => {
    let active = fallbackIndex;
    let renderedLines = 0;

    const redraw = () => {
      const text = renderChoices(choices, active, { color, showDetails });
      const lineCount = text.split("\n").length - 1;
      if (renderedLines > 0) {
        output.write(`\x1b[${renderedLines}A\r\x1b[J`);
      } else {
        output.write("\r\x1b[J");
      }
      output.write(text);
      renderedLines = lineCount;
    };

    const cleanup = () => {
      input.off("keypress", onKeypress);
      input.setRawMode(false);
      input.pause();
      output.write("\x1b[?25h");
    };

    const finish = (value) => {
      cleanup();
      output.write("\r\x1b[J");
      output.write(`${style("✔", "1;32", color)} 已选择 type=${style(value, "1;36", color)}\n`);
      resolve(value);
    };

    const cancel = () => {
      cleanup();
      output.write("\r\x1b[J");
      const error = new Error("已取消 type 选择");
      error.code = "CANCELED";
      reject(error);
    };

    const onKeypress = (text, key = {}) => {
      if ((key.ctrl && key.name === "c") || key.name === "escape") {
        cancel();
        return;
      }
      if (key.name === "up" || key.name === "k") {
        active = (active - 1 + choices.length) % choices.length;
        redraw();
        return;
      }
      if (key.name === "down" || key.name === "j") {
        active = (active + 1) % choices.length;
        redraw();
        return;
      }
      if (key.name === "return" || key.name === "enter") {
        finish(choices[active].value);
        return;
      }
      if (/^[1-9]$/.test(text || "")) {
        const index = Number(text) - 1;
        if (index < choices.length) {
          active = index;
          redraw();
        }
      }
    };

    output.write("\x1b[?25l");
    readline.emitKeypressEvents(input);
    input.setRawMode(true);
    input.resume();
    input.on("keypress", onKeypress);
    redraw();
  });
}

module.exports = {
  choiceLines,
  renderChoices,
  selectType,
};
