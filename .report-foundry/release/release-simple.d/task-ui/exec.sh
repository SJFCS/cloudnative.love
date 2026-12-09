#!/usr/bin/env bash
# task-ui/exec.sh
# 任务执行层：转圈执行外部命令，并统一回写成功或失败结果。
# shellcheck disable=SC2034,SC2154

TASK_SPINNER_PID=""

# task_spinner_stop
# 用途：停止 task_begin 启动的转圈进程；没有转圈时直接返回。
# 参数：无。
# 返回：始终 0。
task_spinner_stop() {
  [[ -n "$TASK_SPINNER_PID" ]] || return 0
  kill "$TASK_SPINNER_PID" 2>/dev/null || true
  wait "$TASK_SPINNER_PID" 2>/dev/null || true
  TASK_SPINNER_PID=""
}

# task_begin <id> <message> [mode]
# 用途：业务开始执行时调用；把任务置为 running 并启动行内转圈。
# 参数：
#   id       当前任务标识。
#   message  转圈行显示的文本。
#   mode     可选模式文本；省略时沿用 task_prompt 设置的“执行/自动执行”。
# 返回：0 开始成功；1 任务不存在。
# 注意：后续必须调用 task_finish_ok 或 task_finish_fail 结束转圈。
task_begin() {
  local id="$1" message="$2" mode="${3-}" previous_state
  previous_state=$(task_state "$id" 2>/dev/null || true)
  TASK_ID="$id"
  [[ -n "$mode" ]] && TASK_MODE="$mode"
  [[ -n "$TASK_MODE" ]] || TASK_MODE="$(msg task.mode_run)"
  task_spinner_stop
  task_running "$id" || return 1
  ((TASK_LINE_OPEN)) || task_start_line
  [[ "$previous_state" == 'running' ]] || task_refresh_header
  if [[ -t 2 ]]; then
    (
      local index=0
      while :; do
        printf '\r' >&2
        task_line_prefix
        printf ' %s%s %s%s\033[K' \
          "$C_INFO" "${SPINNER_FRAMES[$((index % ${#SPINNER_FRAMES[@]}))]}" \
          "$message" "$C_RESET" >&2
        sleep 0.1
        index=$((index + 1))
      done
    ) &
    TASK_SPINNER_PID=$!
  fi
}

# task_exec <message> <output-file> <quiet> <command...>
# 用途：执行当前任务的一条业务命令；TTY 下显示转圈，失败时标记失败。
# 参数：
#   message      转圈行显示的文本。
#   output-file  命令 stdout 的目标文件；/dev/null 表示丢弃。
#   quiet        1 表示失败时不透出 stderr，0 表示透出。
#   command...   要执行的命令及参数。
# 返回：被调用命令的退出码；失败时任务状态已更新为 failed。
# 说明：内部复用 task_begin 启动转圈，因此必须存在当前 TASK_ID；
#       命令成功后保持 running，由调用方继续下一步或调用 task_finish_ok。
task_exec() {
  local message="$1" output_file="$2" quiet="$3" status=0 err err_lines
  shift 3
  new_temp err task-error

  if ! task_begin "$TASK_ID" "$message"; then
    rm -f -- "$err"
    return 1
  fi
  "$@" >"$output_file" 2>"$err" || status=$?
  task_spinner_stop

  if ((status)); then
    task_finish_fail "$(msg task.failure "$message")"
    if [[ -s "$err" && -n "$TASK_ERROR_LOG" ]]; then
      if ! mkdir -p -- "$(dirname -- "$TASK_ERROR_LOG")" \
        || ! cp -- "$err" "$TASK_ERROR_LOG"; then
        TASK_ERROR_LOG=""
      fi
    fi
    if ((! quiet)); then
      err_lines=$(awk 'END { print NR }' "$err")
      ((err_lines == 0)) || task_note_lines "$err_lines"
      cat "$err" >&2
      if [[ -s "$err" && -n "$TASK_ERROR_LOG" ]]; then
        task_note_lines 1
        info "$(msg task.error_saved "$TASK_ERROR_LOG")"
      fi
    fi
  fi

  rm -f -- "$err"
  return "$status"
}

# task_finish_ok <message> [detail]
# 用途：把当前任务写成成功结果，并更新面板状态文本。
# 参数：
#   message  成功消息。
#   detail   可选第三列详情；省略时保留已有详情。
# 返回：0 完成；1 当前任务不存在。
task_finish_ok() {
  task_spinner_stop
  if (($# > 1)); then
    task_finish_line 'done' "$1" "$1" "$2"
  else
    task_finish_line 'done' "$1"
  fi
}

# task_finish_fail <message> [detail]
# 用途：把当前任务写成失败结果，并更新面板状态文本。
# 参数：
#   message  失败消息。
#   detail   可选第三列详情；省略时保留已有详情。
# 返回：0 完成；1 当前任务不存在。
task_finish_fail() {
  task_spinner_stop
  if (($# > 1)); then
    task_finish_line failed "$1" "$1" "$2"
  else
    task_finish_line failed "$1"
  fi
}

# task_invoke <command...>
# 用途：调用自行管理开始/成功/失败的业务函数，并统一处理执行失败。
# 参数：command... 要执行的业务函数及其参数。
# 返回：始终 0，失败已由框架展示并保留任务状态，主循环可继续重试。
# 说明：
#   - 成功：业务函数应已调用 task_finish_ok。
#   - 失败：若业务函数未写 failed，框架会补写“执行失败，可重试”。
#   - 失败任务不会阻塞主循环，下一轮仍可被 task_next_runnable 选中重试。
task_invoke() {
  local rc=0 state
  "$@" || rc=$?
  ((rc == 0)) && return 0

  state=$(task_state "$TASK_ID" 2>/dev/null || true)
  [[ "$state" == 'failed' ]] \
    || task_finish_fail "$(msg task.retry)"
  return 0
}
