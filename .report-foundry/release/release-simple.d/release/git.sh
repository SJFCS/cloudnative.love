#!/usr/bin/env bash
# release/git.sh
# Git 数据源：本地 Tag、远端 Tag 缓存和提交推送状态。
# shellcheck disable=SC2034,SC2154

# latest_local_tag_ref
# 用途：查找当前 HEAD 可达的最新合法本地 SemVer Tag。
# 参数：无。
# 返回：0 找到并输出 Tag 名；1 没有合法 Tag。
latest_local_tag_ref() {
  local tag version
  while IFS= read -r tag; do
    version="${tag#v}"
    if version_is_valid "$version"; then
      printf '%s\n' "$tag"
      return 0
    fi
  done < <(git tag --merged HEAD --list --sort=-version:refname)
  return 1
}

remote_tags_loaded=0
remote_tags_state=$STATUS_UNKNOWN
remote_tags_output=""
remote_tag_ref=""
remote_tags_error=""

# load_remote_tags
# 用途：每次运行只查询一次 origin Tag 列表，并缓存结果和错误信息。
# 参数：无。
# 返回：0 查询成功；1 无 origin 或查询失败。
# 副作用：设置 remote_tags_output、remote_tags_error 和缓存状态。
load_remote_tags() {
  local output
  if ((remote_tags_loaded)); then
    ((remote_tags_state == STATUS_PRESENT))
    return
  fi
  remote_tags_loaded=1
  if ! git remote get-url origin >/dev/null 2>&1; then
    remote_tags_error="$(msg release.no_origin)"
    return 1
  fi

  new_temp output release-simple-remote
  if run_with_spinner "$(msg release.remote_version_spinner)" "$output" 1 \
    env GIT_TERMINAL_PROMPT=0 git -c http.lowSpeedLimit=1 \
    -c http.lowSpeedTime=5 ls-remote --tags \
    --sort=-version:refname origin 'refs/tags/*'; then
    remote_tags_output=$(<"$output")
    remote_tags_state=$STATUS_PRESENT
  else
    remote_tags_error="$(msg release.tag_query_failed)"
  fi
  ((remote_tags_state == STATUS_PRESENT))
}

# latest_remote_tag_ref
# 用途：从已缓存的远端 Tag 列表中选择第一个合法最新 SemVer Tag。
# 参数：无。
# 返回：0 找到并设置 remote_tag_ref；1 无 Tag、无 origin 或查询失败。
latest_remote_tag_ref() {
  local ref version
  remote_tag_ref=""
  load_remote_tags || return 1
  while read -r _ ref; do
    version="${ref#refs/tags/}"
    version="${version#v}"
    if version_is_valid "$version"; then
      remote_tag_ref="${ref#refs/tags/}"
      return 0
    fi
  done <<<"$remote_tags_output"
  return 1
}

remote_tag_cache_tag=""
remote_tag_cache_state=$STATUS_UNKNOWN
remote_tag_commit_oid=""

# remote_tag_status <tag>
# 用途：判断指定 Tag 是否已推送到 origin，并缓存本次查询结果。
# 参数：tag 要检查的 Tag 名。
# 返回：0 存在；1 缺失；2 无法确认。
remote_tag_status() {
  local tag="$1" ref state=$STATUS_UNKNOWN
  if [[ "$remote_tag_cache_tag" == "$tag" ]]; then
    return "$remote_tag_cache_state"
  fi
  if load_remote_tags; then
    state=$STATUS_MISSING
    while read -r _ ref; do
      if [[ "$ref" == "refs/tags/$tag" ]]; then
        state=$STATUS_PRESENT
        break
      fi
    done <<<"$remote_tags_output"
  fi
  remote_tag_commit_oid=""
  remote_tag_cache_tag="$tag"
  remote_tag_cache_state="$state"
  return "$state"
}

# remote_tag_commit <tag>
# 用途：从远端 Tag 缓存中解析 Tag 最终指向的提交。
# 参数：tag 远端 Tag 名。
# 返回：0 找到并设置 remote_tag_commit_oid；1 查询失败或无法解析。
# 说明：annotated Tag 优先使用 ls-remote 的 ^{} peeled 行；轻量 Tag 回退到
#       refs/tags/<tag> 本身的哈希。同一个 Tag 已确认存在时，上次解析结果
#       可直接复用；推送动作也会用本地提交回填它，避免为刚推送的 Tag 再查一次。
remote_tag_commit() {
  local tag="$1" hash ref fallback=""
  if [[ "$remote_tag_cache_tag" == "$tag"
    && "$remote_tag_cache_state" == "$STATUS_PRESENT"
    && -n "$remote_tag_commit_oid" ]]; then
    return 0
  fi
  remote_tag_commit_oid=""
  load_remote_tags || return 1
  while read -r hash ref; do
    if [[ "$ref" == "refs/tags/$tag^{}" ]]; then
      remote_tag_commit_oid="$hash"
      return 0
    fi
    [[ "$ref" == "refs/tags/$tag" ]] && fallback="$hash"
  done <<<"$remote_tags_output"
  remote_tag_commit_oid="$fallback"
  [[ -n "$remote_tag_commit_oid" ]]
}

# commit_is_pushed <commit>
# 用途：判断指定提交是否已包含在 origin 的当前分支中，而不是比较整条分支是否同步。
# 参数：commit 要检查的提交引用。
# 返回：0 已推送；1 detached HEAD、无 origin/<branch> 或提交未进入远端分支。
# 说明：发布流程只关心 origin；不能把 fork 的 upstream 误当成发布目标。
commit_is_pushed() {
  local commit="$1" remote_ref
  [[ -n "$branch" ]] || return 1
  remote_ref="refs/remotes/origin/$branch"
  git show-ref --verify --quiet "$remote_ref" || return 1
  git merge-base --is-ancestor "$commit" "$remote_ref" 2>/dev/null
}
