#!/usr/bin/env bash
# release/github.sh
# GitHub 数据源：CLI token 懒加载和远端 Release 列表缓存。
# shellcheck disable=SC2034,SC2154

GITHUB_TOKEN_LOADED=0

# load_github_token
# 用途：优先使用已有 GITHUB_TOKEN；否则调用一次 gh auth token 并缓存。
# 参数：无。
# 返回：0 token 可用；1 缺少 gh、未登录、命令失败或返回空 token。
# 副作用：必要时导出 GITHUB_TOKEN 并设置 GITHUB_TOKEN_LOADED。
load_github_token() {
  local token
  ((GITHUB_TOKEN_LOADED)) && {
    [[ -n "${GITHUB_TOKEN:-}" ]]
    return
  }
  GITHUB_TOKEN_LOADED=1
  [[ -n "${GITHUB_TOKEN:-}" ]] && return 0
  command -v gh >/dev/null 2>&1 || return 1
  token=$(gh auth token 2>/dev/null) || return 1
  [[ -n "$token" ]] || return 1
  export GITHUB_TOKEN="$token"
}

remote_releases_loaded=0
remote_releases_state=$STATUS_UNKNOWN
remote_releases_output=""
remote_releases_error=""
remote_release_tag=""
remote_release_name=""

# load_remote_releases
# 用途：每次运行只分页查询一次 GitHub Release 元数据并缓存。
# 参数：无。
# 返回：0 查询成功；1 缺少 gh、未登录或 API 查询失败。
# 副作用：设置 remote_releases_output、remote_releases_error 和缓存状态。
load_remote_releases() {
  local output
  if ((remote_releases_loaded)); then
    ((remote_releases_state == STATUS_PRESENT))
    return
  fi
  remote_releases_loaded=1
  if ! command -v gh >/dev/null 2>&1; then
    remote_releases_error="$(msg release.gh_missing)"
    return 1
  fi
  if ! load_github_token; then
    remote_releases_error="$(msg release.token_unavailable)"
    return 1
  fi

  new_temp output release-simple-releases
  if run_with_spinner "$(msg release.release_list_spinner)" "$output" 1 \
    env GH_PROMPT_DISABLED=1 GH_PAGER=cat gh api --paginate \
    --jq '.[] | [(.name // ""), .tag_name, (.published_at // ""),
      ((.draft // false) | tostring)] | join("\u001f")' \
    "repos/{owner}/{repo}/releases?per_page=100"; then
    remote_releases_output=$(<"$output")
    remote_releases_state=$STATUS_PRESENT
  else
    remote_releases_error="$(msg release.release_query_failed)"
  fi
  ((remote_releases_state == STATUS_PRESENT))
}

# latest_remote_release_tag
# 用途：从缓存的 GitHub Release 列表中选择最新的已发布 Tag 和名称。
# 参数：无。
# 返回：0 找到并设置 remote_release_tag/remote_release_name；
#       1 列表为空、缺少 gh 或查询失败。
# 说明：结果写入全局变量而不是 stdout，避免命令替换创建子 shell 丢失查询缓存。
#       优先比较 published_at；缺该字段时以列表首条非 Draft Release 兜底。
#       缓存使用非空白分隔符，避免 Release Name 为空时 read 合并空字段。
latest_remote_release_tag() {
  local name tag published draft best_published=""
  remote_release_tag=""
  remote_release_name=""
  load_remote_releases || return 1
  while IFS=$'\x1f' read -r name tag published draft; do
    [[ -n "$tag" ]] || continue
    [[ "$draft" == 'true' ]] && continue
    if [[ -z "$remote_release_tag" ]]; then
      remote_release_tag="$tag"
      remote_release_name="$name"
    fi
    [[ -n "$published" ]] || continue
    if [[ -z "$best_published" || "$published" > "$best_published" ]]; then
      remote_release_tag="$tag"
      remote_release_name="$name"
      best_published="$published"
    fi
  done <<<"$remote_releases_output"
  [[ -n "$remote_release_tag" ]]
}

release_cache_tag=""
release_cache_state=$STATUS_UNKNOWN
release_cache_name=""
release_cache_draft=0

# release_status <tag>
# 用途：判断指定 Tag 是否已有已发布的 GitHub Release，并缓存本次查询结果。
# 参数：tag 要检查的 Tag 名。
# 返回：0 存在；1 缺失；2 无法确认。
# 说明：Draft Release 不算已发布；最终以 tag_name 精确匹配。存在 Draft 时
#       返回 STATUS_UNKNOWN 并设置 release_cache_draft，由任务层显示人工警告。
release_status() {
  local tag="$1" state=$STATUS_UNKNOWN name ref published draft
  local draft_found=0 draft_name="" matched_name=""
  if [[ "$release_cache_tag" == "$tag" ]]; then
    return "$release_cache_state"
  fi
  if load_remote_releases; then
    state=$STATUS_MISSING
    while IFS=$'\x1f' read -r name ref published draft; do
      [[ "$ref" == "$tag" ]] || continue
      if [[ "$draft" == 'true' ]]; then
        ((draft_found)) || draft_name="$name"
        draft_found=1
        continue
      fi
      state=$STATUS_PRESENT
      matched_name="$name"
      break
    done <<<"$remote_releases_output"
    if ((state == STATUS_MISSING)) && ((draft_found)); then
      state=$STATUS_UNKNOWN
      matched_name="$draft_name"
    fi
  fi
  release_cache_tag="$tag"
  release_cache_state="$state"
  release_cache_name="$matched_name"
  release_cache_draft=0
  if ((state == STATUS_UNKNOWN)) && ((draft_found)); then
    release_cache_draft=1
  fi
  return "$state"
}
