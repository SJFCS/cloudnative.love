#!/usr/bin/env bash
# task-ui/style.sh
# 任务样式表：把状态映射为图标和颜色，渲染与执行层共用。
# shellcheck disable=SC2034,SC2154

TASK_STYLE_MARK=""
TASK_STYLE_COLOR=""

# task_style <state>
# 用途：根据状态设置全局 TASK_STYLE_MARK 和 TASK_STYLE_COLOR。
# 参数：state 任务状态字符串。
# 返回：0 状态有效；1 未知状态并输出错误。
# 样式：○ 待处理/等待，→ 执行中，✓ 完成，? 未知，! 警告，✗ 失败，↷ 跳过。
task_style() {
  case "$1" in
    pending)
      TASK_STYLE_MARK='○'
      TASK_STYLE_COLOR="$C_WARN"
      ;;
    blocked)
      TASK_STYLE_MARK='○'
      TASK_STYLE_COLOR="$C_DIM"
      ;;
    done)
      TASK_STYLE_MARK='✓'
      TASK_STYLE_COLOR="$C_SUCCESS"
      ;;
    unknown)
      TASK_STYLE_MARK='?'
      TASK_STYLE_COLOR="$C_WARN"
      ;;
    warning)
      TASK_STYLE_MARK='!'
      TASK_STYLE_COLOR="$C_WARN"
      ;;
    running)
      TASK_STYLE_MARK='→'
      TASK_STYLE_COLOR="$C_RUNNING"
      ;;
    failed)
      TASK_STYLE_MARK='✗'
      TASK_STYLE_COLOR="$C_ERROR"
      ;;
    skipped)
      TASK_STYLE_MARK='↷'
      TASK_STYLE_COLOR="$C_WARN"
      ;;
    *)
      error "$(msg task.unknown_state "$1")"
      return 1
      ;;
  esac
}
