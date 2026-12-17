---
title: Markdown Frontmatter 示例文章
description: auto
date: 2026-12-10
tags: [Fumadocs, Blog]
pin: 1
# authors:
#   - name: CloudNative Love
#     title: Maintainer
#     url: https://cloudnative.love
#     image: https://github.com/SJFCS.png
---

这是一篇可以直接复制的博客 frontmatter 示例。它没有使用 `meta.json`，日期、标签、作者和摘要都写在文件顶部。

完整字段表和作用域见 [Frontmatter 字段与作用域](../docs/guide/frontmatter/docusaurus-frontmatter.mdx)。

## Frontmatter

```yaml
---
title: Markdown 示例文章
description: auto
date: 2026-12-10
tags: [Docusaurus, Fumadocs, Migration]
pin: 1
authors:
  - name: CloudNative Love
---
```

## 字段说明

| 字段                     | 说明                                         |
| ------------------------ | -------------------------------------------- |
| `title`                  | 文章标题，也是文章页和卡片的标题             |
| `description`            | `auto` 自动截取首个 `##` 前的正文            |
| `hide_table_of_contents` | 隐藏 TOC                                     |
| `date`                   | 发布日期，博客按它从新到旧排序               |
| `tags`                   | 标签数组，每个标签会自动生成标签页           |
| `pin`                    | 博客置顶优先级；数字越小越靠前               |
| `image`                  | 作者对象里的头像地址                         |
| `authors`                | 作者对象数组；只写 `name` 时自动补全作者资料 |

## 作者写法

推荐在作者对象中只写 `name` 字段，`content/authors.yaml` 中的职位、头像和链接会自动补全：

```yaml
authors:
  - name: CloudNative Love
  - name: DeepSeek
```

也可以直接写成完整对象，适合从 Docusaurus 迁移或为单篇文章覆盖作者信息：

```yaml
authors:
  - name: CloudNative Love
    title: Maintainer
    url: https://cloudnative.love
    image: https://github.com/SJFCS.png
```

## 摘要行为

本页使用 `description: auto`，所以博客列表、文章头部和 SEO description 会自动使用第一个 `##` 前的正文。

不设置 `description` 时没有摘要；设置其他字符串时会原样使用。自动摘要最长保留 160 个字符，不会截断正文。
