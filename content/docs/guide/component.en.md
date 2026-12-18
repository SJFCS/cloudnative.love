---
title: Markdown components
description: Reference for this site's Markdown directives, code blocks, file trees, cards, and terminal recordings
---

`remark-directive` lets Markdown authors write callouts, accordions, tabs, cards, and terminal
recordings without importing React components; code blocks use normal fenced syntax, and file
trees are triggered by code block attributes.

## Callout

Callouts use the `:::type[Title]` container directive and close with `:::`; the title is optional.

| Syntax           | Purpose                                                 |
| ---------------- | ------------------------------------------------------- |
| `info`           | General information                                     |
| `warn`/`warning` | Risks or notes to pay attention to; both are equivalent |
| `error`          | Error state                                             |
| `success`        | Verification passed or task completed                   |
| `idea`           | Inspiration or optional approach                        |

::::tab[Style]{group=callout-demo default}

:::info[Info Callout]
The title is optional; when omitted, only the icon and body are shown.
:::

:::warn
`warn` is equivalent to `warning` and highlights a risk.
:::

::::

::::tab[Source]{group=callout-demo}

```md
:::info[Info Callout]
The title is optional; when omitted, only the icon and body are shown.
:::

:::warn
`warn` is equivalent to `warning` and highlights a risk.
:::
```

::::

## Accordion

Consecutive `:::details[...]` directives are automatically merged into one `Accordions` component.
Panels allow multiple items open by default, and their bodies support regular Markdown, code blocks,
callouts, and nested accordions.

- Write the title in `[]`, or use `{title="..."}`.
- `{defaultOpen}` expands the panel by default.
- `{value=...}` is the panel's internal key and defaults to the title; set it explicitly only when titles are duplicated or you need a stable key.
- `{id=...}` is the group key: adjacent panels with the same id merge; when the id changes, a new `Accordions` group starts with automatic spacing.

::::tab[Style]{group=accordion-basic default}

:::details[Why don't I see it after installing?]{defaultOpen}
Because the CLI only copies source files; you still need to register or import the component.
:::

:::details[Do I need to rebuild?]
Yes; MDX is compiled at build time.
:::

:::details[How do I troubleshoot cache issues?]{id=cache}
Clear the build cache and restart the development server.
:::

::::

::::tab[Source]{group=accordion-basic}

```md
:::details[Why don't I see it after installing?]{defaultOpen}
Because the CLI only copies source files; you still need to register or import the component.
:::

:::details[Do I need to rebuild?]
Yes; MDX is compiled at build time.
:::

:::details[How do I troubleshoot cache issues?]{id=cache}
Clear the build cache and restart the development server.
:::
```

::::

Panel bodies can contain rich content; when nesting other directives, the outer container uses
more colons than the directives inside it. The example below uses five, four, and three colons:

:::::tab[Style]{group=accordion-rich default}

::::details[What does the body support?]
The body supports regular Markdown, code blocks, and callouts.

```ts
const answer = 42;
```

:::info[Callout]
Callouts can also appear inside an accordion body.
:::
::::

:::::

:::::tab[Source]{group=accordion-rich}

````md
::::details[What does the body support?]
The body supports regular Markdown, code blocks, and callouts.

```ts
const answer = 42;
```

:::info[Callout]
Callouts can also appear inside an accordion body.
:::
::::
````

:::::

## Tabs

Consecutive `:::tab` directives are automatically merged into one `Tabs` component; adjacent tabs
with different `group` values split into separate components. Tabs in the same `group` stay
synchronized even when separated by body content.

- `[]` is the tab label and also serves as the internal `value` by default; use `{group=... default value=...}` to configure the group, default tab, and value.
- When the label differs from the value, or labels within a group are duplicated, set `value` explicitly, for example `:::tab[Use pnpm]{group=install value=pnpm}`.
- `default` marks the default tab, at most one per group; when omitted, the first tab is selected.
- When the body contains other directives, use four colons on the outer `tab`.

::::tab[Style]{group=tabs-basic default}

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

::::tab[Source]{group=tabs-basic}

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

### Automatic cards

Generate cards for first-level pages and folders in the current document's directory:

::::tab[Style]{group=cards-auto default}

::cards

::::

::::tab[Source]{group=cards-auto}

```md
::cards
```

::::

`::cards` uses two colons only, accepts no parameters, and does not need a closing marker. It only
lists first-level entries in the current directory without recursing into subdirectories; ordering
and visibility match the sidebar. It automatically skips the current page and `metaOnly` pages,
and uses each page's `title`, `description`, and `icon`. A folder links to its own index page first,
or to its first accessible child page when there is no index page.

### Custom cards

Use `::card[Title]{...}` for a single card; consecutive cards are merged into one group
automatically. When a card needs body content, wrap the content with `:::card[Title]{...}` and
close it with `:::`.

| Parameter     | Position | Description                                 |
| ------------- | -------- | ------------------------------------------- |
| Title         | `[]`     | Required; `{title="..."}` is also supported |
| `description` | `{}`     | Card description                            |
| `href`        | `{}`     | Relative content path or external link      |
| `icon`        | `{}`     | Full Iconify icon ID                        |

::::tab[Style]{group=cards-custom default}

::card[Frontmatter reference]{description="Fields, scopes, and folder configuration" href="./frontmatter.mdx" icon="catppuccin:rocket"}
::card[Fumadocs documentation]{description="Read the upstream component and layout reference" href="https://fumadocs.dev" icon="catppuccin:rocket"}

::::

::::tab[Source]{group=cards-custom}

```md
::card[Frontmatter reference]{description="Fields, scopes, and folder configuration" href="./frontmatter.mdx" icon="catppuccin:rocket"}
::card[Fumadocs documentation]{description="Read the upstream component and layout reference" href="https://fumadocs.dev" icon="catppuccin:rocket"}
```

::::

## CodeBlock

Global defaults are configured in `content/config.yaml`:

```yaml title="config.yaml"
components:
  codeBlock:
    lineNumbers: false # hide line numbers by default
    showLanguage: true # show the language icon and name when there is no title
    noHeader: false # hide the header bar globally
```

Common attributes that a single code block can override:

- `title="..."`: Shows the header bar; when a title is present, the language name is no longer shown.
- `lineNumbers` / `lineNumbers=false`: Enables or disables line numbers; `lineNumbers=5` starts numbering at line 5.
- `noHeader`: Hides the entire header bar; the copy button floats at the top-right instead.
- `noCopy`: Hides the copy button.

### Line numbers

::::tab[Style]{group=codeblock-line-numbers default}

```bash title="Install dependencies" lineNumbers
pnpm add fumadocs-core fumadocs-ui
```

```bash title="Install dependencies" lineNumbers=false
pnpm add fumadocs-core fumadocs-ui
```

::::

::::tab[Source]{group=codeblock-line-numbers}

````md
```bash title="Install dependencies" lineNumbers
pnpm add fumadocs-core fumadocs-ui
```

```bash title="Install dependencies" lineNumbers=false
pnpm add fumadocs-core fumadocs-ui
```
````

::::

### Highlight lines

Use the `[!code highlight]` marker inside comments; a standalone highlight marker applies to the
next line, `:3` applies to the next 3 lines, and the marker line itself is hidden. The comment
syntax follows the language, for example `//` for JS/TS/Go and `#` for YAML/Python/Bash:

```ts title="example.ts"
// [!code highlight]
const answer = 42;

// [!code highlight:3]
const first = 1;
const second = 2;
const third = 3;
```

Shiki's `[!code focus]`, diff (`[!code ++]` / `[!code --]`), and `[!code word:term]` markers are
also supported by default.

### Hiding the header and copy button

```bash title="Hidden header" noHeader noCopy
pnpm dev
```

`showLanguage` is a global setting and only applies when a code block has no `title`. Code blocks
inside Tabs can also use `noHeader` to hide the header bar.

## File Explorer

Consecutive, adjacent code blocks with a `file` or `ref` attribute are automatically merged into a
File Explorer with a file tree on the left and a code preview on the right. The file tree can
collapse as a whole and becomes a single-line file switcher when collapsed.

### Global configuration

```yaml title="config.yaml"
components:
  fileExplorer:
    sidebarOpen: true
```

An individual explorer can override this with `sidebarOpen=true` or `sidebarOpen=false` on any code
block in the group, but conflicting values within the same group are not allowed.

### Attributes

| Attribute     | Description                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------ |
| `file`        | File path, also used as the file tree node and preview selection                                             |
| `ref`         | References a real file or directory in the repository; uses the referenced path when `file` is omitted       |
| `group`       | Group name; consecutive code blocks with the same `group` merge, different values split into multiple groups |
| `default`     | Default selected file, at most one per group                                                                 |
| `title`       | Preview title, displayed as `path · title`                                                                   |
| `noHeader`    | Hides the entire preview header; the copy button floats instead                                              |
| `sidebarOpen` | Whether the sidebar is expanded or collapsed by default; accepts `true` / `false`                            |

Paths within one group cannot be duplicated, there cannot be multiple `default` entries, and
`sidebarOpen` cannot conflict; these cases, missing references, and empty directories all cause a
compile-time error. Without `default`, the first file is selected.

### Writing files manually

::::tab[Style]{group=file-explorer-manual default}

```ts file="src/index.ts" group=demo default title="Entry file"
import { add } from "./utils/math";

console.log(add(1, 2));
```

```ts file="src/utils/math.ts" group=demo title="Math helpers"
export function add(a: number, b: number) {
  return a + b;
}
```

::::

::::tab[Source]{group=file-explorer-manual}

````md
```ts file="src/index.ts" group=demo default title="Entry file"
import { add } from "./utils/math";

console.log(add(1, 2));
```

```ts file="src/utils/math.ts" group=demo title="Math helpers"
export function add(a: number, b: number) {
  return a + b;
}
```
````

::::

### Referencing real files or directories

`ref` is resolved relative to the current MDX file. A directory reference recursively reads text
files, ignoring hidden files and directories such as `.git`, `.next`, `.turbo`, `build`, `dist`,
`node_modules`, and `out`; unrecognized binary files are skipped. The language is inferred from the
extension first, falling back to the fence language only when it cannot be recognized.

The example directory lives at `content/assets/examples/file-explorer` and does not become a
documentation route:

::::tab[Style]{group=file-explorer-ref default}

```bash ref="../../assets/examples/file-explorer"

```

::::

::::tab[Source]{group=file-explorer-ref}

````md
```bash ref="../../assets/examples/file-explorer"

```
````

::::

You can also include a single real file and a directory together, using `file` to set the display
path; `sidebarOpen=false` collapses the sidebar by default:

::::tab[Style]{group=file-explorer-more default}

```tsx file="components/file-explorer/context.ts" group=more default title="Context" ref="../../../components/file-explorer/context.ts" sidebarOpen=false

```

```tsx group=more ref="../../../lib/frontmatter"

```

::::

::::tab[Source]{group=file-explorer-more}

````md
```tsx file="components/file-explorer/context.ts" group=more default title="Context" ref="../../../components/file-explorer/context.ts" sidebarOpen=false

```

```tsx group=more ref="../../../lib/frontmatter"

```
````

::::

Code blocks inside a File Explorer no longer inherit the global `codeBlock.*` configuration, avoiding
duplication with the outer header; `lineNumbers` and `lineNumbers=false` on individual code blocks
still work. With `noHeader`, the preview does not show the path or title, and the copy button floats
at the top-right.

## Terminal recordings

`::terminal` is syntactic sugar for `AsciinemaPlayer`: the text inside square brackets is the
`aria-label`, and the attributes in braces are player parameters written inline. At compile time,
commands are parsed from asciicast v2/v3 and listed below the player in chronological order;
clicking any row jumps to the corresponding time:

::terminal[Terminal recording]{src=../../assets/casts/demo.cast}

You can also provide a manual command list with the container syntax (`src` is still required):

```md
:::terminal[Terminal recording]{src=../../assets/casts/demo.cast}

- `0:00` `pnpm install` Install dependencies
- `0:03` `pnpm dev` Start the development server
  :::
```

### Global configuration and parameter overrides

Global defaults are configured under `components.terminal` in `content/config.yaml`:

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

- `autoPlay`: whether the recording plays automatically when it enters the viewport.
- `collapsed`: whether the command list starts collapsed.
- `loop`: `false` plays once; `true` loops immediately; a number loops after the corresponding number of seconds.
- `maxLines`: maximum number of visible command rows; overflow scrolls internally.
- `fit`: player fit mode, supporting `width`, `height`, `both`, `none`, or `false` to disable.
- `theme`: `auto` follows the site theme; you can also pass an `asciinema-player` theme name or theme file URL.
- `terminalFontSize`: terminal font size, supporting `small`, `medium`, `big`, a number (treated as px), or a CSS size (such as `14px`); only applies when `fit` is `none` or `false`.

Attributes with the same name in the directive override global values, for example
`::terminal[Demo]{src=../../assets/casts/demo.cast collapsed maxLines=3 theme=asciinema}`; boolean
and numeric attributes are coerced to the types expected by the player.

Place `.cast` files in `content/assets/casts/` and reference them with paths relative to the current
MDX file, such as `../../assets/casts/demo.cast`; root paths under `public/` or absolute URLs also
work. `asciinema-player` parameters such as `autoPlay`, `loop`, `speed`, `poster`, `startAt`, and
`terminalFontSize` are supported.
