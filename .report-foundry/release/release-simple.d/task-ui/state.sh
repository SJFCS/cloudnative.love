#!/usr/bin/env bash
# task-ui/state.sh
# 任务状态存储层：任务定义、查询以及唯一的低层状态写入入口。
# 业务层只调用语义更新函数，不直接修改任务数组。
# shellcheck disable=SC2034,SC2154

TASK_IDS=()
TASK_LABELS=()
TASK_ACTIONS=()
TASK_DEPS=()
TASK_STATES=()
TASK_TEXTS=()
TASK_DETAILS=()
SKIPPED_TASKS=()

TASK_PANEL_TITLE="$(msg task.default_title)"
TASK_PANEL_SUBTITLE=""
TASK_PANEL_FOOTER="$(msg task.footer)"
TASK_CANCEL_HINT="$(msg task.interrupted)"
TASK_ID=""
TASK_PREFIX=""
TASK_MODE=""
TASK_LINE_OPEN=0
TASK_AT_PROMPT=0
TASK_RENDERED=0
TASK_LOG_LINES=0
TASK_HEADER_LINES=6
TASK_ERROR_LOG=""
apply_all=0

# task_reset
# 用途：清空当前任务集合和交互游标，便于同一进程运行多个独立任务流。
# 参数：无。
# 返回：始终 0。
# 注意：不重置 apply_all，避免 --yes 或输入 a 后在下一段任务流失效。
task_reset() {
  TASK_IDS=()
  TASK_LABELS=()
  TASK_ACTIONS=()
  TASK_DEPS=()
  TASK_STATES=()
  TASK_TEXTS=()
  TASK_DETAILS=()
  SKIPPED_TASKS=()
  TASK_PANEL_TITLE="$(msg task.default_title)"
  TASK_PANEL_SUBTITLE=""
  TASK_PANEL_FOOTER="$(msg task.footer)"
  TASK_CANCEL_HINT="$(msg task.interrupted)"
  TASK_ID=""
  TASK_PREFIX=""
  TASK_MODE=""
  TASK_LINE_OPEN=0
  TASK_AT_PROMPT=0
  TASK_RENDERED=0
  TASK_LOG_LINES=0
  TASK_HEADER_LINES=6
}

# task_index <id>
# 用途：查找任务在内部数组中的下标，供其它框架函数使用。
# 参数：id 任务唯一标识。
# 返回：0 找到并在 stdout 输出下标；1 任务不存在。
task_index() {
  local id="$1" i
  for i in "${!TASK_IDS[@]}"; do
    if [[ "${TASK_IDS[$i]}" == "$id" ]]; then
      printf '%s\n' "$i"
      return 0
    fi
  done
  return 1
}

# task_define <id> <label> <action-text> [dep...]
# 用途：定义一个初始状态为 pending 的任务。
# 参数：
#   id           唯一任务标识，不能重复。
#   label        面板中显示的短名称。
#   action-text  确认提示中显示的动作描述。
#   dep...       可选前置任务 id；每个依赖可写成独立参数。
#                不传 dep 表示无依赖。
#                为兼容旧调用，也接受 "build lint" 这种合成参数。
# 示例：
#   task_define prepare "Prepare" "准备环境"
#   task_define build "Build" "构建项目" prepare
#   task_define test "Test" "运行测试" build lint
#   task_define deploy "Deploy" "发布" test package
# 返回：0 定义成功；1 参数缺失或 id 重复。
task_define() {
  local id="${1-}" label="${2-}" action="${3-}" deps=""
  [[ -n "$id" && -n "$label" ]] \
    || {
      error "$(msg task.define_requires)"; return 1
    }
  if (($# > 3)); then
    shift 3
    deps="$*"
  fi
  if task_index "$id" >/dev/null; then
    error "$(msg task.duplicate "$id")"
    return 1
  fi
  TASK_IDS+=("$id")
  TASK_LABELS+=("$label")
  TASK_ACTIONS+=("$action")
  TASK_DEPS+=("$deps")
  TASK_STATES+=(pending)
  TASK_TEXTS+=("$(msg task.pending)")
  TASK_DETAILS+=('')
  TASK_HEADER_LINES=$((6 + ${#TASK_IDS[@]}))
}

# task_panel <title> [subtitle] [footer]
# 用途：设置顶部任务面板的三段文本。
# 参数：
#   title     面板标题；空值回退为“任务”。
#   subtitle  面板副标题；默认空。
#   footer    面板底部操作说明；省略时保留当前值。
# 返回：始终 0。
task_panel() {
  TASK_PANEL_TITLE="${1-}"
  [[ -n "$TASK_PANEL_TITLE" ]] || TASK_PANEL_TITLE="$(msg task.default_title)"
  TASK_PANEL_SUBTITLE="${2-}"
  (($# >= 3)) && TASK_PANEL_FOOTER="$3"
  return 0
}

# task_step <id>
# 用途：生成“当前序号/总数 标签”的步骤文本。
# 参数：id 任务标识。
# 返回：0 找到并输出步骤文本；1 任务不存在。
task_step() {
  local i
  i=$(task_index "$1") || return 1
  printf '%s/%s %s\n' "$((i + 1))" "${#TASK_IDS[@]}" "${TASK_LABELS[$i]}"
}

# task_step_number <id>
# 用途：只输出任务的一基序号，供“等待 N”文案使用。
# 参数：id 任务标识。
# 返回：0 找到并输出数字；1 任务不存在。
task_step_number() {
  local i
  i=$(task_index "$1") || return 1
  printf '%s\n' "$((i + 1))"
}

# task_state <id>
# 用途：输出任务当前状态字符串。
# 参数：id 任务标识。
# 返回：0 找到并输出状态；1 任务不存在。
# 状态值：pending、blocked、running、done、unknown、warning、failed、skipped。
task_state() {
  local i
  i=$(task_index "$1") || return 1
  printf '%s\n' "${TASK_STATES[$i]}"
}

# task_is_done <id>
# 用途：判断任务是否已完成。
# 参数：id 任务标识。
# 返回：0 状态为 done；1 其它状态或任务不存在。
task_is_done() {
  [[ "$(task_state "$1")" == 'done' ]]
}

# task_is_skipped <id>
# 用途：判断任务是否已跳过。
# 参数：id 任务标识。
# 返回：0 状态为 skipped；1 其它状态或任务不存在。
task_is_skipped() {
  [[ "$(task_state "$1")" == 'skipped' ]]
}

# _task_set <id> <state> <text> [detail]
# 用途：框架内部唯一的低层状态写入点；业务层不要直接调用。
# 参数：
#   id      任务标识。
#   state   目标状态字符串。
#   text    状态栏短文本。
#   detail  可选详情文本，默认空。
# 返回：0 写入成功；1 任务不存在。
# 注意：已 skipped 的任务会忽略后续更新，保持最终结果。
_task_set() {
  local id="$1" state="$2" text="$3" detail="${4-}" i
  i=$(task_index "$id") || return 1
  [[ "${TASK_STATES[$i]}" == 'skipped' ]] && return 0
  TASK_STATES[i]="$state"
  TASK_TEXTS[i]="$text"
  TASK_DETAILS[i]="$detail"
  return 0
}

# task_pending <id> <text> [detail]
# 用途：把任务标记为待处理。
# 参数：id 任务标识；text 状态栏文本；detail 可选详情。
# 返回：0 更新成功；1 任务不存在。
task_pending() {
  _task_set "$1" pending "$2" "${3-}"
}

# task_done <id> <text> [detail]
# 用途：把任务标记为已完成。
# 参数：id 任务标识；text 状态栏文本；detail 可选详情。
# 返回：0 更新成功；1 任务不存在。
task_done() {
  _task_set "$1" 'done' "$2" "${3-}"
}

# task_unknown <id> <text> [detail]
# 用途：把任务标记为无法确认，区别于“确定不存在”的 pending。
# 参数：id 任务标识；text 状态栏文本；detail 可选详情。
# 返回：0 更新成功；1 任务不存在。
task_unknown() {
  _task_set "$1" unknown "$2" "${3-}"
}

# task_warning <id> <text> [detail]
# 用途：把任务标记为需要人工处理的警告。
# 参数：id 任务标识；text 状态栏文本；detail 可选详情。
# 返回：0 更新成功；1 任务不存在。
# 说明：warning 不满足依赖，也不会被 task_next_runnable 自动执行；
#       修好环境后重新运行流程即可重新检查。
task_warning() {
  _task_set "$1" warning "$2" "${3-}"
}

# task_blocked <id> <dep-id> [detail]
# 用途：把任务标记为等待指定前置任务，并自动生成“等待 N”。
# 参数：
#   id       当前任务标识。
#   dep-id   正在等待的任务标识。
#   detail   可选详情文本。
# 返回：0 更新成功；1 当前或前置任务不存在。
task_blocked() {
  local number
  number=$(task_step_number "$2") || return 1
  _task_set "$1" blocked "$(msg task.blocked "$number")" "${3-}"
}

# task_running <id>
# 用途：把任务标记为执行中，并保留已有详情。
# 参数：id 任务标识。
# 返回：0 更新成功；1 任务不存在。
task_running() {
  local i detail
  i=$(task_index "$1") || return 1
  detail="${TASK_DETAILS[$i]}"
  _task_set "$1" running "$(msg task.running)" "$detail"
}

# task_failed <id> <text> [detail]
# 用途：把任务标记为失败，后续可再次确认并重试。
# 参数：id 任务标识；text 状态栏文本；detail 可选详情。
# 返回：0 更新成功；1 任务不存在。
task_failed() {
  _task_set "$1" failed "$2" "${3-}"
}

# task_skip <id> [text] [detail]
# 用途：把任务标记为跳过，并登记到本次跳过摘要。
# 参数：
#   id      任务标识。
#   text    状态栏文本，默认“已跳过”。
#   detail  可选详情。
# 返回：0 新跳过或已经跳过；1 任务不存在。
task_skip() {
  local id="$1" text="${2-}" detail="${3-}" i state
  [[ -n "$text" ]] || text="$(msg task.skipped)"
  i=$(task_index "$id") || return 1
  state="${TASK_STATES[$i]}"
  [[ "$state" == 'skipped' ]] && return 0
  _task_set "$id" skipped "$text" "$detail" || return 1
  SKIPPED_TASKS+=("$((i + 1)) ${TASK_LABELS[$i]}")
}
