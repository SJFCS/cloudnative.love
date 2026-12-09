#!/usr/bin/env bash
# release/version.sh
# 版本推断：确认 GitHub 登录后调用 git-cliff 获取推荐版本。
# shellcheck disable=SC2034,SC2154

# next_version_from_cliff
# 用途：检查 gh 登录和 .cliff.toml，调用 git-cliff 推断下一个版本。
# 参数：无，读取 ROOT_DIR。
# 返回：成功时输出不带 v 的版本号并以 0 结束。
# 失败时通过 die 输出具体原因并以 1 退出。
next_version_from_cliff() {
  local config="$ROOT_DIR/.cliff.toml" output bumped
  require_command git-cliff || die "$(msg release.version_cliff_missing)"
  [[ -f "$config" ]] \
    || die "$(msg release.version_config_missing "$config")"
  load_github_token \
    || die "$(msg release.version_auth_failed)"
  new_temp output release-simple-cliff

  # 失败时保留完整 stderr；这里发生在任务面板启动前，不会覆盖顶部状态。
  run_with_spinner "$(msg release.version_spinner)" "$output" 0 \
    env GITHUB_TOKEN="$GITHUB_TOKEN" NO_COLOR=1 CLICOLOR=0 git cliff \
    --config "$config" --bumped-version --use-branch-tags --offline \
    || die "$(msg release.version_cliff_failed)"

  output=$(tr -d '\r' <"$output")
  bumped="${output##*$'\n'}"
  bumped="${bumped#v}"
  version_is_valid "$bumped" \
    || die "$(msg release.version_invalid_output "$output")"
  printf '%s\n' "$bumped"
}
