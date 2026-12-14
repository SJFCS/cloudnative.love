# czg 与 commitlint

## 分层

提交逻辑按职责拆分，业务规则只维护一份：

| 层           | 位置                                                                                                             | 职责                                                 |
| ------------ | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Policy       | `.report-foundry/commit/policy.cjs`                                                                              | types、emoji、scopes、Issue 前缀、路径规则、AI 策略  |
| Core         | `.report-foundry/commit/core/context.cjs`、`.report-foundry/commit/core/resolver.cjs`                            | 读取 staged 文件、路径匹配、scope 合并、默认值       |
| Workflow     | `.report-foundry/commit/core/workflow.cjs`                                                                       | 环境变量输入、AI 优先级、失败回退、统一上下文        |
| Adapter      | `.commitlintrc.cjs`、`.report-foundry/commit/adapters/czg.cjs`、`.report-foundry/commit/adapters/commitlint.cjs` | 转换 cz-git 配置并执行 commitlint 校验               |
| Presentation | `.report-foundry/commit/core/message.cjs`、`.report-foundry/commit/core/spinner.cjs`                             | 组合最终提交消息、输出终端状态                       |
| Entry        | `.report-foundry/commit/cli/prepare-commit-msg.sh`、`.report-foundry/commit/cli/commit.cjs`                      | Git 钩子衔接、Bitwarden 凭据、生成 AI 摘要、启动 czg |
| Helper       | `.report-foundry/commit/cli/issue-github-czg.sh`                                                                 | 从 GitHub 选择 Issue 并写入 `CZG_ISSUES`             |

`.report-foundry/commit/cli/prepare-commit-msg.sh` 负责 Git 钩子衔接和读取 Bitwarden Key，
`.report-foundry/commit/cli/commit.cjs` 负责 AI 摘要与 czg 交互。

### 目录结构

```text
.report-foundry/commit/
├── README.md
├── policy.cjs
├── ai/
│   ├── client.cjs
│   ├── parser.cjs
│   └── prompt.cjs
├── core/
│   ├── context.cjs
│   ├── debug.cjs
│   ├── message.cjs
│   ├── resolver.cjs
│   ├── spinner.cjs
│   ├── type-selection.cjs
│   └── workflow.cjs
├── adapters/
│   ├── commitlint.cjs
│   └── czg.cjs
├── cli/
│   ├── commit.cjs
│   ├── issue-github-czg.sh
│   ├── prepare-commit-msg.sh
│   └── type-picker.cjs
└── tests/
    ├── ai/
    ├── core/
    ├── commitlint.test.cjs
    └── workflow.test.cjs
```

## 统一上下文

规则解析和 AI 生成都消费同一个对象：

```js
{
  staged: { files: [], diff: '' },
  rule: {
    matched: [],
    type: '',
    scope: [],
    subject: '',
    breaking: undefined
  },
  commit: {
    type: '',
    scope: '',
    subject: '',
    body: '',
    breaking: undefined,
    footer: ''
  },
  interaction: {
    typeInteractive: false,
    typeMode: 'matched',
    skip: [],
    candidates: {
      type: [],
      scope: [],
      scopeByType: {}
    },
    warnings: []
  }
}
```

AI 子进程通过单一 `CZG_COMMIT_CONTEXT` 环境变量把最终上下文交给 czg。用户覆盖仍使用
稳定、可读的 `CZG_*` 变量，但内部模块不再靠多个变量互相猜测状态。

## AI 输入与输出

Prompt 同时包含完整的暂存文件概览和按文件抽样后的 diff 证据。大改动不会只保留 diff
开头，模型能看到每个文件的状态、增删行数以及一段代表性内容；超出 `policy.ai.diffLimit`
时会明确标注截断范围，避免把局部片段误当成完整变更。

AI 只负责返回 `type`、`scope`、单行 `subject` 和 2–4 条 `body` 要点。`subject` 禁止
自带 type/scope 前缀或 gitmoji；最终 emoji 由格式化层补入主 emoji，subject 已带合法
emoji 时保留原值。解析器也会兜底移除模型误加的 emoji。`body` 要求按能力/影响分组，
不逐文件罗列，也不臆测测试、构建或运行时行为。

## 修改规则

- 类型、emoji、默认 scope、Issue 前缀：`.report-foundry/commit/policy.cjs`
- 暂存路径自动填充：`.report-foundry/commit/policy.cjs` 的 `pathRules.rules`
- 路径匹配或 scope 合并：`.report-foundry/commit/core/resolver.cjs`
- AI Prompt：`.report-foundry/commit/ai/prompt.cjs`
- AI 返回校验：`.report-foundry/commit/ai/parser.cjs`
- AI、规则和用户覆盖的优先级：`.report-foundry/commit/core/workflow.cjs`
- czg 提示文案或 commitlint rules：`.report-foundry/commit/adapters/czg.cjs`、`.report-foundry/commit/adapters/commitlint.cjs`

路径规则字段：

- `files`：glob 字符串或数组，`!` 前缀表示排除。
- 规则匹配：任意一个暂存文件命中 `files` 且未被 `!` 排除，该规则就算命中，并参与
  type 和 scope 解析。
- `type` / `scope`：自动填入并跳过对应问题。
- `scope` 可以使用 `defaultScopeOverrides` 之外的自定义值；该映射只是默认菜单，
  不是强制白名单。
- `markBreaking`：同 type 的所有显式值一致时自动回答；同时出现 `true/false` 时恢复询问。
  `true` 默认保留破坏性说明问题，除非所有声明 `true` 的规则都跳过 `breaking`。
- `defaultSubject`：描述输入框预置值。
- `skip`：同 type 规则取并集；但 `markBreaking: false` 会同时跳过两个 breaking 问题。
- `typeMode`：`matched` 仅在多个不同 type 同时命中时询问并只显示命中 type；
  `all` 在同一冲突场景下显示完整类型列表。两者都不会让单 type 变成手动选择；
  显式 `CZG_TYPE` 仍然优先，`CZG_AI_MANUAL_TYPE=1` 可强制重新选择。
- `scopeMode`：`candidates`、`first` 或 `join`。多条同 type 规则都提供 scope 时生效；
  `first` 取第一个，`join` 自动合并，`candidates` 恢复 scope 问题并由用户选择。
- 多个不同 `type` 的规则同时命中时，第一阶段不采用任何 type 专属的 breaking/subject/scope
  默认值。最终 type 确定后会重新解析该 type 下的全部规则，因此 AI type 优先、显式
  `CZG_TYPE` 和普通唯一 type 都能得到正确的 breaking/footer 状态。
- 如果最终 type 仍需用户选择，则不会猜 breaking/footer 默认值，相关问题上交人工确认。
- `CZG_AI_MANUAL_TYPE=1` 会在 AI 和 czg 之前绘制紧凑型 type 选择器，只展示路径规则
  命中的 type。设置 `CZG_DEBUG=1` 后才额外展示规则名、scope、breaking 行为和文件依据。
  选中后会写入 `CZG_TYPE` 并重新解析规则，然后才请求 AI 和启动 czg。
- 自动 AI 模式只会在路径规则命中的 type 中分类；只有完全没有规则命中时，AI 才会看到
  完整 `policy.types`。
- 最终提交还会经过 policy 校验：scope 不能是其他 type 已占用的值，subject 必须以
  当前 type 的某个合法 gitmoji 开头，且标题长度不能超过 `policy.ai.subjectLimit`。
  自定义 scope 仍然允许，只要它没有被其他 type 的默认菜单或路径规则占用。

排除规则的完整示例：

```js
{
  name: "frontend",
  files: ["src/**", "!src/generated/**"],
  type: "feat",
  scope: "ui"
}
```

只要存在一个暂存文件命中 `src/**` 且不在 `src/generated/**`，规则就命中。仅暂存
`src/generated/**` 下的文件不会命中；同时暂存普通源码和生成文件时仍然命中。

## czg 静态配置限制

czg 在启动时只接收一份静态 prompt 配置。resolver 可以在启动前按 type 计算出多套值，
但 czg 原生只支持部分配置按 type 隔离，不能把所有交互状态都做成动态配置。

`commit.cjs` 已通过前置 type 阶段规避主要限制：正常 `git commit` 流程会先确定唯一
type，再按该 type 生成静态配置并启动 czg。下表描述的是 czg 自身的配置能力，主要影响
绕过 `commit.cjs` 直接运行 czg 或新增其他自定义菜单的场景。

| 配置                         | 能否按 type 隔离 | 实际行为                                                                   |
| ---------------------------- | ---------------- | -------------------------------------------------------------------------- |
| scope 候选（scopeOverrides） | 是               | 启动前生成 `scopeByType`；选中不同 type 时，czg 读取对应的 scope 菜单      |
| `defaultScope`               | 否               | 只有一个全局字符串；多 type 冲突时故意留空，避免选中错误 scope             |
| `skipQuestions`              | 否               | 只有一个扁平数组；一次 czg 进程只能应用一份跳过列表                        |
| breaking 跳过                | 否               | `breaking` / `markBreaking` 属于 `skipQuestions`，不能随所选 type 切换     |
| `defaultSubject` 等默认值    | 否               | subject、body、footer 的默认值都是全局单值，不是按 type 索引               |
| `defaultType`                | 否               | 只是 type 菜单的初始高亮值；`typeInteractive: true` 时最终仍取决于用户选择 |

具体约束：

- 多 type 冲突时，scope 候选项会按 type 分组，例如：

  ```text
  docs → ["docs"]
  fix  → ["api", "ui"]
  ```

  这是启动前生成的静态映射，不是运行中重新匹配路径规则。czg 启动后只是根据当前选中
  的 type 取对应 key。

- `defaultScope` 不能按 type 分别设置。如果多 type 时预选 `docs`，用户随后改选 `fix`
  就会残留错误的 scope。因此 `typeInteractive: true` 时 resolver 会清空默认 scope，
  只保留按 type 隔离的候选菜单。

- `skipQuestions` 也不能按 type 分配多份。内部可以按 type 分别计算 skip，但最终传给
  czg 的只有一个数组。多 type 冲突时无法预知用户最终选择，因此不能可靠地对某个 type
  跳过 breaking/footer；这些问题上交人工确认。

- 如果绕过 `commit.cjs`，直接在 czg 菜单中改选另一个 type，scope 菜单可以变化，因为
  czg 支持 `scopeOverrides[type]`；但 `skipQuestions`、`defaultScope`、subject 和 footer
  默认值不会重新计算。

需要让某个 type 的规则稳定生效时，应在启动 czg 前确定 type：

```bash
# 明确固定 type，启动前按 docs 规则重新解析 skip/breaking/scope
CZG_TYPE=docs git commit

# 同时固定 type 和 scope
CZG_TYPE=docs CZG_SCOPE=docs git commit
```

`CZG_AI_MANUAL_TYPE=1` 会自动启动前置 type 选择器；它会先把结果写入 `CZG_TYPE`，因此
同时设置 `CZG_AI_TYPE_PRIORITY=ai` 时，AI type 优先级不参与最终 type 决策。关闭手动 type
后，`CZG_AI_TYPE_PRIORITY=ai` 才会让 AI 在路径命中的 type 中选择。两者都会在请求 AI
和启动 czg 前重新解析规则，因此不需要在 czg 内实现动态 `skipQuestions`。

## 常用覆盖

```bash
CZG_TYPE=docs CZG_SCOPE=api git commit
CZG_SUBJECT="更新文档" CZG_BODY="补充详细说明" git commit
CZG_MARK_BREAKING=1 git commit
CZG_NO_RULES=1 git commit
CZG_SCOPE_MODE=first git commit
CZG_TYPE_MODE=all git commit

CZG_NO_SPINNER=1 git commit
```

当前 `.lefthook.yaml` profile 设置 `CZG_NO_AI=1`，因此 `git commit` 不请求 AI；它同时
设置 `CZG_AI_MANUAL_TYPE=1`、`CZG_AI_MANUAL_SCOPE=1`、`CZG_AI_BILINGUAL=1` 和
`CZG_DEBUG=1`。`CZG_AI_TYPE_PRIORITY=ai`、`CZG_AI_SCOPE_PRIORITY=ai` 和语言模式虽然仍在
`env` 中，但 AI 被禁用时不会生效。直接运行 `commit.cjs` 时可按需覆盖这些策略：

```bash
# 规则优先、中文、手动选择 type/scope
CZG_AI_TYPE_PRIORITY=rule CZG_AI_SCOPE_PRIORITY=rule \
  CZG_AI_BILINGUAL=1 CZG_AI_MANUAL_TYPE=1 CZG_AI_MANUAL_SCOPE=1 \
  node .report-foundry/commit/cli/commit.cjs
```

通过 `git commit` 提交时，LeFthook 命令中的环境变量会覆盖调用 shell 的同名变量；如需改回
规则优先、切换语言或手动选择 type/scope，应修改 `.lefthook.yaml` 中 `prepare-commit-msg`
的 `env` 配置。

等待动画只在 TTY 中启用；重定向、CI 或设置 `CZG_NO_SPINNER=1` 时自动输出普通文字。

## 多个 emoji

`policy.types[].emoji` 支持字符串或数组。数组第一项是菜单和自动补全使用的主 emoji，
其余项是 subject 校验时可接受的替代值。例如：

```js
{
  value: "chore",
  name: "🔧 chore:    琐碎操作，杂项维护",
  emoji: ["🔧", "🎉"],
}
```

以下两种 subject 都合法，且不会再被自动重复补 emoji：

```text
chore(version): 🔧 bump to v0.1.1
chore(version): 🎉 bump to v0.1.1
```

查看当前暂存区解析结果：

```bash
node .commitlintrc.cjs
```

当前 profile 已设置 `CZG_DEBUG=1`，直接运行 `git commit` 即可查看 czg 启动前的规则命中
与最终上下文：

```bash
git commit
```

如果 profile 改回紧凑模式，可用
`CZG_DEBUG=1 node .report-foundry/commit/cli/commit.cjs` 做一次性诊断。

调试输出写入 stderr，包含每条规则命中和排除的文件、纯规则结果、AI/环境变量覆盖后的
最终值、交互 skip 以及实际 `czgPrompt.skipQuestions`。输出不会包含 diff、AI Key、
Bitwarden 会话或完整内部上下文。

运行测试：

```bash
node --test .report-foundry/commit/tests
```
