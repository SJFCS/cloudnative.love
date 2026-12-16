# release-simple modules

入口 `../release.sh` 承载 CLI、版本选择和发布编排。
本目录按职责分为基础层、任务 UI 层和发布业务层，Git/GitHub/git-cliff 代码
只存在于 `release/`。

完整架构见 `../ARCHITECTURE.md`，agent 修改约束见 `../AGENTS.md`。

## 目录

```text
release-simple.d/
├── support/
│   ├── terminal.sh       颜色和消息输出
│   ├── i18n.sh           zh/en 消息选择和 --lang 支持
│   └── process.sh        临时文件、命令检查、转圈执行
├── task-ui/
│   ├── state.sh          任务定义、查询和状态更新
│   ├── style.sh          状态到图标/颜色的映射
│   ├── dependencies.sh   等待、依赖完成和跳过级联
│   ├── render.sh         顶部面板和行内结果绘制
│   ├── prompt.sh         Y/s/a 确认、跳过和取消
│   ├── exec.sh           转圈执行和成功/失败回写
│   └── runtime.sh        清理与中断 trap
└── release/
    ├── config.sh         SemVer、路径和 Tag 映射
    ├── git.sh            本地/远端 Tag、提交推送状态
    ├── github.sh         GitHub token 和 Release 查询
    ├── changelog.sh      changelog 创建/提交/推送状态
    ├── version.sh        git-cliff 版本推断
    ├── status.sh         发布完成判定
    ├── tasks.sh          9 个发布任务及数据源状态映射
    └── actions.sh        release_action_<id> 业务动作
```

加载顺序见 `../release.sh`：terminal → i18n → process → 任务 UI → 发布业务。

## 中英文

界面默认英文，可用 `--lang zh` 或 `RELEASE_LANG=zh` 切换中文；`en` 可显式保持英文。
运行时文案统一调用 `msg <key> [参数...]`，业务层不判断语言。技术名词
（`Tag`、`Changelog`、`Release`、`GitHub`）保持英文，命令自身输出和注释不翻译。

```bash
./release.sh --help
./release.sh --lang zh --help
RELEASE_LANG=zh ./release.sh
```

发布任务是一条可恢复的链：

```text
Tag → Tag Push → Changelog Create → Changelog Commit → Changelog Push → Release → Build → Deploy Dev → Deploy Main
```

调度器不按任务名写分支；入口统一调用 `release_action_<id>`。数据源已有
结果的步骤会直接标记 done，因此中断后重跑会从第一个未完成步骤继续。
Build 会清理 `out/` 并执行 `pnpm run build`；Deploy Dev 和 Deploy Main 分别
部署到 `dev` 与 `main` 分支，在调用 Wrangler 前先用
`pnpm exec wrangler whoami` 检查登录状态，未登录时提示先执行
`pnpm exec wrangler login`。
Tag 动作固定使用启动时确认的 `target_commit`；面板里的 `HEAD` 每轮重读，
因此 Changelog Commit 推进 HEAD 后展示不会停留在启动快照。

启动时入口会一次性显示并缓存“本地 Tag 版本、远端 Tag 版本、GitHub
Release 版本”。三行统一使用 `HASH @ 描述` 格式；Release 行明确标注 `Tag`
和 `Release Name`。列表只查询一次，后续状态判断和创建动作都复用缓存。
Draft Release 不计入“已发布”，完成判定还会确认远端 Tag 与
本地 Tag 指向同一个提交，避免同名但内容错误的 Tag 被误认为发布完成。
Changelog 完成判定同时检查 Markdown 和已存在/已跟踪的统计 SVG，避免
Markdown 已提交但统计图仍有未提交改动时被误判为完成。
发布中断后，HEAD 等于 Tag，或 Tag 之后只有该版本的 Markdown/SVG 变化时，
入口会继续补全同一版本；混入其它文件改动后才推断下一个版本。

## 任务 API

业务层只调用语义更新函数，不直接修改任务数组。状态是唯一真相，
图标、颜色和“等待 N”都由任务 UI 推导。

```bash
task_define build "Build" "构建项目" prepare
task_pending_or_wait build "待构建"   # 有依赖时显示“等待 N”
task_done build "已构建" ".demo/build"
task_unknown build "查询失败"         # 确定失败和无法确认分开表达
task_failed build "构建失败，可重试"
task_skip build "已跳过"
```

依赖可以省略、写成单个参数，或多个独立参数。依赖发生变化时只改
`task_define` 尾部，不需要改业务执行循环：

```bash
task_define lint "Lint" "检查代码"             # 无依赖
task_define build "Build" "构建" prepare       # 单依赖
task_define test "Test" "测试" build lint      # 多依赖
```

状态规则：

- `done` 才表示依赖已满足。
- `pending` 和 `failed` 会被 `task_next_runnable` 选中；`failed` 可重试。
- `blocked` 表示仍在等待依赖，刷新后才会继续。
- `warning` / `unknown` 表示需要人工处理或查询失败，不满足依赖，也不会
  被自动执行，避免在状态不明时继续产生副作用。
- `skipped` 不满足依赖，下游会由 `task_cascade_all_skipped_deps` 级联跳过。

数据源刷新仍确认任务需要执行时会保留 `failed` 和失败原因；只有外部状态
真正完成或无法确认时才覆盖它，避免失败提示在下一轮静默消失。

常用函数：

- 定义与重置：`task_reset`、`task_define`、`task_panel`。
- 状态更新：`task_pending`、`task_done`、`task_unknown`、`task_warning`、
  `task_failed`、`task_running`、`task_skip`。
- 依赖：`task_wait`、`task_pending_or_wait`、`task_deps_done`、
  `task_cascade_all_skipped_deps`、`task_next_runnable`、`task_all_done`、
  `task_all_done_or_skipped`。
- 交互与执行：`task_prompt`、`task_invoke`、`task_begin`、`task_exec`、
  `task_finish_ok`、`task_finish_fail`。

每个函数前的注释都写明用途、参数和返回码。

`task_exec` 内部复用 `task_begin` 启动转圈，成功后保持 running，由调用方
调用 `task_finish_ok`；失败则自动写入 failed。这样外部命令和纯 Bash 业务
共用同一条生命周期路径。

通用任务框架默认保留 failed 以便重试；发布入口的 CLI `-y/--yes` 是例外：
它自动采用推荐版本，并在任务失败后立即停止，不进入自动重试。

设置 `TASK_ERROR_LOG` 后，`task_exec` 失败时会把完整 stderr 保存到该文件；
发布入口默认保存为 `.git/release-simple-error.log`。多行错误也会登记为
界面日志行，避免下一次顶栏刷新时被覆盖。

## 演示

独立演示位于 `../demo.sh`：

```bash
./demo.sh
./demo.sh --yes
./demo.sh --lang en --yes
```

`demo.sh` 同时展示状态图例、模拟业务生命周期、非线性依赖图、UI 绘制与编排，
并可独立验证中英文任务界面。
