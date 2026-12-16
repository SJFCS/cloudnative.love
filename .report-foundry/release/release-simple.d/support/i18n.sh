#!/usr/bin/env bash
# support/i18n.sh
# 轻量中英文消息层：只负责选择界面文案，不保存业务状态。
# shellcheck disable=SC2034

RELEASE_LANG="${RELEASE_LANG:-en}"
case "$RELEASE_LANG" in
  zh | en) ;;
  *) RELEASE_LANG='en' ;;
esac

# release_lang_set <lang>
# 用途：切换界面语言；命令行 --lang 和 RELEASE_LANG 共用 zh/en 两个值。
# 参数：lang 语言代码。
# 返回：0 切换成功；非法值时通过 die 以 1 退出。
# 副作用：修改全局 RELEASE_LANG。
release_lang_set() {
  case "${1-}" in
    zh | en) RELEASE_LANG="$1" ;;
    '') die "$(msg cli.lang_missing)" ;;
    *) die "$(msg cli.lang_invalid "${1-}")" ;;
  esac
}

# msg <key> [value...]
# 用途：按当前 RELEASE_LANG 输出一条消息；格式串中的 %s 由 value 填充。
# 参数：key 消息键；value... 可选插值。
# 返回：0 键有效；1 键不存在并输出缺失键名。
# 说明：文案集中在此函数，业务代码不判断语言；输出不带换行，由调用方决定。
msg() {
  local key="${1-}" format zh en
  shift
  case "$key" in
    err.prefix) zh='错误:' en='Error:' ;;
    err.missing_command) zh='缺少命令: %s' en='Missing command: %s' ;;

    cli.lang_missing) zh='--lang 缺少参数；可选 zh 或 en' en='--lang requires a value; choose zh or en' ;;
    cli.lang_invalid) zh='不支持的语言: %s；可选 zh 或 en' en='Unsupported language: %s; choose zh or en' ;;
    cli.bad_usage) zh='用法错误: %s；使用 --help 查看说明' en='Invalid argument: %s; use --help for help' ;;
    cli.unknown_option) zh='未知选项: %s；使用 --help 查看说明' en='Unknown option: %s; use --help for help' ;;

    repo.not_git) zh='当前目录不是 Git 仓库。' en='Current directory is not a Git repository.' ;;
    repo.cd_failed) zh='无法进入仓库目录: %s' en='Cannot enter repository: %s' ;;
    repo.no_commits) zh='仓库还没有任何提交，无法创建 Tag。' en='Repository has no commits; cannot create a Tag.' ;;
    repo.dirty) zh='工作区不干净，请先提交或暂存现有改动。' en='Working tree is not clean; commit or stash changes first.' ;;

    task.default_title) zh='任务' en='Tasks' ;;
    task.footer) zh='Enter=确认 · s=跳过 · a=全部执行 · Ctrl-C=取消' en='Enter=confirm · s=skip · a=run all · Ctrl-C=cancel' ;;
    task.interrupted) zh='操作已中断。' en='Interrupted.' ;;
    task.define_requires) zh='任务定义缺少 id 或 label' en='Task definition requires id and label' ;;
    task.duplicate) zh='任务重复: %s' en='Duplicate task: %s' ;;
    task.pending) zh='待处理' en='Pending' ;;
    task.blocked) zh='等待 %s' en='Waiting for %s' ;;
    task.running) zh='执行中' en='Running' ;;
    task.skipped) zh='已跳过' en='Skipped' ;;
    task.skip_dep) zh='跳过 %s' en='Skipped %s' ;;
    task.dep_missing) zh='任务 %s 依赖不存在: %s' en='Task %s depends on a missing task: %s' ;;
    task.upstream_skipped) zh='上游 %s 已跳过' en='Upstream %s was skipped' ;;
    task.unknown_state) zh='未知任务状态: %s' en='Unknown task state: %s' ;;
    task.mode_cancel) zh='取消' en='Cancel' ;;
    task.mode_auto) zh='自动执行' en='Auto' ;;
    task.mode_run) zh='执行' en='Run' ;;
    task.mode_skip) zh='跳过' en='Skip' ;;
    task.cancelled) zh='已取消' en='Cancelled' ;;
    task.invalid_answer) zh='请输入 y、s 或 a。' en='Enter y, s, or a.' ;;
    task.failure) zh='失败: %s' en='Failed: %s' ;;
    task.error_saved) zh='完整错误已保存: %s' en='Full error saved: %s' ;;
    task.retry) zh='执行失败，可重试' en='Execution failed; retry available' ;;

    version.spinner_local) zh='获取本地版本...' en='Loading local version...' ;;
    version.none) zh='无' en='none' ;;
    version.unknown) zh='未知' en='unknown' ;;
    version.unavailable) zh='无法获取' en='unavailable' ;;
    version.local_line) zh='本地 Tag 版本: %s @ %s' en='Local Tag version: %s @ %s' ;;
    version.local_none) zh='本地 Tag 版本: 无' en='Local Tag version: none' ;;
    version.remote_line) zh='远端 Tag 版本: %s @ %s' en='Remote Tag version: %s @ %s' ;;
    version.remote_none) zh='远端 Tag 版本: 无' en='Remote Tag version: none' ;;
    version.remote_no_origin) zh='远端 Tag 版本: 无 origin' en='Remote Tag version: no origin' ;;
    version.remote_error) zh='远端 Tag 版本: %s' en='Remote Tag version: %s' ;;
    version.release_line) zh='GitHub Release 版本: %s @ Tag %s · Release Name %s' en='GitHub Release version: %s @ Tag %s · Release Name %s' ;;
    version.release_none) zh='GitHub Release 版本: 无' en='GitHub Release version: none' ;;
    version.release_no_origin) zh='GitHub Release 版本: 无 origin' en='GitHub Release version: no origin' ;;
    version.release_error) zh='GitHub Release 版本: %s' en='GitHub Release version: %s' ;;
    version.prompt) zh='创建版本 (vX.Y.Z): ' en='Create version (vX.Y.Z): ' ;;
    version.prompt_fallback) zh='创建版本 (vX.Y.Z) [%s]: ' en='Create version (vX.Y.Z) [%s]: ' ;;
    version.cancelled) zh='已取消。' en='Cancelled.' ;;
    version.incomplete_local) zh='检测到本地当前版本 %s 尚未补全。' en='Local version %s is incomplete.' ;;
    version.incomplete_target) zh='检测到指定版本 %s 尚未补全。' en='Requested version %s is incomplete.' ;;
    version.continue_requested) zh='本次仍按指定版本 v%s 继续。' en='Continuing with requested version v%s.' ;;
    version.resume_local) zh='检测到本地当前版本 %s 尚未补全，继续该版本的发布流程。' en='Local version %s is incomplete; continuing its release.' ;;
    version.resume_noninteractive) zh='本地当前版本 %s 尚未补全；非交互环境不会修改已有发布流程。' en='Local version %s is incomplete; non-interactive mode will not change the existing release.' ;;
    version.head_released) zh='当前 HEAD 已属于 %s 的发布流程，没有新提交，无需创建新版本。' en='HEAD already belongs to the release of %s and has no new commits; no new version is needed.' ;;
    version.ahead_incomplete) zh='本地当前版本 %s 尚未补全，但 HEAD 已多出 %s 个提交。' en='Local version %s is incomplete, but HEAD is %s commits ahead.' ;;
    version.no_backfill) zh='不会把新提交补进旧 Tag，继续按新版本发布。' en='New commits will not be added to the old Tag; releasing as a new version.' ;;
    version.head_at_tag) zh='当前 HEAD 已与 %s 一致，没有新提交，无需创建新版本。' en='HEAD already matches %s and has no new commits; no new version is needed.' ;;
    version.no_new_commits) zh='没有可发布的新提交，本地版本仍是 %s。' en='No new commits to release; local version remains %s.' ;;
    version.suggested) zh='自动推断版本: v%s' en='Suggested version: v%s' ;;
    version.format_invalid) zh='版本格式无效: %s' en='Invalid version format: %s' ;;
    version.recover_only) zh='工作区只允许恢复 %s 的 changelog，不能创建其他版本。' en='Working tree may only resume the changelog for %s; another version cannot be created.' ;;
    version.tag_invalid) zh='非法 Tag 名称: %s' en='Invalid Tag name: %s' ;;

    tag.exists_noninteractive) zh='Tag 已存在: %s。非交互环境不补全 changelog 与 Release。' en='Tag exists: %s. Non-interactive mode will not complete changelog or Release.' ;;
    tag.create_spinner) zh='创建 annotated Tag %s...' en='Creating annotated Tag %s...' ;;
    tag.create_failed) zh='Tag 创建失败: %s' en='Failed to create Tag: %s' ;;
    tag.created_local) zh='已创建本地 Tag: %s' en='Created local Tag: %s' ;;
    tag.target_commit) zh='目标提交: %s' en='Target commit: %s' ;;
    tag.noninteractive_skip) zh='非交互环境，跳过推送、changelog 与 GitHub Release。' en='Non-interactive mode skips push, changelog, and GitHub Release.' ;;
    tag.push_hint) zh='需要时执行: git push origin %s' en='Run when ready: git push origin %s' ;;
    tag.read_failed) zh='无法读取 Tag %s 的提交。' en='Cannot read the commit for Tag %s.' ;;
    tag.head_read_failed) zh='无法读取当前 HEAD。' en='Cannot read current HEAD.' ;;
    tag.mismatch) zh='Tag %s 指向 %s，当前 HEAD 是 %s；旧版本请切到对应提交，当前 HEAD 请使用新版本。' en='Tag %s points to %s while HEAD is %s; check out that commit for the old version or use a new version for the current HEAD.' ;;

    loop.attempts_exceeded) zh='补全步骤重复执行仍未完成，请检查任务状态。' en='Completion steps are still incomplete after repeated attempts; check task states.' ;;
    loop.auto_failed) zh='自动模式执行失败: %s；已停止，未重试。' en='Auto mode failed at %s; stopped without retry.' ;;
    loop.rerun) zh='修复问题后重新运行即可从失败步骤继续。' en='Fix the problem and rerun to continue from the failed step.' ;;
    loop.complete) zh='Release %s 完成 · 用时 %ss' en='Release %s complete · %ss elapsed' ;;
    loop.ready) zh='全部发布步骤均已就绪。' en='All release steps are ready.' ;;
    loop.skipped) zh='本次已跳过: %s' en='Skipped this run: %s' ;;
    loop.incomplete) zh='Release %s 未完成，请检查上方任务状态。' en='Release %s is incomplete; check the task states above.' ;;
    loop.resume_next) zh='未完成项会在下次运行时继续检测。' en='Unfinished steps will be checked again on the next run.' ;;

    release.command_missing) zh='缺少 %s' en='Missing %s' ;;
    release.tag_create_spinner) zh='创建 annotated Tag...' en='Creating annotated Tag...' ;;
    release.tag_created) zh='已创建 Tag %s' en='Created Tag %s' ;;
    release.tag_push_spinner) zh='推送 Tag...' en='Pushing Tag...' ;;
    release.tag_pushed) zh='已推送 Tag: %s' en='Pushed Tag: %s' ;;
    release.detached_create) zh='detached HEAD 无法生成并提交' en='detached HEAD cannot generate and commit' ;;
    release.token_unavailable_long) zh='GitHub token 不可用；请检查 gh 安装或登录' en='GitHub token unavailable; check gh installation or login' ;;
    release.cliff_config_missing) zh='找不到 .cliff.toml' en='.cliff.toml not found' ;;
    release.changelog_spinner) zh='生成 changelog...' en='Generating changelog...' ;;
    release.no_changes) zh='没有可发布的变更' en='No releasable changes' ;;
    release.stats_spinner) zh='生成统计 SVG...' en='Generating stats SVG...' ;;
    release.changelog_created) zh='已创建 changelog' en='Changelog created' ;;
    release.detached_commit) zh='detached HEAD 无法提交' en='detached HEAD cannot commit' ;;
    release.file_missing) zh='找不到 %s' en='Cannot find %s' ;;
    release.stage_spinner) zh='暂存 changelog...' en='Staging changelog...' ;;
    release.nothing_staged) zh='没有可提交的改动' en='No changes to commit' ;;
    release.commit_spinner) zh='提交 changelog...' en='Committing changelog...' ;;
    release.changelog_committed) zh='已提交 changelog' en='Changelog committed' ;;
    release.detached_push) zh='detached HEAD 无法推送' en='detached HEAD cannot push' ;;
    release.changelog_commit_missing) zh='找不到 changelog 提交' en='Changelog commit not found' ;;
    release.branch_push_spinner) zh='推送分支 %s...' en='Pushing branch %s...' ;;
    release.changelog_pushed) zh='已推送 Changelog 提交 %s @ origin/%s' en='Pushed changelog commit %s @ origin/%s' ;;
    release.release_spinner) zh='创建 GitHub Release...' en='Creating GitHub Release...' ;;
    release.release_created) zh='Tag %s · Release Name %s' en='Tag %s · Release Name %s' ;;
    release.no_origin) zh='无 origin' en='no origin' ;;
    release.tag_query_failed) zh='Tag 查询失败' en='Tag query failed' ;;
    release.remote_version_spinner) zh='获取远端版本...' en='Loading remote version...' ;;
    release.release_query_failed) zh='Release 查询失败' en='Release query failed' ;;
    release.gh_missing) zh='缺少 gh' en='gh not found' ;;
    release.token_unavailable) zh='GitHub token 不可用' en='GitHub token unavailable' ;;
    release.release_list_spinner) zh='获取远端 Release 列表...' en='Loading remote Release list...' ;;
    release.build_clean_spinner) zh='清理 out/...' en='Cleaning out/...' ;;
    release.build_spinner) zh='构建站点...' en='Building site...' ;;
    release.build_complete) zh='构建完成' en='Build complete' ;;
    release.wrangler_auth_spinner) zh='检查 Wrangler 登录状态...' en='Checking Wrangler login...' ;;
    release.wrangler_login_required) zh='Wrangler 未登录；请先执行 pnpm exec wrangler login，然后重试。' en='Wrangler is not logged in; run pnpm exec wrangler login first, then retry.' ;;
    release.build_output_missing) zh='找不到构建产物目录 %s；请先完成 Build。' en='Build output directory %s not found; complete Build first.' ;;
    release.deploy_spinner) zh='部署到 Cloudflare Pages (%s)...' en='Deploying to Cloudflare Pages (%s)...' ;;
    release.deploy_complete) zh='已部署到 Cloudflare Pages (%s)' en='Deployed to Cloudflare Pages (%s)' ;;
    release.version_cliff_missing) zh='缺少 git-cliff，无法推断下一个版本。' en='git-cliff is required to infer the next version.' ;;
    release.version_config_missing) zh='找不到 .cliff.toml 配置: %s' en='.cliff.toml config not found: %s' ;;
    release.version_auth_failed) zh='GitHub 认证不可用，请检查 gh 安装与登录: gh auth login' en='GitHub authentication unavailable; check gh installation and login: gh auth login' ;;
    release.version_spinner) zh='获取推荐版本...' en='Loading suggested version...' ;;
    release.version_cliff_failed) zh='git-cliff 推断下一个版本失败。' en='git-cliff failed to infer the next version.' ;;
    release.version_invalid_output) zh='git-cliff 返回无效版本: %s' en='git-cliff returned an invalid version: %s' ;;

    release.tasks.panel_title) zh='发布任务  Release %s' en='Release tasks  %s' ;;
    release.tasks.action_tag) zh='创建 Tag %s @ %s' en='Create Tag %s @ %s' ;;
    release.tasks.action_tag_push) zh='推送 Tag %s' en='Push Tag %s' ;;
    release.tasks.action_changelog_create) zh='生成 changelog' en='Generate changelog' ;;
    release.tasks.action_changelog_commit) zh='提交 changelog' en='Commit changelog' ;;
    release.tasks.action_changelog_push) zh='推送 Changelog 提交' en='Push changelog commit' ;;
    release.tasks.action_release) zh='创建 GitHub Release %s' en='Create GitHub Release %s' ;;
    release.tasks.action_build) zh='清理 out/ 并构建站点' en='Clean out/ and build site' ;;
    release.tasks.action_deploy) zh='部署到 Cloudflare Pages (%s · %s)' en='Deploy to Cloudflare Pages (%s · %s)' ;;
    release.tasks.cancel_hint) zh='操作已中断；下次运行会继续检测未完成的任务。' en='Interrupted; unfinished tasks will be checked again on the next run.' ;;
    release.tasks.created) zh='已创建' en='Created' ;;
    release.tasks.to_create) zh='待创建' en='To create' ;;
    release.tasks.pushed) zh='已推送' en='Pushed' ;;
    release.tasks.to_push) zh='待推送' en='To push' ;;
    release.tasks.to_generate) zh='待生成' en='To generate' ;;
    release.tasks.to_build) zh='待构建' en='To build' ;;
    release.tasks.to_deploy) zh='待部署' en='To deploy' ;;
    release.tasks.committed) zh='已提交' en='Committed' ;;
    release.tasks.to_commit) zh='待提交' en='To commit' ;;
    release.tasks.published) zh='已发布' en='Published' ;;
    release.tasks.draft) zh='Draft 未发布' en='Draft not published' ;;
    release.tasks.remote_commit_unknown) zh='无法解析远端 Tag 提交' en='Cannot resolve remote Tag commit' ;;
    release.tasks.remote_mismatch) zh='远端指向其他提交' en='Remote points to another commit' ;;
    release.tasks.unknown) zh='无法确认' en='Cannot confirm' ;;
    release.tasks.commit_missing) zh='提交未找到' en='Commit not found' ;;
    release.tasks.none) zh='无' en='none' ;;

    demo.prepare_spinner) zh='准备环境...' en='Preparing environment...' ;;
    demo.prepare_ok) zh='环境已准备' en='Environment ready' ;;
    demo.lint_spinner) zh='检查代码...' en='Checking code...' ;;
    demo.lint_ok) zh='代码检查通过' en='Code check passed' ;;
    demo.build_spinner) zh='构建项目...' en='Building project...' ;;
    demo.build_fail) zh='构建失败，可重试' en='Build failed; retry available' ;;
    demo.build_ok) zh='项目已构建' en='Project built' ;;
    demo.package_spinner) zh='打包产物...' en='Packaging artifacts...' ;;
    demo.package_ok) zh='产物已打包' en='Artifacts packaged' ;;
    demo.test_spinner) zh='运行测试...' en='Running tests...' ;;
    demo.test_ok) zh='测试已通过' en='Tests passed' ;;
    demo.deploy_spinner) zh='发布产物...' en='Publishing artifacts...' ;;
    demo.deploy_ok) zh='产物已发布' en='Artifacts published' ;;
    demo.legend_title) zh='任务状态图例' en='Task state legend' ;;
    demo.legend_subtitle) zh='所有样式均由任务状态和依赖自动推导' en='All styles are derived from task states and dependencies' ;;
    demo.legend_footer) zh='Enter=退出 · Ctrl-C=取消' en='Enter=exit · Ctrl-C=cancel' ;;
    demo.action_pending) zh='待处理' en='Pending' ;;
    demo.action_ready) zh='待执行' en='Ready' ;;
    demo.action_waiting) zh='依赖等待' en='Waiting on a dependency' ;;
    demo.action_running) zh='执行中' en='Running' ;;
    demo.action_done) zh='已完成' en='Done' ;;
    demo.action_unknown) zh='查询失败' en='Query failed' ;;
    demo.action_warning) zh='需要处理的警告' en='Warning requiring attention' ;;
    demo.action_failed) zh='执行失败' en='Execution failed' ;;
    demo.action_skipped) zh='已跳过' en='Skipped' ;;
    demo.legend_detail) zh='任务详情可单独显示' en='Task details are shown separately' ;;
    demo.legend_unknown_detail) zh='失败不等于不存在' en='Failure does not mean missing' ;;
    demo.legend_warning_text) zh='缺少可选配置' en='Optional config missing' ;;
    demo.legend_warning_detail) zh='警告不会伪装成失败' en='Warnings are not shown as failures' ;;
    demo.legend_failed_detail) zh='失败状态会保留，可重试' en='Failed state is kept for retry' ;;
    demo.legend_line) zh='图例：○ 待处理/等待 · → 执行中 · ✓ 完成 · ? 未知 · ! 警告 · ✗ 失败 · ↷ 跳过' en='Legend: ○ pending/waiting · → running · ✓ done · ? unknown · ! warning · ✗ failed · ↷ skipped' ;;
    demo.tasks_title) zh='示例任务  非线性依赖图' en='Example tasks  Non-linear dependency graph' ;;
    demo.tasks_subtitle) zh='prepare → build · lint → test · package + test → deploy' en='prepare → build · lint → test · package + test → deploy' ;;
    demo.cancel_hint) zh='示例已取消。' en='Demo cancelled.' ;;
    demo.build_hint) zh='构建任务每次随机成功或失败；Enter 重试，s 跳过，a 全部执行。' en='Build randomly succeeds or fails; Enter retries, s skips, a runs all.' ;;
    demo.complete) zh='示例任务全部完成' en='All demo tasks completed' ;;
    demo.skipped) zh='本次已跳过: %s' en='Skipped this run: %s' ;;
    demo.resume) zh='未完成项可在下次运行时继续演示。' en='Unfinished steps can be resumed on the next demo run.' ;;
    demo.incomplete) zh='示例仍有未完成任务，请查看上方状态。' en='The demo still has unfinished tasks; check the states above.' ;;
    demo.unknown_arg) zh='未知参数: %s' en='Unknown argument: %s' ;;
    *)
      printf 'missing message: %s' "$key"; return 1
      ;;
  esac
  [[ "$RELEASE_LANG" == 'en' ]] && format="$en" || format="$zh"
  if (($#)); then
    # shellcheck disable=SC2059
    printf "$format" "$@"
  else
    printf '%s' "$format"
  fi
}
