#!/usr/bin/env bash
# task-ui/runtime.sh
# 任务运行时：安装退出清理和中断处理。
# shellcheck disable=SC2034,SC2154

# task_ui_on_exit
# 用途：进程退出时停止后台转圈并清理临时文件。
# 参数：无。
# 返回：始终 0。
task_ui_on_exit() {
  task_spinner_stop
  cleanup
}

# task_ui_on_interrupt
# 用途：处理 INT/TERM；确认提示中显示当前任务取消，否则输出统一中断提示。
# 参数：无。
# 返回：不返回；进程退出码为 130。
task_ui_on_interrupt() {
  task_spinner_stop
  if ((TASK_AT_PROMPT)); then
    task_cancel_prompt
  fi
  printf '\n' >&2
  warn "$TASK_CANCEL_HINT"
  exit 130
}

# task_ui_install_traps
# 用途：安装临时文件清理 trap 和任务中断 trap；主脚本初始化后调用一次。
# 参数：无。
# 返回：始终 0。
task_ui_install_traps() {
  trap task_ui_on_exit EXIT
  trap task_ui_on_interrupt INT TERM
}
