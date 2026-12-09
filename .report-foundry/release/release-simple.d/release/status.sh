#!/usr/bin/env bash
# release/status.sh
# 发布完成状态：组合 Tag、changelog、提交推送和 GitHub Release。
# shellcheck disable=SC2034,SC2154

# release_head_is_resumable <version>
# 用途：判断当前 HEAD 是否仍可继续该版本的发布流程。
# 参数：version 版本号，不带 v 前缀。
# 返回：0 HEAD 就是该版本 Tag 的提交，或 Tag 之后只改动该版本的 changelog 文件；
#       1 Tag 不存在、HEAD 已混入业务文件改动或无法确认。
# 说明：任务顺序是先建 Tag、后提交 changelog，因此中断恢复时 HEAD 允许比
#       Tag 多出 changelog 提交（包括修复统计图后的追加提交）；只要净改动
#       超出该版本的 Markdown/SVG，就视为新业务提交，不再恢复旧版本。
release_head_is_resumable() {
  local version="$1" tag tag_commit head_commit notes_rel stats_rel changed path
  tag=$(tag_ref_for_version "$version") || return 1
  tag_commit=$(git rev-parse "${tag}^{commit}") || return 1
  head_commit=$(git rev-parse HEAD) || return 1
  [[ "$tag_commit" == "$head_commit" ]] && return 0

  git merge-base --is-ancestor "$tag_commit" "$head_commit" || return 1
  notes_rel=$(notes_path "$version")
  stats_rel=$(stats_path "$version")
  changed=$(git diff --name-only "$tag_commit" "$head_commit") || return 1
  [[ -n "$changed" ]] || return 1
  while IFS= read -r path; do
    [[ "$path" == "$notes_rel" || "$path" == "$stats_rel" ]] || return 1
  done <<<"$changed"
}

# release_complete <version>
# 用途：判断一个版本是否已经完整发布，并确认远端 Tag 指向本地 Tag 的提交。
# 参数：version 版本号，不带 v 前缀。
# 返回：0 全部完成；1 任一环节缺失、未推送或无法确认。
release_complete() {
  local version="$1" tag local_commit status=0
  tag=$(tag_ref_for_version "$version") || return 1
  remote_tag_status "$tag" || return 1
  local_commit=$(git rev-parse "${tag}^{commit}") || return 1
  remote_tag_commit "$tag" || return 1
  [[ "$remote_tag_commit_oid" == "$local_commit" ]] || return 1
  changelog_status "$version" || status=$?
  ((status == CHANGELOG_COMMITTED)) || return 1
  changelog_commit_is_pushed "$version" || return 1
  release_status "$tag" || return 1
}
