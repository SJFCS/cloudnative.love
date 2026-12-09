// biome-ignore-all lint/suspicious/noControlCharactersInRegex: assertions inspect intentional ANSI output.
"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { createSpinner } = require("../../core/spinner.cjs");

function createCaptureStream(isTTY) {
  const chunks = [];
  return {
    stream: {
      isTTY,
      write(chunk) {
        chunks.push(chunk);
        return true;
      },
    },
    read() {
      return chunks.join("");
    },
  };
}

test("non-TTY spinner prints plain start and completion lines", () => {
  const sink = createCaptureStream(false);
  const spinner = createSpinner("正在处理...", {
    stream: sink.stream,
    env: { TERM: "xterm-256color" },
  });

  spinner.stop("处理完成");

  assert.equal(sink.read(), "正在处理...\n✔ 处理完成\n");
});

test("TTY spinner renders a frame and clears the waiting line", () => {
  const sink = createCaptureStream(true);
  const spinner = createSpinner("正在处理...", {
    stream: sink.stream,
    env: { TERM: "xterm-256color" },
    interval: 1000,
  });

  spinner.stop("处理完成");

  assert.match(sink.read(), /⠋ 正在处理\.\.\./);
  assert.match(sink.read(), /\r\x1b\[K\x1b\[32m✔\x1b\[0m 处理完成\n$/);
});

test("CZG_NO_SPINNER disables animation", () => {
  const sink = createCaptureStream(true);
  const spinner = createSpinner("正在处理...", {
    stream: sink.stream,
    env: { CZG_NO_SPINNER: "1", TERM: "xterm-256color" },
  });

  spinner.stop();

  assert.equal(sink.read(), "正在处理...\n");
});

test("stop is idempotent", () => {
  const sink = createCaptureStream(false);
  const spinner = createSpinner("正在处理...", {
    stream: sink.stream,
    env: { TERM: "xterm-256color" },
  });

  spinner.stop("完成");
  spinner.stop("重复");

  assert.equal(sink.read(), "正在处理...\n✔ 完成\n");
});

test("NO_COLOR keeps the completion marker plain", () => {
  const sink = createCaptureStream(true);
  const spinner = createSpinner("正在处理...", {
    stream: sink.stream,
    env: { NO_COLOR: "1", TERM: "xterm-256color" },
  });

  spinner.stop("处理完成");

  assert.doesNotMatch(sink.read(), /\x1b\[32m/);
  assert.match(sink.read(), /\r\x1b\[K✔ 处理完成\n$/);
});

test("TTY failure renders a red cross", () => {
  const sink = createCaptureStream(true);
  const spinner = createSpinner("正在处理...", {
    stream: sink.stream,
    env: { TERM: "xterm-256color" },
    interval: 1000,
  });

  spinner.fail("处理失败");

  assert.match(sink.read(), /\r\x1b\[K\x1b\[31m✖\x1b\[0m 处理失败\n$/);
});
