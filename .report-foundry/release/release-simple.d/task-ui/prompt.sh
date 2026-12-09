#!/usr/bin/env bash
# task-ui/prompt.sh
# 任务交互层：执行模式、确认输入、跳过和 Ctrl-C 取消。
# shellcheck disable=SC2034,SC2154

# task_mark_running <mode>
# 用途：记录执行模式并把当前任务显示为执行中。
# 参数：mode 显示在行前缀中的模式，例如“执行”或“自动执行”。
# 返回：0 更新成功；1 当前任务不存在。
task_mark_running() {
  TASK_MODE="$1"
  task_running "$TASK_ID"
}

# task_cancel_prompt
# 用途：在当前确认行显示取消结果，输出取消提示并以 130 退出。
# 参数：无，使用 TASK_CANCEL_HINT 和 TASK_ID。
# 返回：不返回；进程退出码为 130。
task_cancel_prompt() {
  TASK_AT_PROMPT=0
  TASK_MODE="$(msg task.mode_cancel)"
  # Ctrl-C 打断 read 时没有换行，光标仍在输入提示行；
  # 标记该行为打开状态，让 task_finish_line 原地覆盖提示与 ^C 回显。
  if [[ -t 2 ]]; then
    TASK_LINE_OPEN=1
  else
    printf '\n' >&2
  fi
  task_finish_line failed "$(msg task.cancelled)"
  warn "$TASK_CANCEL_HINT"
  exit 130
}

# task_prompt <id>
# 用途：询问是否执行任务；支持 Enter/y 确认、s 跳过、a 全部执行。
# 参数：id 要询问的任务标识。
# 返回：
#   0 调用方应执行该任务。
#   1 用户跳过该任务。
# 副作用：Enter/y 把任务设为 running；s 把任务设为 skipped；a 打开 apply_all。
task_prompt() {
  local id="$1" i answer state failure_hint=""
  i=$(task_index "$id") || return 1
  TASK_ID="$id"
  TASK_PREFIX="▶ $(task_step "$id")  ${TASK_ACTIONS[$i]}"
  state="${TASK_STATES[$i]}"
  if [[ "$state" == 'failed' ]]; then
    failure_hint=" ✗ ${TASK_TEXTS[$i]}"
    if [[ -n "${TASK_DETAILS[$i]}" && "${TASK_DETAILS[$i]}" != "${TASK_TEXTS[$i]}" ]]; then
      failure_hint+=" · ${TASK_DETAILS[$i]}"
    fi
  fi

  if ((apply_all)); then
    task_mark_running "$(msg task.mode_auto)"
    task_start_line
    task_refresh_header
    return 0
  fi

  while :; do
    TASK_AT_PROMPT=1
    printf '%s%s%s' "$C_PROMPT" "$TASK_PREFIX" "$C_RESET" >&2
    task_pad_width "$TASK_PREFIX_WIDTH" "$TASK_PREFIX"
    printf '%s[Y/s/a]%s' "$C_DIM" "$C_RESET" >&2
    [[ -z "$failure_hint" ]] \
      || printf '%s%s%s' "$C_ERROR" "$failure_hint" "$C_RESET" >&2
    printf ' ' >&2
    [[ -t 0 ]] || printf '\n' >&2
    if ! IFS= read -r answer; then
      task_cancel_prompt
    fi
    TASK_AT_PROMPT=0
    case "$answer" in
      "" | y | Y)
        task_mark_running "$(msg task.mode_run)"
        task_rewrite_line
        task_refresh_header
        return 0
        ;;
      a | A)
        apply_all=1
        task_mark_running "$(msg task.mode_auto)"
        task_rewrite_line
        task_refresh_header
        return 0
        ;;
      s | S)
        TASK_MODE="$(msg task.mode_skip)"
        task_skip "$id"
        task_finish_line skipped "$(msg task.skipped)"
        return 1
        ;;
      *)
        task_note_lines 1
        warn "$(msg task.invalid_answer)"
        task_note_lines 1
        ;;
    esac
  done
}
