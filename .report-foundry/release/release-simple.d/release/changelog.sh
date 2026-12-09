#!/usr/bin/env bash
# release/changelog.sh
# Changelog 数据源：文档创建、提交和推送状态。
# shellcheck disable=SC2034,SC2154

CHANGELOG_MISSING=0
CHANGELOG_DIRTY=1
CHANGELOG_COMMITTED=2
CHANGELOG_COMMIT_PREFIX='chore(version): 🎉 bump to '

# changelog_commit_message <tag>
# 用途：生成 changelog 提交标题，作为创建提交和任务展示的唯一来源。
# 参数：tag 目标 Tag 名。
# 返回：0 并在 stdout 输出提交标题；tag 为空时返回 1。
changelog_commit_message() {
  local tag="${1-}"
  [[ -n "$tag" ]] || return 1
  printf '%s%s\n' "$CHANGELOG_COMMIT_PREFIX" "$tag"
}

# changelog_status <version>
# 用途：判断版本 changelog 是缺失、有未提交改动还是已提交。
# 参数：version 版本号，不带 v 前缀。
# 返回：0 缺失；1 有未提交改动；2 已提交。
# 规则：Markdown 是必需产物；统计 SVG 存在或已跟踪时也必须与 HEAD 一致。
#       文件缺失、未跟踪、被删除或有未提交改动都返回 DIRTY。
changelog_status() {
  local version="$1" notes_rel stats_rel rel path
  notes_rel=$(notes_path "$version")
  stats_rel=$(stats_path "$version")

  [[ -e "$ROOT_DIR/$notes_rel" ]] || return $CHANGELOG_MISSING

  for rel in "$notes_rel" "$stats_rel"; do
    path="$ROOT_DIR/$rel"
    if git cat-file -e "HEAD:$rel" 2>/dev/null; then
      [[ -e "$path" ]] || return $CHANGELOG_DIRTY
      git diff --quiet HEAD -- "$rel" || return $CHANGELOG_DIRTY
    elif [[ -e "$path" ]]; then
      return $CHANGELOG_DIRTY
    fi
  done
  return $CHANGELOG_COMMITTED
}

# changelog_commit_ref <version>
# 用途：查找版本 changelog 产物（Markdown 或统计 SVG）最近一次提交的完整哈希。
# 参数：version 版本号，不带 v 前缀。
# 返回：0 找到并输出哈希；1 未找到。
changelog_commit_ref() {
  local version="$1" notes_rel stats_rel commit
  notes_rel=$(notes_path "$version")
  stats_rel=$(stats_path "$version")
  commit=$(git log -1 --format=%H -- "$notes_rel" "$stats_rel" 2>/dev/null) || return 1
  [[ -n "$commit" ]] || return 1
  printf '%s\n' "$commit"
}

# changelog_commit_is_pushed <version>
# 用途：检查版本 changelog 的提交是否已进入 origin 的当前分支。
# 参数：version 版本号，不带 v 前缀。
# 返回：0 已推送；1 未提交、无远端分支或未推送。
changelog_commit_is_pushed() {
  local commit
  commit=$(changelog_commit_ref "$1") || return 1
  commit_is_pushed "$commit"
}
