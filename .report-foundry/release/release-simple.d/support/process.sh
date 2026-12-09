#!/usr/bin/env bash
# support/process.sh
# 进程与临时文件基础层：转圈动画、临时文件、清理和命令检查。
# shellcheck disable=SC2034,SC2154

SPINNER_FRAMES=(⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏)
TMP_FILES=()

# new_temp <变量名> <文件名前缀>
# 用途：创建临时文件，把真实路径写入指定变量，并登记到退出清理列表。
# 参数：
#   变量名       接收临时文件路径的调用方变量名，不使用 $ 前缀。
#   文件名前缀   mktemp 使用的文件名前缀。
# 返回：0 创建成功；mktemp 失败时返回其非零状态。
new_temp() {
  local name="$1" prefix="$2" file
  file=$(mktemp "${TMPDIR:-/tmp}/${prefix}.XXXXXX")
  TMP_FILES+=("$file")
  printf -v "$name" '%s' "$file"
}

# cleanup
# 用途：删除 TMP_FILES 中登记的全部临时文件，供 EXIT trap 调用。
# 参数：无。
# 返回：始终 0；没有临时文件时直接返回。
cleanup() {
  ((${#TMP_FILES[@]})) || return 0
  rm -f -- "${TMP_FILES[@]}"
}

# require_command <command...>
# 用途：检查一个或多个命令是否存在于 PATH，并在缺失时统一报错。
# 参数：command... 要检查的命令名。
# 返回：0 全部存在；1 至少缺少一个命令。
require_command() {
  local missing=() cmd
  for cmd in "$@"; do
    command -v "$cmd" >/dev/null 2>&1 || missing+=("$cmd")
  done
  ((${#missing[@]})) || return 0
  error "$(msg err.missing_command "${missing[*]}")"
  return 1
}

# run_with_spinner <消息> <输出文件> <quiet> <命令...>
# 用途：执行命令；TTY 下显示单行转圈动画，非 TTY 下静默执行。
# 参数：
#   消息       转圈行显示的文本。
#   输出文件   命令 stdout 的写入路径。
#   quiet      1 表示失败时不透出 stderr，0 表示透出。
#   命令...    要执行的命令及其参数。
# 返回：被调用命令的退出码；命令成功时为 0。
run_with_spinner() {
  local message="$1" output_file="$2" quiet="$3" pid index=0 status=0 err
  shift 3
  new_temp err release-simple-error

  if [[ ! -t 2 ]]; then
    "$@" >"$output_file" 2>"$err" || status=$?
  else
    "$@" >"$output_file" 2>"$err" &
    pid=$!
    while kill -0 "$pid" 2>/dev/null; do
      printf '\r%s%s%s %s%s\033[K' \
        "$C_INFO" "${SPINNER_FRAMES[$((index % ${#SPINNER_FRAMES[@]}))]}" \
        "$C_RESET" "$message" "$C_RESET" >&2
      sleep 0.1
      index=$((index + 1))
    done
    wait "$pid" || status=$?
    printf '\r\033[K' >&2
  fi

  if ((status)) && ((! quiet)); then
    cat "$err" >&2
  fi
  rm -f -- "$err"
  return "$status"
}
