---

title: Markdown 示例文档
description: 一篇不依赖 MDX 组件的纯 Markdown 博客示例。
date: 2026-12-10
tags: [Markdown, 示例]
authors: [cloudnative]
---

这是一篇纯 Markdown 示例，用来验证 `content/blog` 中的 `.md` 文件可以像 `.mdx` 一样参与列表、标签和文章页渲染。

## 这个示例验证什么

### 纯 Markdown 可以进入博客

文件放在 `content/blog/markdown-example.md`，访问路径就是 `/blog/markdown-example`。英文版本使用 `markdown-example.en.md`。

#### 文件命名

- 默认语言使用基础文件名
- 英文版本在扩展名前添加 `.en`
- 文件重命名会直接改变文章 URL

### 多级标题会生成目录

二级、三级和四级标题都会进入右侧 TOC。标题较多时，目录区域可以独立滚动。

#### 四级标题

这个标题用于确认四级目录能够显示。

### 标准 Markdown 语法可用

包括列表、表格、代码块、引用和链接。

## 常用语法

### 强调与列表

普通文本、**粗体**、_斜体_、`行内代码`。

1. 创建 Markdown 文件
2. 填写 frontmatter
3. 运行检查并提交

- 支持无序列表
- 支持有序列表
- 支持行内代码

### 表格

| 字段          | 是否必填 | 说明           |
| ------------- | -------- | -------------- |
| `title`       | 是       | 文章标题       |
| `description` | 否       | 列表和文章摘要 |
| `date`        | 否       | 发布时间       |
| `tags`        | 否       | 标签数组       |

### 代码块

```bash
pnpm dev
pnpm types:check
pnpm build
```

### 引用

> 纯 Markdown 适合内容为主的文章，需要自定义组件时再使用 `.mdx`。

### 链接

可以链接到文档首页：[文档](../docs/)。

也可以链接到另一篇博客：[Kubernetes 排障示例](./kubernetes-restart-debugging.mdx)。

## Frontmatter

### 必填字段

```yaml
---
title: Markdown 示例文档
---
```

### 可选字段

```yaml
---
description: 一篇纯 Markdown 示例。
date: 2026-12-10
tags: [Markdown, 示例]
authors: [cloudnative]
---
```

## 发布流程

### 本地开发

```bash
pnpm dev
```

### 检查

```bash
pnpm lint
pnpm types:check
pnpm build
```

## 相关阅读

- [如何添加一篇博客文章](./writing-blog-posts.mdx)
- [Kubernetes 反复重启排障记录](./kubernetes-restart-debugging.mdx)
