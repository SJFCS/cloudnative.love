---
title: Markdown Example Post
description: A plain Markdown blog example that does not depend on MDX components.
date: 2026-12-10
tags: [Markdown, Example]
authors:
  - name: CloudNative Love
---

This is a plain Markdown example that verifies `.md` files in `content/blog` can participate in the blog list, tags, and article rendering just like `.mdx` files.

## What this example verifies

### Plain Markdown works in the blog

The file lives at `content/blog/markdown-example.en.md`, and the English URL is `/en/blog/markdown-example`.

#### File naming

- Use the base filename for the default language
- Add `.en` before the extension for English
- Renaming the file changes the article URL

### Multi-level headings build the TOC

Level-two, level-three, and level-four headings all appear in the table of contents. A long table of contents can scroll independently.

#### Level-four heading

This heading confirms that fourth-level entries are displayed.

### Standard Markdown syntax works

Lists, tables, code blocks, blockquotes, and links are all supported.

## Common syntax

### Emphasis and lists

Plain text, **bold**, _italic_, and `inline code`.

1. Create a Markdown file
2. Add frontmatter
3. Run checks and commit

- Unordered list
- Ordered list
- Inline code

### Tables

| Field         | Required | Description              |
| ------------- | -------- | ------------------------ |
| `title`       | Yes      | Post title               |
| `description` | No       | List and article summary |
| `date`        | No       | Publish date             |
| `tags`        | No       | Tag list                 |

### Code blocks

```bash
pnpm dev
pnpm types:check
pnpm build
```

### Blockquotes

> Plain Markdown is a good fit for content-first posts. Use `.mdx` when custom components are needed.

### Links

Link to the documentation home: [documentation](../docs/).

Link to another blog post: [Kubernetes troubleshooting example](./kubernetes-restart-debugging.mdx).

## Frontmatter

### Required fields

```yaml
---
title: Markdown Example Post
---
```

### Optional fields

```yaml
---
description: A plain Markdown example.
date: 2026-12-10
tags: [Markdown, Example]
authors:
  - name: CloudNative Love
---
```

## Publishing flow

### Local development

```bash
pnpm dev
```

### Checks

```bash
pnpm lint
pnpm types:check
pnpm build
```

## Related reading

- [How to add a blog post](./writing-blog-posts.mdx)
- [A long Kubernetes restart troubleshooting walkthrough](./kubernetes-restart-debugging.mdx)
