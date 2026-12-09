#!/usr/bin/env bash
# 模块化行内发布工具入口：加载复用模块，并承载 CLI、版本选择与发布编排。
# shellcheck disable=SC2154
# shellcheck disable=SC1091
# shellcheck disable=SC2034

set -euo pipefail

if ((BASH_VERSINFO[0] < 4 || (BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] < 3))); then
  for bash_bin in /opt/homebrew/bin/bash /usr/local/bin/bash; do
    [[ -x "$bash_bin" ]] && exec "$bash_bin" "$0" "$@"
  done
fi

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
LIB_DIR="$SCRIPT_DIR/release-simple.d"

# 加载顺序即依赖顺序：基础能力 → 任务 UI → 发布数据源 → 发布任务与动作。
source "$LIB_DIR/support/terminal.sh"
source "$LIB_DIR/support/i18n.sh"
source "$LIB_DIR/support/process.sh"
source "$LIB_DIR/task-ui/state.sh"
source "$LIB_DIR/task-ui/style.sh"
source "$LIB_DIR/task-ui/dependencies.sh"
source "$LIB_DIR/task-ui/render.sh"
source "$LIB_DIR/task-ui/prompt.sh"
source "$LIB_DIR/task-ui/exec.sh"
source "$LIB_DIR/task-ui/runtime.sh"
source "$LIB_DIR/release/config.sh"
source "$LIB_DIR/release/git.sh"
source "$LIB_DIR/release/github.sh"
source "$LIB_DIR/release/changelog.sh"
source "$LIB_DIR/release/version.sh"
source "$LIB_DIR/release/status.sh"
source "$LIB_DIR/release/tasks.sh"
source "$LIB_DIR/release/actions.sh"

task_ui_install_traps

# 入口自身负责 CLI、版本选择和发布编排；.d 目录只提供可复用模块。
MAX_RELEASE_ATTEMPTS=20
version_arg=""
have_version_arg=0
assume_yes=0

# usage
# 用途：按当前语言打印发布工具的命令行帮助。
# 参数：无。
# 返回：0。
usage() {
  if [[ "$RELEASE_LANG" == 'en' ]]; then
    cat <<'EOF'
Usage:
  ./release.sh [--lang zh|en] [-y|--yes] [version]
  ./release.sh --help

  --lang zh|en  UI language; default: en
  -y, --yes     Use the suggested version and run all; stop at the first failure

RELEASE_LANG=zh|en sets the initial language.
Without a version argument, git-cliff suggests the next version.
Interactive input accepts vX.Y.Z or X.Y.Z; Enter uses the prefilled value.
With -y the version prompt is skipped.
When stdin is not a TTY, only a local annotated Tag is created.
EOF
  else
    cat <<'EOF'
用法:
  ./release.sh [--lang zh|en] [-y|--yes] [版本]
  ./release.sh --help

  --lang zh|en  界面语言；默认 en
  -y, --yes  自动使用推荐版本并连续执行；任一步失败立即退出

RELEASE_LANG=zh|en 可设置初始语言。
未传入版本时，根据 git-cliff 推断下一个版本。
交互输入支持 vX.Y.Z 或 X.Y.Z；直接回车使用默认值。
使用 -y 时不会显示版本输入框。
stdin 不是 TTY 时只创建本地 annotated Tag，不推送、不生成 changelog。
EOF
  fi
}

# parse_cli_args <arg...>
# 用途：解析 --help、--lang、--yes、-- 和可选的显式版本参数。
# 参数：arg... 原始命令行参数。
# 返回：0 参数有效；参数错误时通过 die 以 1 退出。
# 副作用：设置 RELEASE_LANG、apply_all、assume_yes、version_arg 和 have_version_arg。
parse_cli_args() {
  while (($#)); do
    case "$1" in
      -h | --help)
        usage
        exit 0
        ;;
      -y | --yes)
        assume_yes=1
        apply_all=1
        ;;
      --lang)
        shift
        release_lang_set "${1-}"
        ;;
      --lang=*)
        release_lang_set "${1#--lang=}"
        ;;
      --)
        shift
        while (($#)); do
          ((have_version_arg)) && die "$(msg cli.bad_usage "$1")"
          version_arg="$1"
          have_version_arg=1
          shift
        done
        break
        ;;
      -*)
        die "$(msg cli.unknown_option "$1")"
        ;;
      *)
        ((have_version_arg)) && die "$(msg cli.bad_usage "$1")"
        version_arg="$1"
        have_version_arg=1
        ;;
    esac
    shift
  done
}

# enter_repository
# 用途：确认当前目录是有效 Git 仓库，并收集分支、HEAD、时间和交互模式。
# 参数：无。
# 返回：0 初始化成功；缺少命令或仓库无效时退出非零。
# 副作用：切换仓库根目录，并设置 ROOT_DIR、branch、target_commit（初始 HEAD）、interactive 等。
enter_repository() {
  local git_path
  require_command git || exit 1
  ROOT_DIR=$(git rev-parse --show-toplevel 2>/dev/null) \
    || die "$(msg repo.not_git)"
  cd "$ROOT_DIR" || die "$(msg repo.cd_failed "$ROOT_DIR")"
  git rev-parse --verify --quiet HEAD >/dev/null \
    || die "$(msg repo.no_commits)"
  git_path=$(git rev-parse --git-path release-simple-error.log)
  if [[ "$git_path" == /* ]]; then
    TASK_ERROR_LOG="$git_path"
  else
    TASK_ERROR_LOG="$ROOT_DIR/$git_path"
  fi
  rm -f -- "$TASK_ERROR_LOG"

  interactive=0
  [[ -t 0 ]] && interactive=1
  START_TIME=$SECONDS
  branch=$(git symbolic-ref --quiet --short HEAD || true)
  target_commit=$(git rev-parse --short HEAD)
}

# load_local_version
# 用途：获取当前 HEAD 可达的最新本地 Tag、提交数和当前版本。
# 参数：无。
# 返回：0 查询完成。
# 副作用：设置 current_ref、current_version、current_tag、commits_since_current。
load_local_version() {
  local output
  current_ref=""
  new_temp output release-simple-local
  if run_with_spinner "$(msg version.spinner_local)" "$output" 1 latest_local_tag_ref; then
    current_ref=$(<"$output")
  fi

  current_version="${current_ref#v}"
  current_tag="${current_ref:-$(msg version.none)}"
  commits_since_current=0
  if [[ -n "$current_ref" ]]; then
    commits_since_current=$(git rev-list --count "$current_ref..HEAD")
  fi
}

# check_workspace
# 用途：检查工作区；仅允许交互式恢复当前版本的 changelog 和统计文件。
# 参数：无，读取 current_ref、current_version、interactive。
# 返回：0 工作区干净或允许恢复；1 有不允许的改动时通过 die 退出。
# 副作用：允许恢复时设置 dirty_resume=1。
check_workspace() {
  local dirty_output dirty_line path only_pending=1
  local pending_notes pending_stats
  dirty_resume=0
  dirty_output=$(git status --porcelain=v1 --untracked-files=all)
  [[ -n "$dirty_output" ]] || return 0

  pending_notes=$(notes_path "$current_version")
  pending_stats=$(stats_path "$current_version")
  while IFS= read -r dirty_line; do
    path="${dirty_line:3}"
    path="${path#\"}"
    path="${path%\"}"
    [[ "$path" == "$pending_notes" || "$path" == "$pending_stats" ]] \
      || only_pending=0
  done <<<"$dirty_output"

  if ((! interactive)) || [[ -z "$current_ref" ]] || ((! only_pending)); then
    die "$(msg repo.dirty)"
  fi
  dirty_resume=1
}

# prompt_release_version <default-version>
# 用途：显示可编辑的版本输入框；Enter 使用预填版本。
# 参数：default-version 预填的 vX.Y.Z。
# 返回：0 输入完成；读取失败时通过 die 退出。
# 副作用：设置全局 version，并移除可选的 v 前缀。
prompt_release_version() {
  local default_version="$1" input
  if ((BASH_VERSINFO[0] > 4 || (BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] >= 3))); then
    IFS= read -r -e -i "$default_version" \
      -p "${C_PROMPT}▶ $(msg version.prompt)${C_RESET}" input \
      || die "$(msg version.cancelled)"
  else
    printf '%s▶ %s%s' \
      "$C_PROMPT" "$(msg version.prompt_fallback "$default_version")" \
      "$C_RESET" >&2
    IFS= read -r input || die "$(msg version.cancelled)"
  fi
  version="${input:-$default_version}"
  version="${version#v}"
}

# warn_incomplete_release
# 用途：检查目标版本或当前本地版本是否尚未补全，并输出提示。
# 参数：无，读取 version、current_ref、current_version。
# 返回：0 完成检查，不阻止继续。
warn_incomplete_release() {
  local target_ref
  if target_ref=$(tag_ref_for_version "$version"); then
    release_complete "$version" && return
    if [[ "$version" == "$current_version" ]]; then
      warn "$(msg version.incomplete_local "$target_ref")"
    else
      warn "$(msg version.incomplete_target "$target_ref")"
    fi
    return
  fi

  [[ -n "$current_ref" ]] || return 0
  release_complete "$current_version" && return
  warn "$(msg version.incomplete_local "$current_tag")"
  printf '  %s\n' "$(msg version.continue_requested "$version")" >&2
}

# choose_version
# 用途：选择显式版本、恢复未完成版本，或通过 git-cliff 推荐新版本。
# 参数：无，读取 version_arg、current_ref、commits_since_current。
# 返回：0 已确定 version；无需发版或推断失败时直接退出。
# 副作用：设置 version；普通交互模式允许修改推荐值，-y 自动采用推荐值。
choose_version() {
  local suggested_version suggested_tag has_origin=0
  local local_tag_hash="" remote_tag_hash release_tag_hash
  version="$version_arg"
  if [[ -n "$version" ]]; then
    version="${version#v}"
    version_is_valid "$version" || die "$(msg version.format_invalid "$version")"
  fi

  if [[ -n "$current_ref" ]]; then
    local_tag_hash=$(git rev-parse --short "${current_ref}^{commit}" 2>/dev/null || true)
  fi
  if [[ -n "$current_ref" ]]; then
    info "$(msg version.local_line \
      "${local_tag_hash:-$(msg version.unknown)}" "$current_tag")"
  else
    info "$(msg version.local_none)"
  fi
  if ! git remote get-url origin >/dev/null 2>&1; then
    info "$(msg version.remote_no_origin)"
  else
    has_origin=1
    if latest_remote_tag_ref; then
      if remote_tag_commit "$remote_tag_ref"; then
        remote_tag_hash="${remote_tag_commit_oid:0:7}"
      else
        remote_tag_hash="$(msg version.unknown)"
      fi
      info "$(msg version.remote_line "$remote_tag_hash" "$remote_tag_ref")"
    elif ((remote_tags_loaded && remote_tags_state == STATUS_PRESENT)); then
      info "$(msg version.remote_none)"
    else
      warn "$(msg version.remote_error \
        "${remote_tags_error:-$(msg version.unavailable)}")"
    fi
  fi
  if ((! has_origin)); then
    info "$(msg version.release_no_origin)"
  elif latest_remote_release_tag; then
    release_tag_hash="$(msg version.unknown)"
    remote_tag_commit "$remote_release_tag" \
      && release_tag_hash="${remote_tag_commit_oid:0:7}"
    info "$(msg version.release_line "$release_tag_hash" \
      "$remote_release_tag" "${remote_release_name:-$(msg version.none)}")"
  elif ((remote_releases_loaded && remote_releases_state == STATUS_PRESENT)); then
    info "$(msg version.release_none)"
  else
    warn "$(msg version.release_error \
      "${remote_releases_error:-$(msg version.unavailable)}")"
  fi

  if [[ -n "$version" ]]; then
    warn_incomplete_release
    return
  fi

  if [[ -n "$current_ref" ]] \
    && release_head_is_resumable "$current_version"; then
    if ! release_complete "$current_version"; then
      version="$current_version"
      if ((interactive)); then
        warn "$(msg version.resume_local "$current_tag")"
        return
      fi
      info "$(msg version.resume_noninteractive "$current_tag")"
      return
    fi
    success "$(msg version.head_released "$current_tag")"
    exit 0
  fi

  if ((interactive)) && [[ -n "$current_ref" ]] \
    && ! release_complete "$current_version"; then
    warn "$(msg version.ahead_incomplete "$current_tag" "$commits_since_current")"
    info "$(msg version.no_backfill)"
  fi

  suggested_version=""
  if [[ -z "$current_ref" || "$commits_since_current" != "0" ]]; then
    suggested_version=$(next_version_from_cliff) || exit 1
  fi

  if [[ -n "$current_ref" && "$commits_since_current" == "0" ]]; then
    success "$(msg version.head_at_tag "$current_tag")"
    exit 0
  fi
  if [[ -n "$current_version" && "$suggested_version" == "$current_version" ]]; then
    success "$(msg version.no_new_commits "$current_tag")"
    exit 0
  fi

  suggested_tag="v$suggested_version"
  if ((interactive && ! assume_yes)); then
    prompt_release_version "$suggested_tag"
  else
    version="$suggested_version"
    info "$(msg version.suggested "$version")"
  fi
}

# create_tag_noninteractive
# 用途：非交互模式下仅创建 annotated Tag，不执行推送和补全流程。
# 参数：无，读取 target_tag、TARGET_TAG_EXISTS。
# 返回：0 已创建或已存在；Tag 创建失败时退出非零。
create_tag_noninteractive() {
  if ((TARGET_TAG_EXISTS)); then
    require_target_tag_at_head
    info "$(msg tag.exists_noninteractive "$target_tag")"
    return
  fi
  run_with_spinner "$(msg tag.create_spinner "$target_tag")" /dev/null 0 \
    git tag -a "$target_tag" "$target_commit" -m "Release $target_tag" \
    || die "$(msg tag.create_failed "$target_tag")"
  success "$(msg tag.created_local "$target_tag")"
  info "$(msg tag.target_commit "$target_commit")"
  info "$(msg tag.noninteractive_skip)"
  info "$(msg tag.push_hint "$target_tag")"
}

# require_target_tag_at_head
# 用途：目标 Tag 已存在时，确认当前 HEAD 仍可继续该版本发布。
# 参数：无，读取 target_tag、TARGET_TAG_EXISTS 和 target_commit。
# 返回：Tag 不存在、等于 HEAD，或只多出 changelog 提交时返回 0；否则 die。
# 说明：发布顺序先建 Tag、后提交 changelog，恢复时要允许该单个提交；
#       其它新提交仍视为选择了旧版本，不能静默写进当前发布流程。
require_target_tag_at_head() {
  local tag_commit head_commit
  ((TARGET_TAG_EXISTS)) || return 0
  release_head_is_resumable "$version" && return 0
  tag_commit=$(git rev-parse "${target_tag}^{commit}") \
    || die "$(msg tag.read_failed "$target_tag")"
  head_commit=$(git rev-parse HEAD) \
    || die "$(msg tag.head_read_failed)"
  [[ "$tag_commit" == "$head_commit" ]] \
    || die "$(msg tag.mismatch "$target_tag" "${tag_commit:0:7}" "${head_commit:0:7}")"
}

# run_release_tasks
# 用途：交互发布主循环；从数据源刷新任务，再按依赖动态选择下一个任务。
# 参数：无。
# 返回：全部完成或全部剩余项已跳过时退出 0；仍有未完成项时退出 1。
# 流程：刷新数据源 → 级联跳过 → 绘制 → 选可执行任务 → 确认 → task_invoke。
# 说明：动作函数名为 release_action_<任务 id>；普通交互模式保留 failed
#       并允许下一轮重试，-y 模式遇到 failed 立即停止，不再继续执行。
run_release_tasks() {
  local attempts=0 id
  require_target_tag_at_head
  release_tasks_init
  while :; do
    attempts=$((attempts + 1))
    ((attempts <= MAX_RELEASE_ATTEMPTS)) \
      || die "$(msg loop.attempts_exceeded)"

    release_tasks_refresh || exit 1
    task_cascade_all_skipped_deps
    release_tasks_show || exit 1

    if ! id=$(task_next_runnable); then
      break
    fi
    if task_prompt "$id"; then
      task_invoke "release_action_$id"
      if ((assume_yes)) && [[ "$(task_state "$id")" == 'failed' ]]; then
        error "$(msg loop.auto_failed "$(task_step "$id")")"
        info "$(msg loop.rerun)"
        return 1
      fi
    fi
  done

  if task_all_done; then
    success "$(msg loop.complete "$target_tag" "$((SECONDS - START_TIME))")"
    info "$(msg loop.ready)"
  elif task_all_done_or_skipped; then
    warn "$(msg loop.skipped "${SKIPPED_TASKS[*]}")"
    info "$(msg loop.resume_next)"
    return 0
  else
    error "$(msg loop.incomplete "$target_tag")"
    info "$(msg loop.resume_next)"
    return 1
  fi
}

# release_simple_main <arg...>
# 用途：发布入口总流程：解析参数、初始化仓库、选择版本并进入发布任务。
# 参数：arg... 原始命令行参数。
# 返回：成功时 0；参数、仓库、版本或发布动作失败时非零。
release_simple_main() {
  parse_cli_args "$@"
  task_reset
  enter_repository
  load_local_version
  check_workspace
  choose_version

  version_is_valid "$version" || die "$(msg version.format_invalid "$version")"
  if ((dirty_resume)) && [[ "$version" != "$current_version" ]]; then
    die "$(msg version.recover_only "$current_tag")"
  fi

  sync_target_tag
  git check-ref-format "refs/tags/$target_tag" >/dev/null \
    || die "$(msg version.tag_invalid "$target_tag")"

  if ((! interactive)); then
    create_tag_noninteractive
    return
  fi
  run_release_tasks
}

release_simple_main "$@"
