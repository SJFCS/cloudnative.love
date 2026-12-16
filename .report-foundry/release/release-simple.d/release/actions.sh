#!/usr/bin/env bash
# release/actions.sh
# 发布动作层：函数名统一为 release_action_<任务 id>。
# 每个函数只执行副作用，并用 task_exec/task_finish_* 声明生命周期；
# 任务定义、依赖判断和面板绘制都在其它层。
# shellcheck disable=SC2034,SC2154

# release_action_require_command <command>
# 用途：检查发布动作依赖的命令；缺失时把当前任务标记为失败。
# 参数：command 要检查的命令名。
# 返回：0 命令存在；1 命令缺失。
release_action_require_command() {
  local command_name="$1"
  command -v "$command_name" >/dev/null 2>&1 && return 0
  task_finish_fail "$(msg release.command_missing "$command_name")"
  return 1
}

# release_action_tag
# 用途：在当前 HEAD 创建 annotated Tag。
# 参数：无，读取 target_tag。
# 返回：0 创建成功；1 git tag 失败，任务状态已更新为 failed。
release_action_tag() {
  task_exec "$(msg release.tag_create_spinner)" /dev/null 0 \
    git tag -a "$target_tag" "$target_commit" -m "Release $target_tag" || return 1
  TARGET_TAG_EXISTS=1
  task_finish_ok "$(msg release.tag_created "$target_tag")"
}

# release_action_tag_push
# 用途：把目标 Tag 推送到 origin，并同步远端 Tag 缓存。
# 参数：无，读取 target_tag。
# 返回：0 推送成功；1 git push 失败。
release_action_tag_push() {
  task_exec "$(msg release.tag_push_spinner)" /dev/null 0 \
    git push origin "$target_tag" || return 1
  remote_tag_cache_tag="$target_tag"
  remote_tag_cache_state=$STATUS_PRESENT
  remote_tag_commit_oid=$(git rev-parse "${target_tag}^{commit}")
  task_finish_ok "$(msg release.tag_pushed "$target_tag")"
}

# release_action_changelog_create
# 用途：用 git-cliff 生成当前版本 changelog，并用 node 生成统计 SVG。
# 参数：无，读取 version、branch、ROOT_DIR、GITHUB_TOKEN。
# 返回：0 生成成功；1 命令缺失、未登录、配置缺失或生成失败。
# 副作用：写入 CHANGELOG 文档和统计 SVG，不提交。
release_action_changelog_create() {
  local notes_rel notes_file stats_rel stats_file config notes_tmp
  release_action_require_command git-cliff || return 1
  release_action_require_command node || return 1
  [[ -n "$branch" ]] \
    || {
      task_finish_fail "$(msg release.detached_create)"; return 1
    }
  if ! load_github_token; then
    task_finish_fail "$(msg release.token_unavailable_long)"
    return 1
  fi

  config="$ROOT_DIR/.cliff.toml"
  [[ -f "$config" ]] \
    || {
      task_finish_fail "$(msg release.cliff_config_missing)"; return 1
    }
  notes_rel=$(notes_path "$version")
  notes_file="$ROOT_DIR/$notes_rel"
  stats_rel=$(stats_path "$version")
  stats_file="$ROOT_DIR/$stats_rel"
  new_temp notes_tmp release-simple-changelog

  task_exec "$(msg release.changelog_spinner)" "$notes_tmp" 0 \
    env GITHUB_TOKEN="$GITHUB_TOKEN" git cliff \
    --config "$config" --latest --prepend "$notes_tmp" || return 1
  if ! grep -q '^### ' "$notes_tmp"; then
    task_finish_fail "$(msg release.no_changes)"
    return 1
  fi

  mkdir -p "$(dirname -- "$stats_file")"
  task_exec "$(msg release.stats_spinner)" /dev/null 0 \
    node "$ROOT_DIR/.report-foundry/changelog/changelog-stats.mjs" \
    --config "$config" --latest --output "$stats_file" || return 1

  mkdir -p "$(dirname -- "$notes_file")"
  chmod 644 "$notes_tmp"
  mv -- "$notes_tmp" "$notes_file"
  task_finish_ok "$(msg release.changelog_created)"
}

# release_action_changelog_commit
# 用途：暂存并提交当前版本 changelog 文档和统计 SVG。
# 参数：无，读取 version、target_tag、branch、ROOT_DIR。
# 返回：0 提交成功；1 detached HEAD、文件缺失、无改动或 git commit 失败。
release_action_changelog_commit() {
  local notes_rel stats_rel commit_message
  local -a changed
  [[ -n "$branch" ]] \
    || {
      task_finish_fail "$(msg release.detached_commit)"; return 1
    }
  commit_message=$(changelog_commit_message "$target_tag")

  notes_rel=$(notes_path "$version")
  [[ -f "$ROOT_DIR/$notes_rel" ]] \
    || {
      task_finish_fail "$(msg release.file_missing "$notes_rel")"; return 1
    }
  stats_rel=$(stats_path "$version")
  changed=("$notes_rel")
  if [[ -e "$ROOT_DIR/$stats_rel" ]] \
    || git cat-file -e "HEAD:$stats_rel" 2>/dev/null; then
    changed+=("$stats_rel")
  fi

  task_exec "$(msg release.stage_spinner)" /dev/null 0 \
    git add -- "${changed[@]}" || return 1
  if git diff --cached --quiet -- "${changed[@]}"; then
    task_finish_fail "$(msg release.nothing_staged)"
    return 1
  fi
  task_exec "$(msg release.commit_spinner)" /dev/null 0 \
    git commit -m "$commit_message" || return 1
  task_finish_ok "$(msg release.changelog_committed)"
}

# release_action_changelog_push
# 用途：把包含 changelog 提交的当前分支推送到 origin。
# 参数：无，读取 version 和 branch。
# 返回：0 推送成功；1 detached HEAD、找不到提交或 git push 失败。
# 说明：推送 origin；后续按提交是否进入 origin/<branch> 判断是否已推送。
release_action_changelog_push() {
  local commit
  [[ -n "$branch" ]] \
    || {
      task_finish_fail "$(msg release.detached_push)"; return 1
    }
  commit=$(changelog_commit_ref "$version") \
    || {
      task_finish_fail "$(msg release.changelog_commit_missing)"; return 1
    }
  task_exec "$(msg release.branch_push_spinner "$branch")" /dev/null 0 \
    git push origin "$branch" || return 1
  task_finish_ok "$(msg release.changelog_pushed "${commit:0:7}" "$branch")"
}

# release_action_release
# 用途：使用版本 changelog 或自动 notes 创建 GitHub Release。
# 参数：无，读取 target_tag、version、ROOT_DIR 和 GitHub token。
# 返回：0 创建成功；1 gh 缺失、未登录或 release create 失败。
# 副作用：更新 release_cache_tag、release_cache_state、release_cache_name 和 Draft 标记。
release_action_release() {
  local notes_rel notes_file release_title
  local -a release_args
  release_action_require_command gh || return 1
  if ! load_github_token; then
    task_finish_fail "$(msg release.token_unavailable_long)"
    return 1
  fi

  notes_rel=$(notes_path "$version")
  notes_file="$ROOT_DIR/$notes_rel"
  release_title="$target_tag"
  release_args=(release create "$target_tag" --verify-tag --title "$release_title")
  if [[ -f "$notes_file" ]]; then
    release_args+=(--notes-file "$notes_file")
  else
    release_args+=(--generate-notes)
  fi

  task_exec "$(msg release.release_spinner)" /dev/null 0 \
    gh "${release_args[@]}" || return 1
  release_cache_tag="$target_tag"
  release_cache_state=$STATUS_PRESENT
  release_cache_name="$release_title"
  release_cache_draft=0
  task_finish_ok "$(msg release.release_created "$target_tag" "$release_title")"
}

# release_action_build
# 用途：清理 out/ 并执行 pnpm run build 生成静态站点产物。
# 参数：无，读取 ROOT_DIR 和 BUILD_OUT_DIR。
# 返回：0 构建成功；1 pnpm 缺失、清理失败或构建失败。
release_action_build() {
  release_action_require_command pnpm || return 1
  task_exec "$(msg release.build_clean_spinner)" /dev/null 0 \
    rm -rf -- "$ROOT_DIR/$BUILD_OUT_DIR" || return 1
  task_exec "$(msg release.build_spinner)" /dev/null 0 \
    pnpm run build || return 1
  task_finish_ok "$(msg release.build_complete)" "$BUILD_OUT_DIR/"
}

# release_cloudflare_pages_deploy <branch>
# 用途：确认 Wrangler 已登录后，将 out/ 部署到 Cloudflare Pages 的指定分支。
# 参数：branch 部署分支名；读取 ROOT_DIR、BUILD_OUT_DIR 和 PAGES_PROJECT_NAME。
# 返回：0 部署成功；1 pnpm 缺失、未登录、产物缺失或部署失败。
# 副作用：未登录时把任务标记为失败并提示先执行 wrangler login。
release_cloudflare_pages_deploy() {
  local branch="$1"
  release_action_require_command pnpm || return 1
  if ! task_exec "$(msg release.wrangler_auth_spinner)" /dev/null 1 \
    pnpm exec wrangler whoami; then
    task_finish_fail "$(msg release.wrangler_login_required)"
    return 1
  fi
  [[ -d "$ROOT_DIR/$BUILD_OUT_DIR" ]] \
    || {
      task_finish_fail "$(msg release.build_output_missing "$BUILD_OUT_DIR/")"
      return 1
    }
  task_exec "$(msg release.deploy_spinner "$branch")" /dev/null 0 \
    pnpm exec wrangler pages deploy "$BUILD_OUT_DIR" \
    --project-name "$PAGES_PROJECT_NAME" \
    --branch "$branch" || return 1
  task_finish_ok "$(msg release.deploy_complete "$branch")" \
    "$PAGES_PROJECT_NAME · $branch"
}

# release_action_deploy_dev
# 用途：将 out/ 部署到 Cloudflare Pages 的 dev 分支。
# 参数：无，读取 PAGES_DEV_BRANCH。
# 返回：同 release_cloudflare_pages_deploy。
release_action_deploy_dev() {
  release_cloudflare_pages_deploy "$PAGES_DEV_BRANCH"
}

# release_action_deploy_main
# 用途：将 out/ 部署到 Cloudflare Pages 的 main 分支。
# 参数：无，读取 PAGES_MAIN_BRANCH。
# 返回：同 release_cloudflare_pages_deploy。
release_action_deploy_main() {
  release_cloudflare_pages_deploy "$PAGES_MAIN_BRANCH"
}
