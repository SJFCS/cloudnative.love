#!/usr/bin/env bash
# support/terminal.sh
# 终端输出基础层：颜色、普通消息、成功、警告和错误。
# 该文件不包含任务状态、Git 或发布业务。
# shellcheck disable=SC2034

C_RESET="" C_INFO="" C_SUCCESS="" C_RUNNING="" C_WARN="" C_ERROR="" C_PROMPT="" C_DIM="" C_BOLD=""
if [[ -t 2 && -z "${NO_COLOR+x}" ]]; then
  C_RESET=$'\033[0m'
  C_INFO=$'\033[36m'
  C_SUCCESS=$'\033[32m'
  C_RUNNING=$'\033[1;34m'
  C_WARN=$'\033[33m'
  C_ERROR=$'\033[31m'
  C_PROMPT=$'\033[1;36m'
  C_DIM=$'\033[2m'
  C_BOLD=$'\033[1m'
fi

# info <message...>
# 用途：向 stderr 输出普通信息，避免污染命令标准输出。
# 参数：message... 任意文本，所有参数按空格拼接。
# 返回：通常为 0；终端写入失败时返回 printf 的非零状态。
info() {
  printf '%s%s%s\n' "$C_INFO" "$*" "$C_RESET" >&2
}

# success <message...>
# 用途：输出带绿色对勾的成功消息。
# 参数：message... 成功消息文本。
# 返回：通常为 0；终端写入失败时返回 printf 的非零状态。
success() {
  printf '%s✓ %s%s\n' "$C_SUCCESS" "$*" "$C_RESET" >&2
}

# warn <message...>
# 用途：输出带警告符号的黄色提示，不终止流程。
# 参数：message... 警告文本。
# 返回：通常为 0；终端写入失败时返回 printf 的非零状态。
warn() {
  printf '%s! %s%s\n' "$C_WARN" "$*" "$C_RESET" >&2
}

# error <message...>
# 用途：输出带错误符号的红色消息，不终止流程。
# 参数：message... 错误文本。
# 返回：通常为 0；终端写入失败时返回 printf 的非零状态。
error() {
  printf '%s✗ %s%s\n' "$C_ERROR" "$*" "$C_RESET" >&2
}

# die <message...>
# 用途：输出错误并立即以退出码 1 结束当前脚本。
# 参数：message... 致命错误文本。
# 返回：不返回；进程退出码为 1。
die() {
  error "$(msg err.prefix) $*"
  exit 1
}
