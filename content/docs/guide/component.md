---
title: Markdown 组件
description: 集中展示本站 Markdown 指令、代码块、文件树、卡片与终端录屏的写法
---

`remark-directive` 让 Markdown 直接书写提示框、折叠面板、标签页、卡片和终端录屏，不需要导入 React 组件；代码块使用普通围栏语法，文件树通过代码块属性触发。

## Callout

Callout（标注块）使用 `:::type[标题]` 容器指令书写，以 `:::` 结束；标题可以省略。

| 写法             | 用途                     |
| ---------------- | ------------------------ |
| `info`           | 一般信息                 |
| `warn`/`warning` | 风险或注意事项，两者等价 |
| `error`          | 错误状态                 |
| `success`        | 验证通过或任务完成       |
| `idea`           | 灵感或可选方案           |

::::tab[样式]{group=callout-demo default}

:::info[Info Callout]
标题可以省略，省略后只显示图标和正文。
:::

:::warn
`warn` 与 `warning` 等价，用于提醒风险。
:::

::::

::::tab[源码]{group=callout-demo}

```md
:::info[Info Callout]
标题可以省略，省略后只显示图标和正文。
:::

:::warn
`warn` 与 `warning` 等价，用于提醒风险。
:::
```

::::

## Accordion

连续写多个 `:::details[...]` 会自动合并为一个 `Accordions`。面板默认支持多开，正文支持普通 Markdown、代码块、Callout 和嵌套 Accordion。

- 标题写在 `[]` 中，也可以写 `{title="..."}`。
- `{defaultOpen}` 让面板默认展开。
- `{value=...}` 是面板内部 key，默认等于标题；只有标题重复或需要稳定 key 时才需要显式设置。
- `{id=...}` 是分组键：相邻且 id 相同的面板合并，id 变化时开启新的 `Accordions` 并自动留出间距。

::::tab[样式]{group=accordion-basic default}

:::details[安装后为什么看不到？]{defaultOpen}
因为 CLI 只复制源码，还需要注册或导入组件。
:::

:::details[需要重新构建吗？]
需要，MDX 会在构建时编译。
:::

:::details[如何排查缓存问题？]{id=cache}
清理构建缓存后重新运行开发服务器。
:::

::::

::::tab[源码]{group=accordion-basic}

```md
:::details[安装后为什么看不到？]{defaultOpen}
因为 CLI 只复制源码，还需要注册或导入组件。
:::

:::details[需要重新构建吗？]
需要，MDX 会在构建时编译。
:::

:::details[如何排查缓存问题？]{id=cache}
清理构建缓存后重新运行开发服务器。
:::
```

::::

面板正文可以包含富文本；嵌套其他指令时，外层容器使用比内部指令更多的冒号，下面示例依次为五、四、三层：

:::::tab[样式]{group=accordion-rich default}

::::details[正文支持什么？]
正文支持普通 Markdown、代码块和 Callout。

```ts
const answer = 42;
```

:::info[Callout]
提示框也可以放在 Accordion 正文里。
:::
::::

:::::

:::::tab[源码]{group=accordion-rich}

````md
::::details[正文支持什么？]
正文支持普通 Markdown、代码块和 Callout。

```ts
const answer = 42;
```

:::info[Callout]
提示框也可以放在 Accordion 正文里。
:::
::::
````

:::::

## Tabs

连续写多个 `:::tab` 会自动合并成一个 `Tabs`；相邻但 `group` 不同的 tab 会拆成多个组件。相同 `group` 的 Tabs 即使被正文隔开，也会同步当前选项。

- `[]` 是标签文本，也默认作为内部 `value`；可以用 `{group=... default value=...}` 配置分组、默认项和 value。
- 标签与 value 不一致或同组标签重复时，显式写 `value`，例如 `:::tab[使用 pnpm]{group=install value=pnpm}`。
- `default` 标记默认项，每组最多一个；不写时选择第一个。
- 正文包含其他指令时，外层 `tab` 使用四个冒号。

::::tab[样式]{group=tabs-basic default}

:::tab[pnpm]{group=install default}

```bash
pnpm install
```

:::

:::tab[npm]{group=install}

```bash
npm install
```

:::

::::

::::tab[源码]{group=tabs-basic}

````md
:::tab[pnpm]{group=install default}

```bash
pnpm install
```

:::

:::tab[npm]{group=install}

```bash
npm install
```

:::
````

::::

## Cards

### 自动卡片

在当前文档所在目录的一级页面和目录生成卡片：

::::tab[样式]{group=cards-auto default}

::cards

::::

::::tab[源码]{group=cards-auto}

```md
::cards
```

::::

`::cards` 只使用两个冒号，不接受参数，也不需要结束标记。它只列出当前目录的一级条目，不递归展开子目录，顺序和可见性与侧边栏一致；会自动跳过当前页和 `metaOnly` 页面，并使用页面的 `title`、`description` 和 `icon`。目录优先链接到自己的索引页，没有索引页时链接到第一个可访问的子页面。

### 自定义卡片

单张卡片使用 `::card[标题]{...}`，连续写多个会自动合并成一组；需要正文时使用 `:::card[标题]{...}` 包住内容并以 `:::` 结束。

| 参数          | 位置 | 说明                           |
| ------------- | ---- | ------------------------------ |
| 标题          | `[]` | 必填，也可以写 `{title="..."}` |
| `description` | `{}` | 卡片描述                       |
| `href`        | `{}` | 相对内容路径或外部链接         |
| `icon`        | `{}` | 完整 Iconify 图标 ID           |

::::tab[样式]{group=cards-custom default}

::card[Frontmatter 参考]{description="字段、作用域与目录配置" href="./frontmatter.mdx" icon="catppuccin:rocket"}
::card[Fumadocs 文档]{description="查看上游组件与布局说明" href="https://fumadocs.dev" icon="catppuccin:rocket"}

::::

::::tab[源码]{group=cards-custom}

```md
::card[Frontmatter 参考]{description="字段、作用域与目录配置" href="./frontmatter.mdx" icon="catppuccin:rocket"}
::card[Fumadocs 文档]{description="查看上游组件与布局说明" href="https://fumadocs.dev" icon="catppuccin:rocket"}
```

::::

## CodeBlock

全局默认值在 `content/config.yaml` 中配置：

```yaml title="config.yaml"
components:
  codeBlock:
    lineNumbers: false # 默认不显示行号
    showLanguage: true # 没有标题时显示语言图标和名称
    noHeader: false # 全局隐藏标题栏
```

单个代码块可覆盖的常用属性：

- `title="..."`：显示标题栏；有标题时不再显示语言名称。
- `lineNumbers` / `lineNumbers=false`：开启或关闭行号；`lineNumbers=5` 可从第 5 行开始编号。
- `noHeader`：隐藏整个标题栏，复制按钮改为悬浮在右上角。
- `noCopy`：隐藏复制按钮。

### 行号

::::tab[样式]{group=codeblock-line-numbers default}

```bash title="安装依赖" lineNumbers
pnpm add fumadocs-core fumadocs-ui
```

```bash title="安装依赖" lineNumbers=false
pnpm add fumadocs-core fumadocs-ui
```

::::

::::tab[源码]{group=codeblock-line-numbers}

````md
```bash title="安装依赖" lineNumbers
pnpm add fumadocs-core fumadocs-ui
```

```bash title="安装依赖" lineNumbers=false
pnpm add fumadocs-core fumadocs-ui
```
````

::::

### 高亮行

使用注释中的 `[!code highlight]` 标记；独立一行的高亮标记作用于下一行，`:3` 作用于接下来 3 行，标记行本身不显示。注释符号跟随语言，例如 JS/TS/Go 用 `//`，YAML/Python/Bash 用 `#`：

```ts title="example.ts"
// [!code highlight]
const answer = 42;

// [!code highlight:3]
const first = 1;
const second = 2;
const third = 3;
```

默认还支持 Shiki 的 `[!code focus]`、diff（`[!code ++]` / `[!code --]`）和 `[!code word:term]` 标记。

### 关闭标题栏与复制

```bash title="隐藏标题栏" noHeader noCopy
pnpm dev
```

`showLanguage` 是全局配置，只在代码块没有 `title` 时生效。Tabs 中的代码块同样可以使用 `noHeader` 关闭标题栏。

## File Explorer

连续、紧邻且带 `file` 或 `ref` 属性的代码块会自动合并成一个左侧文件树、右侧代码预览的 File Explorer。文件树可以整体收起，收起后变成单行文件切换器。

### 全局配置

```yaml title="config.yaml"
components:
  fileExplorer:
    sidebarOpen: true
```

单个 explorer 可以用 `sidebarOpen=true` 或 `sidebarOpen=false` 覆盖，写在同组任意代码块上都可以，但同组内不能出现冲突值。

### 属性

| 属性          | 说明                                                   |
| ------------- | ------------------------------------------------------ |
| `file`        | 文件路径，同时作为文件树节点和预览选择项               |
| `ref`         | 引用仓库中的真实文件或目录；省略 `file` 时使用引用路径 |
| `group`       | 分组名；连续代码块中相同 `group` 合并，不同值拆成多组  |
| `default`     | 默认选中的文件，每组最多一个                           |
| `title`       | 预览标题，显示为 `路径 · 标题`                         |
| `noHeader`    | 隐藏整个预览标题栏，复制按钮改为悬浮显示               |
| `sidebarOpen` | 侧栏默认展开或折叠，写 `true` / `false`                |

同一组内路径不能重复、不能出现多个 `default`，也不能有冲突的 `sidebarOpen`；这些情况、引用不存在或目录为空都会在编译时报错。没有 `default` 时选中第一个文件。

### 手动编写文件

::::tab[样式]{group=file-explorer-manual default}

```ts file="src/index.ts" group=demo default title="入口文件"
import { add } from "./utils/math";

console.log(add(1, 2));
```

```ts file="src/utils/math.ts" group=demo title="数学工具"
export function add(a: number, b: number) {
  return a + b;
}
```

::::

::::tab[源码]{group=file-explorer-manual}

````md
```ts file="src/index.ts" group=demo default title="入口文件"
import { add } from "./utils/math";

console.log(add(1, 2));
```

```ts file="src/utils/math.ts" group=demo title="数学工具"
export function add(a: number, b: number) {
  return a + b;
}
```
````

::::

### 引用真实文件或目录

`ref` 相对于当前 MDX 文件解析。引用目录时会递归读取文本文件，忽略隐藏文件和 `.git`、`.next`、`.turbo`、`build`、`dist`、`node_modules`、`out` 等目录；无法识别的二进制文件会被跳过。语言优先按扩展名推断，无法识别时才使用围栏声明的语言。

示例目录位于 `content/assets/examples/file-explorer`，不会成为文档路由：

::::tab[样式]{group=file-explorer-ref default}

```bash ref="../../assets/examples/file-explorer"

```

::::

::::tab[源码]{group=file-explorer-ref}

````md
```bash ref="../../assets/examples/file-explorer"

```
````

::::

也可以同时放入单个真实文件和目录，并用 `file` 指定展示路径；`sidebarOpen=false` 会默认收起侧栏：

::::tab[样式]{group=file-explorer-more default}

```tsx file="components/file-explorer/context.ts" group=more default title="上下文" ref="../../../components/file-explorer/context.ts" sidebarOpen=false

```

```tsx group=more ref="../../../lib/frontmatter"

```

::::

::::tab[源码]{group=file-explorer-more}

````md
```tsx file="components/file-explorer/context.ts" group=more default title="上下文" ref="../../../components/file-explorer/context.ts" sidebarOpen=false

```

```tsx group=more ref="../../../lib/frontmatter"

```
````

::::

File Explorer 里的代码块不再继承全局 `codeBlock.*` 配置，避免和外层标题栏重复；单独代码块上的 `lineNumbers`、`lineNumbers=false` 仍然有效。使用 `noHeader` 时预览不显示路径和标题，复制按钮悬浮在右上角。

## 终端录屏

`::terminal` 是 `AsciinemaPlayer` 的语法糖：方括号内是 `aria-label`，花括号内直接写播放器参数。编译时会自动解析 asciicast v2/v3 中的命令，在播放器下方按时间列出，点击任意一行即可跳转到对应时间：

::terminal[终端录屏]{src=../../assets/casts/demo.cast}

也可以用容器语法手动提供命令列表（`src` 仍然必填）：

```md
:::terminal[终端录屏]{src=../../assets/casts/demo.cast}

- `0:00` `pnpm install` 安装依赖
- `0:03` `pnpm dev` 启动开发服务器
  :::
```

### 全局配置与参数覆盖

全局默认值在 `content/config.yaml` 的 `components.terminal` 中配置：

```yaml title="config.yaml"
components:
  terminal:
    autoPlay: false
    collapsed: false
    loop: false
    maxLines: 6
    fit: width
    theme: auto
    terminalFontSize: medium
```

- `autoPlay`：录屏进入视口后是否自动播放。
- `collapsed`：命令列表是否默认收起。
- `loop`：`false` 只播放一次；`true` 立即循环；填数字按对应秒数间隔循环。
- `maxLines`：命令列表最多显示的行数，超出后内部滚动。
- `fit`：播放器适配方式，支持 `width`、`height`、`both`、`none`，或 `false` 关闭。
- `theme`：`auto` 跟随站点主题；也可以填 `asciinema-player` 主题名或主题文件 URL。
- `terminalFontSize`：终端字号，支持 `small`、`medium`、`big`、数字（按 px 处理）或 CSS 尺寸（如 `14px`）；仅在 `fit` 为 `none` 或 `false` 时生效。

指令中的同名参数会覆盖全局值，例如 `::terminal[演示]{src=../../assets/casts/demo.cast collapsed maxLines=3 theme=asciinema}`；布尔和数字参数会按播放器需要的类型转换。

`.cast` 文件放在 `content/assets/casts/` 后，通过相对当前 MDX 的路径引用，例如 `../../assets/casts/demo.cast`；也可以使用 `public/` 下的根路径或绝对 URL。支持 `autoPlay`、`loop`、`speed`、`poster`、`startAt`、`terminalFontSize` 等 `asciinema-player` 参数。
