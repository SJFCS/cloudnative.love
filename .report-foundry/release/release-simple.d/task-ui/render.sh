#!/usr/bin/env bash
# task-ui/render.sh
# 任务绘制层：顶部面板、行内状态行和最终结果行。
# shellcheck disable=SC2034,SC2154

TASK_PREFIX_WIDTH=30

# task_display_width <text>
# 用途：计算文本占用的终端显示列数。
# 参数：text 要计算的文本。
# 返回：0 并在 stdout 输出宽度。
# 规则：ASCII 占 1 列，其它字符按 2 列计算，适用于中英文混排。
task_display_width() {
  local text="$1" ascii
  ascii="${text//[![:ascii:]]/}"
  printf '%s\n' "$((${#text} + ${#text} - ${#ascii}))"
}

# task_pad_width <width> <text>
# 用途：按终端显示宽度补空格，并至少保留一列间距。
# 参数：width 目标内容宽度；text 已知文本。
# 返回：通常为 0；终端写入失败时返回 printf 的非零状态。
task_pad_width() {
  local width="$1" text="$2" pad
  pad=$((width - $(task_display_width "$text") + 1))
  ((pad > 0)) || pad=1
  printf '%*s' "$pad" '' >&2
}

# task_note_lines <count>
# 用途：登记面板下方新增的日志行数，用于下次在正确位置重绘顶部面板。
# 参数：count 新增行数，通常为 1。
# 返回：始终 0。
task_note_lines() {
  if ((TASK_RENDERED)); then
    TASK_LOG_LINES=$((TASK_LOG_LINES + $1))
  fi
}

# task_line_prefix
# 用途：输出当前任务行前缀，包括“▶ 步骤 动作”和可选执行模式。
# 参数：无，读取 TASK_PREFIX、TASK_MODE。
# 返回：通常为 0；终端写入失败时返回 printf 的非零状态。
task_line_prefix() {
  printf '%s%s%s' "$C_PROMPT" "$TASK_PREFIX" "$C_RESET" >&2
  [[ -z "$TASK_MODE" ]] && return 0
  task_pad_width "$TASK_PREFIX_WIDTH" "$TASK_PREFIX"
  printf '%s[%s]%s' "$C_DIM" "$TASK_MODE" "$C_RESET" >&2
}

# task_refresh_header
# 用途：在 TTY 中向上回到面板位置并原地重绘，不重复打印整块面板。
# 参数：无。
# 返回：0 完成或非 TTY 跳过；绘制失败时返回非零状态。
task_refresh_header() {
  ((TASK_RENDERED)) && [[ -t 2 ]] || return 0
  printf '\0337\033[%dA' "$((TASK_HEADER_LINES + TASK_LOG_LINES))" >&2
  task_render_header
  printf '\0338' >&2
}

# task_render
# 用途：首次绘制面板；后续调用在 TTY 中原地刷新。
# 参数：无。
# 返回：0 绘制成功；1 状态样式或终端绘制失败。
task_render() {
  if ((TASK_RENDERED)) && [[ -t 2 ]]; then
    task_refresh_header
    return
  fi
  printf '\n' >&2
  task_render_header
  TASK_RENDERED=1
  TASK_LOG_LINES=0
}

# task_render_header
# 用途：输出任务面板标题、副标题、全部任务行和底部操作说明。
# 参数：无。
# 返回：0 绘制成功；1 遇到未知状态而无法取得样式。
task_render_header() {
  local i
  printf '\r\033[K%s%s%s\n' \
    "$C_BOLD" "$TASK_PANEL_TITLE" "$C_RESET" >&2
  printf '\r\033[K%s  %s%s\n' \
    "$C_DIM" "$TASK_PANEL_SUBTITLE" "$C_RESET" >&2
  printf '\r\033[K\n' >&2
  for i in "${!TASK_IDS[@]}"; do
    task_style "${TASK_STATES[$i]}" || return 1
    printf '\r\033[K  %s%s%s %s%-18s%s %s%s%s' \
      "$TASK_STYLE_COLOR" "$TASK_STYLE_MARK" "$C_RESET" \
      "$C_DIM" "$((i + 1)) ${TASK_LABELS[$i]}" "$C_RESET" \
      "$TASK_STYLE_COLOR" "[${TASK_TEXTS[$i]}]" "$C_RESET" >&2
    [[ -z "${TASK_DETAILS[$i]}" ]] \
      || printf ' %s' "${TASK_DETAILS[$i]}" >&2
    printf '\n' >&2
  done
  printf '\r\033[K\n' >&2
  printf '\r\033[K%s  %s%s\n' \
    "$C_DIM" "$TASK_PANEL_FOOTER" "$C_RESET" >&2
  printf '\r\033[K\n' >&2
}

# task_start_line
# 用途：开始一条可被转圈动画覆盖的任务结果行。
# 参数：无。
# 返回：始终 0。
task_start_line() {
  if [[ -t 2 ]]; then
    task_line_prefix
    printf ' ' >&2
    TASK_LINE_OPEN=1
  else
    TASK_LINE_OPEN=0
  fi
}

# task_rewrite_line
# 用途：交互确认后回到上一行，改写成执行中的任务行。
# 参数：无。
# 返回：始终 0。
task_rewrite_line() {
  if [[ -t 2 ]]; then
    printf '\033[1A\r\033[K' >&2
    task_line_prefix
    printf ' ' >&2
    TASK_LINE_OPEN=1
  else
    TASK_LINE_OPEN=0
  fi
}

# task_finish_line <state> <message> [task-text] [detail]
# 用途：把当前任务行改写成最终结果，并把状态写回任务存储。
# 参数：
#   state      最终状态，用于选择图标和颜色。
#   message    行尾显示的最终消息。
#   task-text  面板状态文本；省略时使用 message。
#   detail     面板第三列详情；省略时保留原详情，传空字符串可清空。
# 返回：0 完成；1 当前任务不存在或状态无效。
task_finish_line() {
  local state="$1" message="$2" task_text="${3-$2}"
  local i detail
  i=$(task_index "$TASK_ID") || return 1
  if (($# >= 4)); then
    detail="$4"
  else
    detail="${TASK_DETAILS[$i]}"
  fi
  task_style "$state" || return 1
  if ((TASK_LINE_OPEN)); then
    printf '\r' >&2
    task_line_prefix
    printf ' ' >&2
  elif [[ -t 2 ]]; then
    task_rewrite_line
  else
    task_line_prefix
    printf ' ' >&2
  fi
  printf '%s%s %s%s\033[K\n' \
    "$TASK_STYLE_COLOR" "$TASK_STYLE_MARK" "$message" "$C_RESET" >&2
  task_note_lines 1
  TASK_LINE_OPEN=0
  _task_set "$TASK_ID" "$state" "$task_text" "$detail"
}
