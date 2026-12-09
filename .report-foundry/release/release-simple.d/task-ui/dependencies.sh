#!/usr/bin/env bash
# task-ui/dependencies.sh
# 任务依赖层：等待关系、依赖完成判断和跳过级联。
# shellcheck disable=SC2034,SC2154
#
# 状态语义：
#   done      依赖已满足，永不被调度。
#   pending   可执行；依赖满足后可被调度。
#   failed    可重试；依赖满足后可被调度。
#   blocked   仍缺依赖，等待下一轮刷新。
#   warning   需要人工处理，不满足依赖，也不会被自动调度。
#   unknown   状态无法确认，不满足依赖，也不会被自动调度。

# task_first_unmet_dep <id>
# 用途：查找任务声明顺序中的第一个未完成依赖。
# 参数：id 任务标识。
# 返回：
#   0 有未完成依赖，并在 stdout 输出其 id。
#   1 所有依赖均已完成。
#   2 当前任务或依赖定义错误。
task_first_unmet_dep() {
  local id="$1" i deps dep dep_i
  i=$(task_index "$id") || return 2
  deps="${TASK_DEPS[$i]}"
  for dep in $deps; do
    dep_i=$(task_index "$dep") \
      || {
        error "$(msg task.dep_missing "$id" "$dep")"; return 2
      }
    [[ "${TASK_STATES[$dep_i]}" == 'done' ]] \
      || {
        printf '%s\n' "$dep"; return 0
      }
  done
  return 1
}

# task_first_skipped_dep <id>
# 用途：查找任务声明顺序中的第一个已跳过依赖。
# 参数：id 任务标识。
# 返回：
#   0 找到跳过依赖，并在 stdout 输出其 id。
#   1 没有已跳过依赖。
#   2 当前任务或依赖定义错误。
task_first_skipped_dep() {
  local id="$1" i deps dep dep_i
  i=$(task_index "$id") || return 2
  deps="${TASK_DEPS[$i]}"
  for dep in $deps; do
    dep_i=$(task_index "$dep") \
      || {
        error "$(msg task.dep_missing "$id" "$dep")"; return 2
      }
    task_is_skipped "${TASK_IDS[$dep_i]}" || continue
    printf '%s\n' "$dep"
    return 0
  done
  return 1
}

# task_wait <id> [detail]
# 用途：存在未完成依赖时，把任务更新为“等待 N”。
# 参数：id 任务标识；detail 可选详情文本。
# 返回：0 已设置为等待；1 没有未完成依赖；2 依赖定义错误。
task_wait() {
  local dep rc=0
  dep=$(task_first_unmet_dep "$1") || rc=$?
  ((rc == 0)) || return "$rc"
  task_blocked "$1" "$dep" "${2-}"
}

# task_pending_or_wait <id> <text> [detail]
# 用途：有依赖未完成时显示等待，否则显示普通待处理；刚失败的任务保留 failed。
# 参数：id 任务标识；text 待处理文本；detail 可选详情。
# 返回：0 更新成功；2 依赖定义错误。
# 说明：failed 表示最近一次执行结果，数据源刷新不能把它静默改回 pending，
#       否则失败原因和重试提示会在下一轮消失。外部状态真正完成时仍会写入 done。
task_pending_or_wait() {
  local id="$1" text="$2" detail="${3-}" rc=0
  [[ "$(task_state "$id")" == 'failed' ]] && return 0
  task_wait "$id" "$detail" || rc=$?
  ((rc == 0)) && return 0
  ((rc > 1)) && return "$rc"
  task_pending "$id" "$text" "$detail"
}

# task_refresh_dependencies [pending-text]
# 用途：根据当前依赖完成情况，刷新 pending/blocked 任务的等待文案。
# 参数：pending-text 依赖已满足时显示的文本，默认“待处理”。
# 返回：始终 0。
# 说明：只更新 pending/blocked；done、failed、skipped 等结果不会被覆盖。
#       刷新只改变“等待 N/待处理”文案，不清除任务已有的第三列详情。
task_refresh_dependencies() {
  local text="${1-}" i id state detail
  [[ -n "$text" ]] || text="$(msg task.pending)"
  for i in "${!TASK_IDS[@]}"; do
    state="${TASK_STATES[$i]}"
    case "$state" in
      pending | blocked) ;;
      *) continue ;;
    esac
    id="${TASK_IDS[$i]}"
    detail="${TASK_DETAILS[$i]}"
    task_pending_or_wait "$id" "$text" "$detail" || true
  done
}

# task_deps_done <id>
# 用途：判断任务是否满足全部依赖。
# 参数：id 任务标识。
# 返回：0 所有依赖完成；1 仍有依赖未完成或依赖定义错误。
task_deps_done() {
  local dep rc=0
  dep=$(task_first_unmet_dep "$1") || rc=$?
  ((rc == 1))
}

# task_dependency_skip <id> <source-id>
# 用途：因指定上游任务被跳过，而跳过当前任务并打印关系说明。
# 参数：id 当前任务；source-id 导致跳过的任务。
# 返回：0 已跳过或无需处理；1 任务不存在或渲染更新失败。
task_dependency_skip() {
  local id="$1" source_id="$2" source_i target_step source_step
  task_is_done "$id" && return 0
  task_is_skipped "$id" && return 0
  source_i=$(task_index "$source_id") || return 1
  target_step=$(task_step "$id") || return 1
  source_step=$(task_step "$source_id") || return 1
  task_skip "$id" "$(msg task.skip_dep "$((source_i + 1))")"
  printf '%s↷ %s%s  %s\n' \
    "$C_WARN" "$target_step" "$C_RESET" \
    "$(msg task.upstream_skipped "$source_step")" >&2
  task_note_lines 1
  task_refresh_header
}

# task_cascade_skipped_dep <id>
# 用途：只要任一直接依赖被跳过，就把当前任务也标记为跳过。
# 参数：id 要检查的任务。
# 返回：0 已执行级联跳过；1 无需级联或任务不存在。
task_cascade_skipped_dep() {
  local dep
  task_is_done "$1" && return 1
  dep=$(task_first_skipped_dep "$1") || return 1
  task_dependency_skip "$1" "$dep"
  return 0
}

# task_cascade_all_skipped_deps
# 用途：反复检查全部任务，直到没有新的任务因跳过依赖而被级联跳过。
# 参数：无。
# 返回：始终 0。
task_cascade_all_skipped_deps() {
  local i pass=0 cascaded
  while ((pass < ${#TASK_IDS[@]})); do
    pass=$((pass + 1))
    cascaded=0
    for i in "${!TASK_IDS[@]}"; do
      if task_cascade_skipped_dep "${TASK_IDS[$i]}"; then
        cascaded=1
      fi
    done
    ((cascaded)) || break
  done
}

# task_next_runnable
# 用途：按定义顺序选择第一个依赖已满足、且需要执行的任务。
# 参数：无。
# 返回：0 并在 stdout 输出任务 id；1 没有可执行任务。
# 说明：只有 pending 和 failed 会被选中；failed 可在依赖满足后重试。
#       done、skipped、running、blocked、warning、unknown 都不会被自动执行。
task_next_runnable() {
  local i id state
  for i in "${!TASK_IDS[@]}"; do
    state="${TASK_STATES[$i]}"
    case "$state" in
      pending | failed) ;;
      *) continue ;;
    esac
    id="${TASK_IDS[$i]}"
    task_deps_done "$id" || continue
    printf '%s\n' "$id"
    return 0
  done
  return 1
}

# task_all_done
# 用途：判断所有任务是否都已完成。
# 参数：无。
# 返回：0 全部为 done；1 至少有一个任务未完成。
# 说明：skipped、warning、unknown 都不算完成。
task_all_done() {
  local state
  for state in "${TASK_STATES[@]}"; do
    [[ "$state" == 'done' ]] || return 1
  done
  return 0
}

# task_all_done_or_skipped
# 用途：判断任务流是否以“完成或用户跳过”结束，供可恢复流程输出摘要。
# 参数：无。
# 返回：0 所有任务都是 done 或 skipped；1 仍有其它未完成状态。
task_all_done_or_skipped() {
  local state
  for state in "${TASK_STATES[@]}"; do
    case "$state" in
      done | skipped) ;;
      *) return 1 ;;
    esac
  done
  return 0
}
