#!/usr/bin/env bash
# release/config.sh
# 发布业务配置：状态码、SemVer 校验、changelog 路径和 Tag 映射。
# shellcheck disable=SC2034,SC2154

STATUS_PRESENT=0
STATUS_MISSING=1
STATUS_UNKNOWN=2
SEMVER_RE='^[0-9]+\.[0-9]+\.[0-9]+([-+][0-9A-Za-z.-]+)?$'
BUILD_OUT_DIR='out'
# 可由同名环境变量覆盖，避免仓库改名后仍需修改发布配置。
PAGES_PROJECT_NAME="${PAGES_PROJECT_NAME:-cloudnative-love}"
PAGES_DEV_BRANCH='dev'

# version_is_valid <version>
# 用途：检查版本号是否为支持的 SemVer 格式，不带 v 前缀。
# 参数：version 版本字符串，例如 1.2.3 或 1.2.3-rc.1。
# 返回：0 格式有效；1 格式无效。
version_is_valid() {
  [[ "$1" =~ $SEMVER_RE ]]
}

# notes_path <version>
# 用途：生成版本对应的 changelog 文档相对路径。
# 参数：version 版本号，不带 v 前缀。
# 返回：0，并在 stdout 输出相对路径。
notes_path() {
  printf 'CHANGELOG/CHANGELOG-%s.md' "$1"
}

# stats_path <version>
# 用途：生成版本对应的 changelog 统计 SVG 相对路径。
# 参数：version 版本号，不带 v 前缀。
# 返回：0，并在 stdout 输出相对路径。
stats_path() {
  printf 'CHANGELOG/assets/stats/CHANGELOG-%s.svg' "$1"
}

# tag_ref_for_version <version>
# 用途：查找版本对应的本地 Tag，并兼容 v1.2.3 和 1.2.3 两种命名。
# 参数：version 版本号，不带 v 前缀。
# 返回：0 找到并输出 Tag 名；1 不存在。
tag_ref_for_version() {
  local version="$1"
  if git show-ref --verify --quiet "refs/tags/v$version"; then
    printf 'v%s\n' "$version"
    return 0
  fi
  if git show-ref --verify --quiet "refs/tags/$version"; then
    printf '%s\n' "$version"
    return 0
  fi
  return 1
}

# sync_target_tag
# 用途：根据全局 version 设置 target_tag、target_commit 和 TARGET_TAG_EXISTS。
# 参数：无，读取 version 和当前 HEAD。
# 返回：始终 0。
# 副作用：target_tag 优先沿用已存在的 Tag 命名，否则使用 vX.Y.Z；
#         已有 Tag 时 target_commit 同步为该 Tag 实际指向的提交。
sync_target_tag() {
  local ref
  target_tag="v$version"
  TARGET_TAG_EXISTS=0
  if ref=$(tag_ref_for_version "$version"); then
    target_tag="$ref"
    TARGET_TAG_EXISTS=1
    target_commit=$(git rev-parse --short "${ref}^{commit}")
  fi
}
