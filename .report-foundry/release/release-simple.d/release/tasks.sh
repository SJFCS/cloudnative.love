#!/usr/bin/env bash
# release/tasks.sh
# 发布任务视图：定义 9 个任务，并把 Git/GitHub/changelog 数据映射为任务状态。
# 该层只维护“数据源 → 任务状态”；动作副作用在 actions.sh，调度与输入在入口。
# shellcheck disable=SC2034,SC2154

# repository_label
# 用途：把 origin URL 归一化为 owner/repo 或本地目录名，供面板副标题使用。
# 参数：无，读取 ROOT_DIR 和 git origin。
# 返回：始终 0，并在 stdout 输出仓库标签。
repository_label() {
  local url
  url=$(git remote get-url origin 2>/dev/null || true)
  if [[ -z "$url" ]]; then
    basename "$ROOT_DIR"
    return
  fi
  url="${url%.git}"
  url="${url%/}"
  case "$url" in
    *://*)
      url="${url#*://}"
      url="${url#*/}"
      ;;
    *:*) url="${url#*:}" ;;
    *) url=$(basename "$url") ;;
  esac
  printf '%s\n' "${url:-local}"
}

# release_tasks_init
# 用途：定义 Tag、Tag Push、Changelog Create/Commit/Push、Release、Build、Deploy Dev、Deploy Main 九个任务。
# 参数：无，读取 target_tag 和 target_commit 生成动作描述。
# 返回：0 定义成功；1 任一 task_define 失败。
# 依赖关系：
#   tag_push → tag
#   changelog_create → tag_push
#   changelog_commit → changelog_create
#   changelog_push → changelog_commit
#   release → changelog_push（其前序已保证 Tag 已推送、changelog 已提交）
#   build → release
#   deploy_dev → build
#   deploy_main → deploy_dev
release_tasks_init() {
  task_define tag "Tag" \
    "$(msg release.tasks.action_tag "$target_commit" "$target_tag")" || return 1
  task_define tag_push "Tag Push" \
    "$(msg release.tasks.action_tag_push "$target_tag")" tag || return 1
  task_define changelog_create "Changelog Create" \
    "$(msg release.tasks.action_changelog_create)" tag_push || return 1
  task_define changelog_commit "Changelog Commit" \
    "$(msg release.tasks.action_changelog_commit)" changelog_create || return 1
  task_define changelog_push "Changelog Push" \
    "$(msg release.tasks.action_changelog_push)" changelog_commit || return 1
  task_define release "Release" \
    "$(msg release.tasks.action_release "$target_tag")" changelog_push || return 1
  task_define build "Build" \
    "$(msg release.tasks.action_build)" release || return 1
  task_define deploy_dev "Deploy Dev" \
    "$(msg release.tasks.action_deploy "$PAGES_PROJECT_NAME" "$PAGES_DEV_BRANCH")" build || return 1
  task_define deploy_main "Deploy Main" \
    "$(msg release.tasks.action_deploy "$PAGES_PROJECT_NAME" "$PAGES_MAIN_BRANCH")" deploy_dev || return 1
  TASK_CANCEL_HINT="$(msg release.tasks.cancel_hint)"
}

# release_tasks_panel
# 用途：设置发布任务面板标题、仓库、分支和实时 HEAD 信息。
# 参数：无，读取 target_tag 和 branch。
# 返回：始终 0。
release_tasks_panel() {
  local current_head
  current_head=$(git rev-parse --short HEAD 2>/dev/null || printf '%s' "$target_commit")
  task_panel "$(msg release.tasks.panel_title "$target_tag")" \
    "$(repository_label) · ${branch:-detached HEAD} · HEAD $current_head"
}

# release_refresh_tag
# 用途：根据已确定的目标版本和本地 Tag 存在性刷新 Tag 任务。
# 参数：无，读取 version、target_tag 和 target_commit。
# 返回：0 更新成功；1 Tag 查询或任务写入失败。
# 说明：每轮都从本地 refs 重新确认目标 Tag，避免动作失败后外部已补建时仍显示旧状态。
release_refresh_tag() {
  local tag_commit
  if git show-ref --verify --quiet "refs/tags/$target_tag"; then
    TARGET_TAG_EXISTS=1
    tag_commit=$(git rev-parse --short "${target_tag}^{commit}")
    task_done tag "$(msg release.tasks.created)" "$tag_commit @ $target_tag"
  else
    TARGET_TAG_EXISTS=0
    task_pending_or_wait tag "$(msg release.tasks.to_create)" \
      "$target_commit @ $target_tag"
  fi
}

# release_refresh_tag_push
# 用途：查询远端 Tag，并映射为已推送、待推送、未知或等待上游。
# 参数：无，读取 target_tag 和 TARGET_TAG_EXISTS。
# 返回：0 更新完成；1 任务更新失败。
release_refresh_tag_push() {
  local remote_state=$STATUS_UNKNOWN local_commit
  if remote_tag_status "$target_tag"; then
    remote_state=$STATUS_PRESENT
  else
    remote_state=$?
  fi

  if ((! TARGET_TAG_EXISTS || remote_state == STATUS_MISSING)); then
    task_pending_or_wait tag_push "$(msg release.tasks.to_push)" "origin $target_tag"
  elif ((remote_state == STATUS_PRESENT)); then
    local_commit=$(git rev-parse "${target_tag}^{commit}")
    if ! remote_tag_commit "$target_tag"; then
      task_unknown tag_push "$(msg release.tasks.remote_commit_unknown)" \
        "origin $target_tag"
    elif [[ "$remote_tag_commit_oid" == "$local_commit" ]]; then
      task_done tag_push "$(msg release.tasks.pushed)" "origin $target_tag"
    else
      task_failed tag_push "$(msg release.tasks.remote_mismatch)" \
        "origin ${remote_tag_commit_oid:0:7} ≠ local ${local_commit:0:7}"
    fi
  else
    task_unknown tag_push \
      "${remote_tags_error:-$(msg release.tasks.unknown)}" "origin $target_tag"
  fi
}

# release_refresh_changelog
# 用途：检查版本 changelog 文档和提交状态，更新 Create/Commit 两个任务；
#       Create 任务详情始终显示实际相对路径，例如 ./CHANGELOG/CHANGELOG-1.2.3.md。
# 参数：无，读取 version。
# 返回：0 更新完成；1 单个任务更新失败。
release_refresh_changelog() {
  local commit_message notes_display
  local changelog_state=$CHANGELOG_MISSING commit subject
  commit_message=$(changelog_commit_message "$target_tag")
  notes_display="./$(notes_path "$version")"
  changelog_status "$version" || changelog_state=$?

  if ((changelog_state == CHANGELOG_MISSING)); then
    task_pending_or_wait changelog_create "$(msg release.tasks.to_generate)" \
      "$notes_display"
    task_pending_or_wait changelog_commit "$(msg release.tasks.to_commit)" \
      "$commit_message"
  elif ((changelog_state == CHANGELOG_DIRTY)); then
    task_done changelog_create "$(msg release.tasks.created)" "$notes_display"
    task_pending_or_wait changelog_commit "$(msg release.tasks.to_commit)" \
      "$commit_message"
  else
    task_done changelog_create "$(msg release.tasks.created)" "$notes_display"
    if commit=$(changelog_commit_ref "$version"); then
      subject=$(git log -1 --format=%s "$commit" 2>/dev/null) || subject=""
      task_done changelog_commit "$(msg release.tasks.committed)" \
        "${commit:0:7} @ ${subject:-$commit_message}"
    else
      task_unknown changelog_commit "$(msg release.tasks.commit_missing)"
    fi
  fi
}

# release_refresh_changelog_push
# 用途：根据 changelog 提交和 origin/<branch> 的祖先关系更新推送任务。
# 参数：无，读取 version 和 branch。
# 返回：0 更新完成；1 任务更新失败。
release_refresh_changelog_push() {
  local detail="${branch:-detached HEAD} → origin" commit changelog_state=$CHANGELOG_MISSING
  changelog_status "$version" || changelog_state=$?

  if ((changelog_state != CHANGELOG_COMMITTED)); then
    task_pending_or_wait changelog_push "$(msg release.tasks.to_push)" "$detail"
  elif ! commit=$(changelog_commit_ref "$version"); then
    task_unknown changelog_push "$(msg release.tasks.commit_missing)" "$detail"
  elif [[ -z "$branch" ]]; then
    task_warning changelog_push 'detached HEAD' "detached HEAD → origin"
  else
    detail="${commit:0:7} @ origin/$branch"
    if commit_is_pushed "$commit"; then
      task_done changelog_push "$(msg release.tasks.pushed)" "$detail"
    else
      task_pending_or_wait changelog_push "$(msg release.tasks.to_push)" "$detail"
    fi
  fi
}

# release_refresh_release
# 用途：依赖完成后查询 GitHub Release，并映射为已发布、待创建或未知。
# 参数：无，读取 target_tag 和任务依赖。
# 返回：0 更新完成；1 任务更新失败。
release_refresh_release() {
  local detail="GitHub Release $target_tag" release_state=$STATUS_UNKNOWN
  if release_status "$target_tag"; then
    release_state=$STATUS_PRESENT
  else
    release_state=$?
  fi
  if ((release_state == STATUS_PRESENT)); then
    detail="Tag $target_tag · Release Name ${release_cache_name:-$(msg release.tasks.none)}"
    task_done release "$(msg release.tasks.published)" "$detail"
  elif ((release_state == STATUS_MISSING)); then
    task_pending_or_wait release "$(msg release.tasks.to_create)" "$detail"
  elif ((release_cache_draft)); then
    detail="Tag $target_tag · Release Name ${release_cache_name:-$(msg release.tasks.none)}"
    task_warning release "$(msg release.tasks.draft)" "$detail"
  else
    task_unknown release \
      "${remote_releases_error:-$(msg release.tasks.unknown)}" "$detail"
  fi
}

# release_refresh_build
# 用途：保留本次构建结果；未完成时根据依赖显示待处理或等待状态。
# 参数：无。
# 返回：0 更新完成；2 依赖定义错误。
release_refresh_build() {
  task_is_done build && return 0
  task_pending_or_wait build "$(msg release.tasks.to_build)" "$BUILD_OUT_DIR/"
}

# release_refresh_deploy_dev
# 用途：保留本次部署结果；未完成时根据依赖显示待处理或等待状态。
# 参数：无。
# 返回：0 更新完成；2 依赖定义错误。
release_refresh_deploy_dev() {
  task_is_done deploy_dev && return 0
  task_pending_or_wait deploy_dev "$(msg release.tasks.to_deploy)" \
    "$PAGES_PROJECT_NAME · $PAGES_DEV_BRANCH"
}

# release_refresh_deploy_main
# 用途：保留本次部署结果；未完成时根据依赖显示待处理或等待状态。
# 参数：无。
# 返回：0 更新完成；2 依赖定义错误。
release_refresh_deploy_main() {
  task_is_done deploy_main && return 0
  task_pending_or_wait deploy_main "$(msg release.tasks.to_deploy)" \
    "$PAGES_PROJECT_NAME · $PAGES_MAIN_BRANCH"
}

# release_tasks_refresh
# 用途：按依赖顺序从数据源重建全部发布任务状态。
# 参数：无。
# 返回：0 刷新完成；1 任一刷新步骤失败。
release_tasks_refresh() {
  release_refresh_tag || return 1
  release_refresh_tag_push || return 1
  release_refresh_changelog || return 1
  release_refresh_changelog_push || return 1
  release_refresh_release || return 1
  release_refresh_build || return 1
  release_refresh_deploy_dev || return 1
  release_refresh_deploy_main || return 1
}

# release_tasks_show
# 用途：设置发布面板文本并绘制顶部面板。
# 参数：无。
# 返回：0 绘制成功；1 绘制失败。
release_tasks_show() {
  release_tasks_panel
  task_render
}
