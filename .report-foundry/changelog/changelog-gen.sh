#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# 脚本: changelog-gen.sh
# 版本: 1.5.0
# 日期: 2026-12-03
# 维护: SongJinfeng <song.jinfeng@outlook.com>
#
# HELP BEGIN ----------------------------------------------------------------
# 用法:
#   changelog-gen.sh [--force] [--offline] [--all-tags|--any-tags]
#
# 说明:
#   按版本顺序遍历 Git Tag，逐个生成历史 CHANGELOG。
#   每个版本仅包含上一个 Tag 到当前 Tag 之间的提交。
#   已存在的文件默认保留正文，仅补齐统计 SVG 和统计卡；--force 覆盖。
#   兼容 Bash 3.2（macOS 自带），不依赖 brew bash。
#
# 参数:
#   --force     覆盖已存在的 CHANGELOG 文件
#   --offline   不访问 GitHub，不要求 gh / GITHUB_TOKEN，
#               调用 git-cliff 时追加 --offline
#   --all-tags  收集语义版本 tag，含 -xx 预发布后缀
#               （如 v1.2.3、v1.2.3-rc.1、v2.2.2-reasdasdsad）
#   --any-tags  收集任意 tag，不做语义版本过滤
#               与 --all-tags 同时出现时以 --any-tags 为准
#
# 输出:
#   CHANGELOG/CHANGELOG-<tag 去掉前导 v>.md
#   CHANGELOG/assets/stats/CHANGELOG-<tag 去掉前导 v>.svg
#
# 依赖:
#   git git-cliff node
#   gh 仅在非 --offline 且未设置 GITHUB_TOKEN 时需要
# HELP END ------------------------------------------------------------------

set -euo pipefail

# ---------------------------------------------------------------------------
# 基础工具
# ---------------------------------------------------------------------------

die() {
  printf '错误: %s\n' "$*" >&2
  exit 1
}
info() { printf '%s\n' "$*"; }

TEMP_FILE=""
cleanup_temp_file() {
  [[ -n "$TEMP_FILE" ]] || return 0
  rm -f -- "$TEMP_FILE"
}
trap cleanup_temp_file EXIT

print_help() {
  sed -n '/^# HELP BEGIN /,/^# HELP END /p' "${BASH_SOURCE[0]}" \
    | sed '1d;$d;s/^# \{0,1\}//'
}

# ---------------------------------------------------------------------------
# 依赖检查
# ---------------------------------------------------------------------------

ensure_deps() {
  local cmd
  for cmd in git git-cliff node; do
    command -v "$cmd" >/dev/null 2>&1 || die "缺少依赖: $cmd"
  done

  [[ "$OFFLINE" == "1" ]] && return 0

  [[ -n "${GITHUB_TOKEN:-}" ]] && {
    export GITHUB_TOKEN
    return 0
  }

  command -v gh >/dev/null 2>&1 \
    || die "缺少依赖: gh；请安装并登录 gh，或设置 GITHUB_TOKEN，或使用 --offline"

  GITHUB_TOKEN="$(gh auth token 2>/dev/null)" \
    || die "无法通过 gh 获取 Token；请执行 gh auth login，或设置 GITHUB_TOKEN，或使用 --offline"
  [[ -n "$GITHUB_TOKEN" ]] || die "gh 返回的 Token 为空"
  export GITHUB_TOKEN
}

# ---------------------------------------------------------------------------
# tag 是否属于要收集的形态
#   TAG_MODE=semver : 仅 v1.2.3
#   TAG_MODE=all    : v1.2.3 或 v1.2.3-xx 预发布后缀
#   TAG_MODE=any    : 任意 tag
# ---------------------------------------------------------------------------

is_version_tag() {
  local tag="$1"
  case "$TAG_MODE" in
    any) return 0 ;;
    all) [[ "$tag" =~ ^v?[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]] ;;
    *) [[ "$tag" =~ ^v?[0-9]+\.[0-9]+\.[0-9]+$ ]] ;;
  esac
}

# ---------------------------------------------------------------------------
# 收集 tag
#   semver / all 模式按 version:refname 升序
#   any 模式也按 version:refname，非版本名会排在前面，
#   顺序不保证语义，但能保证稳定可复现
# 只取当前 HEAD 可达的 tag；如需全部 tag 去掉 --merged HEAD
# ---------------------------------------------------------------------------

collect_tags() {
  local tag
  TAGS=()
  while IFS= read -r tag; do
    is_version_tag "$tag" || continue
    TAGS+=("$tag")
  done < <(git -C "$ROOT_DIR" tag --merged HEAD --sort=version:refname)
  ((${#TAGS[@]})) || die "没有找到符合条件的 Tag"
}

# ---------------------------------------------------------------------------
# 计算某个 tag 对应的提交范围
#   i == 0 : 该 tag 的全量历史（含根提交）
#   i >  0 : 上一个 tag 到当前 tag
# ---------------------------------------------------------------------------

tag_range() {
  local i="$1" tag="$2"
  if ((i == 0)); then
    git -C "$ROOT_DIR" rev-parse "$tag^{commit}"
  else
    printf '%s..%s' "${TAGS[$((i - 1))]}" "$tag"
  fi
}

# ---------------------------------------------------------------------------
# 生成单个版本
# ---------------------------------------------------------------------------

gen_one() {
  local i="$1" tag="$2"
  local version="${tag#v}"
  local output="$OUTPUT_DIR/CHANGELOG-$version.md"
  local stats_output="$STATS_DIR/CHANGELOG-$version.svg"
  local range range_label count tmp
  local -a extra

  range="$(tag_range "$i" "$tag")"
  range_label="$range"
  ((i == 0)) && range_label="$tag"

  if [[ -e "$output" && "$FORCE" != "1" ]]; then
    info "补齐统计: $output"
    mkdir -p "$STATS_DIR"
    node "$STATS_SCRIPT" \
      --config "$CONFIG" \
      --tag "$tag" \
      --range "$range" \
      --output "$stats_output" \
      --embed "$output" || die "统计补全失败: $tag"
    return 0
  fi

  count="$(git -C "$ROOT_DIR" rev-list --count "$range")" || count=0
  if ((count == 0)); then
    info "跳过无提交范围: $tag ($range_label)"
    return 0
  fi

  info "生成: $version ($range_label, $count commits)"

  extra=()
  [[ "$OFFLINE" == "1" ]] && extra+=(--offline)

  tmp="$(mktemp "${TMPDIR:-/tmp}/changelog-$version.XXXXXX")"
  TEMP_FILE="$tmp"
  if ! git-cliff --config "$CONFIG" --tag "$tag" ${extra[@]+"${extra[@]}"} "$range" >"$tmp"; then
    rm -f "$tmp"
    TEMP_FILE=""
    die "git-cliff 失败: $tag"
  fi
  if [[ ! -s "$tmp" ]]; then
    rm -f "$tmp"
    TEMP_FILE=""
    info "跳过空变更: $tag"
    return 0
  fi

  chmod 644 "$tmp"
  mv -f "$tmp" "$output"
  TEMP_FILE=""

  mkdir -p "$STATS_DIR"
  if ! node "$STATS_SCRIPT" \
    --config "$CONFIG" \
    --tag "$tag" \
    --range "$range" \
    --output "$stats_output" \
    --embed "$output"; then
    die "统计 SVG 生成失败: $tag"
  fi
}

# ---------------------------------------------------------------------------
# 主流程
# ---------------------------------------------------------------------------

FORCE=0
OFFLINE=0
TAG_MODE=semver
for arg in "$@"; do
  case "$arg" in
    --force) FORCE=1 ;;
    --offline) OFFLINE=1 ;;
    --all-tags) TAG_MODE=all ;;
    --any-tags) TAG_MODE=any ;;
    -h | --help)
      print_help
      exit 0
      ;;
    *) die "未知参数: $arg" ;;
  esac
done

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
CONFIG="$ROOT_DIR/.cliff.toml"
OUTPUT_DIR="$ROOT_DIR/CHANGELOG"
STATS_DIR="$OUTPUT_DIR/assets/stats"
STATS_SCRIPT="$ROOT_DIR/.report-foundry/changelog/changelog-stats.mjs"

git -C "$ROOT_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1 \
  || die "当前目录不是 Git 仓库"
[[ -f "$CONFIG" ]] || die "找不到配置: $CONFIG"
[[ -f "$STATS_SCRIPT" ]] || die "找不到统计脚本: $STATS_SCRIPT"

ensure_deps
mkdir -p "$OUTPUT_DIR"

TAGS=()
collect_tags

for ((i = 0; i < ${#TAGS[@]}; i++)); do
  gen_one "$i" "${TAGS[$i]}"
done

info "历史 CHANGELOG 生成完成。"
