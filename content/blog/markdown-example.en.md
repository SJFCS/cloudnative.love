---
title: Markdown Frontmatter Example Post
description: auto
date: 2026-12-10
tags: [Fumadocs, Blog]
# authors:
#   - name: CloudNative Love
#     title: Maintainer
#     url: https://cloudnative.love
#     image: https://github.com/SJFCS.png
---

This is a copyable blog frontmatter example. It does not use `meta.json`; the date, tags, author, and summary all live at the top of the file.

See [Frontmatter fields and scopes](../docs/guide/frontmatter.mdx) for the complete field and scope reference.

## Frontmatter

```yaml
---
title: Markdown Example Post
description: auto
date: 2026-12-10
tags: [Docusaurus, Fumadocs, Migration]
pin: 1
authors:
  - name: CloudNative Love
---
```

## Fields

| Field                    | Description                                        |
| ------------------------ | -------------------------------------------------- |
| `title`                  | Post title used by the page and blog cards         |
| `description`            | `auto` derives it from prose before the first `##` |
| `hide_table_of_contents` | Hide TOC                                           |
| `date`                   | Publish date, used to sort posts newest first      |
| `tags`                   | Tag list, each tag gets its own page               |
| `pin`                    | Blog pin priority; lower values come first         |
| `image`                  | Avatar URL in an author object                     |
| `authors`                | Author objects; `name` fills in YAML author data   |

## Authors

Use only the `name` field in each author object; title, avatar, and URL are filled from `content/authors.yaml`:

```yaml
authors:
  - name: CloudNative Love
  - name: DeepSeek
```

You can also write a full object directly, which is useful when migrating from Docusaurus or
overriding author details for one post:

```yaml
authors:
  - name: CloudNative Love
    title: Maintainer
    url: https://cloudnative.love
    image: https://github.com/SJFCS.png
```

## Summary behavior

This page uses `description: auto`, so the blog card, post header, and SEO description use the prose before the first `##`.

Leaving `description` unset produces no summary. Any other string is used as written. Auto summaries keep at most 160 characters and do not truncate the body.
