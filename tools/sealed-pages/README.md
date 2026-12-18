# Sealed pages

`sealed-pages` provides build-time AES-256-GCM encryption and browser-side Web Crypto
decryption for static sites. It has three publishing modes:

- **Fumadocs content metadata** (default): an `encrypted` field in `content/docs` or
  `content/blog` encrypts the body at build time and renders an unlock dialog on the original
  `/docs/...` or `/blog/...` route with the normal Fumadocs layout.
- **Encrypted resume**: `content/certificates.yaml` declares `encrypted.id: resume` and holds the
  profile, certificate wall, and footer; `content/resume.yaml` holds the resume body. The
  route renders a standalone `/resume/` page with its own editorial paper UI. One card flips in
  3D between the Next-Resume-style YAML face and the profile-and-certificate-wall face, while
  toolbar, sticky card header, buttons, menus, and lightboxes use liquid-glass controls.
- **Standalone self-contained HTML**: compile a page to one HTML file and publish a separate
  reader at `/sealed/<page-id>/`.

All modes use the same AES-256-GCM envelope format, keyring, and `#key=` URL fragment sharing.
No backend, database, or Worker is involved.

Site-wide switches live in `content/config.yaml`:

```yaml
site:
  encryption:
    enabled: true
  resume:
    enabled: true # requires site.encryption.enabled
```

When `site.encryption.enabled` is `false`, pages that declare `encrypted:` frontmatter are
staged as plain content without requiring a keyring, and resume preparation is skipped.
`site.resume.enabled` must also be `false` in that mode. With encryption enabled,
`site.resume.enabled: false` skips the `/resume/` page, PDF generation, and dev resume editor/API
even when the resume source files exist; stale resume artifacts are removed.

## Content metadata integration

### Authoring

Add an `encrypted.id` and an explicit `description` to a normal Markdown or MDX file:

```mdx title="content/docs/guide/release-runbook.mdx"
---
title: Private release runbook
description: Steps for the release team
encrypted:
  id: release-runbook
---
```

Rules enforced by the preparer:

- `encrypted.id` must be 1–63 lowercase ASCII letters, digits, or inner hyphens. It is public and is not the key.
- `encrypted` only accepts the `id` field in source frontmatter.
- `description` must be a non-empty explicit string; `description: auto` is rejected because it would derive public metadata from the body.
- Encrypted files stay in `content/docs` or `content/blog` (including `.en` variants). The generated stub replaces only the body with `<EncryptedDocument ... />`, so Fumadocs keeps the original route, sidebar, header, search metadata, and locale handling.
- A document that uses an ID with no keyring entry fails the build instead of publishing plaintext.
- Encrypted bodies support Markdown, GFM tables/task lists, local raster images, and the site directives `:::info`, `:::warn`, `:::error`, `:::success`, `:::idea`, `:::details`, `:::tab`, and `::::tabs` / `:::tab`. Raw HTML, MDX JSX components, imports/exports, JavaScript expressions, footnotes, remote images, and unknown directives are rejected at build time.
- Local images must be PNG, JPEG, GIF, WebP, or AVIF, are validated by file signature, and are embedded into the encrypted payload (4 MiB per image, 24 MiB total per document).
- Relative links to content pages are resolved to the correct localized route during preparation.

The generated `.sealed/content` directory contains only the public frontmatter and an
`<EncryptedDocument>` reference. Encrypted plaintext is never committed to the staging tree.

### Preview in development

```sh
pnpm dev:sealed
```

The command:

1. Prepares `.sealed/content` and `public/sealed-content/v1/...`.
2. Generates missing local keys in `.sealed/keys.json` (ignored by Git).
3. Starts Next.js without passing `SEALED_PAGES_KEYRING` to the Next child process.
4. Watches `content/` (docs, blog, and resume) and refreshes staged content or ciphertext on
   changes.
5. Prints locked routes and ready-to-open `#key=` share links, for example:

```text
/docs/guide/encrypted-demo/  (key id: encrypted-demo)
Share URL: http://localhost:3000/docs/guide/encrypted-demo/#key=<base64url>
```

Opening the route without a fragment shows the locked placeholder and unlock dialog. Opening the
share URL strips the fragment immediately, decrypts the ciphertext in memory, renders the typed
blocks inline, and registers the table of contents. Refreshing or clicking **Lock** clears the
plaintext and requires the key again.

### Production build and sharing

Provide the keyring only to the build:

```sh
SEALED_PAGES_KEYRING=.sealed/keys.json pnpm build
```

`pnpm build` runs the content preparer, `next build` (static export to `out/`), and resume PDF
generation. Content encryption produces:

- `.sealed/content/`: Fumadocs stubs (not deployed).
- `.sealed/manifest.json`: build metadata (not deployed).
- `public/sealed-content/v1/<artifactId>/<sha256>.bin`: ciphertext copied to
  `out/sealed-content/v1/...`.

The verification workflow generates throwaway keys in `.sealed/ci-keys.json` so pull requests and
forks can build without repository secrets. Those keys are only for validation. A deployment that
publishes share links must supply its own persisted `SEALED_PAGES_KEYRING`; otherwise existing
links will not match the next build.

Create or rotate a key:

```sh
pnpm sealed:key -- --page release-runbook --keyring .sealed/keys.json
pnpm sealed:key -- --page release-runbook --keyring .sealed/keys.json --replace
```

After preparing or building, print content share links from the manifest:

```sh
pnpm sealed:link -- \
  --page release-runbook \
  --url https://cloudnative.love \
  --keyring .sealed/keys.json
```

Use `--path /docs/guide/release-runbook/` to filter to one route. The share URL contains the key
only in the fragment (`#key=<base64url>`), which browsers do not send in HTTP requests.

### List share URLs

Prepare with the current environment and print every encrypted page's keyed share URL, grouped by
key ID:

```sh
PHONE=+86-... pnpm sealed:list
```

Pass `--ciphertext` to also print each `.bin` ciphertext URL and the encrypted PDF addresses.
Missing `${VAR}` placeholders fail just like a production build. This writes `.sealed` and
`public/sealed-content`, but does not rebuild `out/` or regenerate PDFs; PDF addresses come from
the latest PDF generation, so run `pnpm build` to refresh them.

For local development, `pnpm dev:sealed-list` runs the same listing with development semantics:
missing keys are generated, unresolved `${VAR}` placeholders are kept, and the default URL is
`http://localhost:3000` (override with `--url`). It accepts the same flags as `pnpm sealed:list`.

Inspect the existing static export without modifying files:

```sh
pnpm sealed:list --current
```

`--current` reads ciphertext references from the exported HTML and `out/resume-pdf-artifact.json`
and combines them with the local keyring. Ciphertext addresses are hidden unless `--ciphertext`
is passed. Use `--no-key` to omit keyed share URLs, `--out <dir>` to inspect another export
directory, and `--url` / `--keyring` to override the site URL or keyring. Output uses ANSI colors
on a TTY; pass `--no-color` or set `NO_COLOR=1` to disable them, or `--color` / `FORCE_COLOR=1`
to force them. Keyed output is sensitive; do not paste it into public logs.

### Security boundaries

- Public: title, description, navigation placement, tags, and other explicitly public frontmatter.
- Encrypted: body, heading hierarchy, table of contents, code blocks, tables, and embedded images.
- Ciphertext URLs, ciphertext sizes, and request timing remain observable.
- Encrypted pages never show Copy Markdown or the Open menu. Git metadata and comments are hidden
  by default; `site.encryptedPages` in `content/config.yaml` can opt into each surface and control
  whether locked pages open the unlock dialog automatically (disabled by default). When the
  repository is public, enabling `gitInfo` can reveal an edit link to the source file even while
  the rendered page stays locked.
- The key is used only in memory. It is not written to cookies, `localStorage`, or
  IndexedDB. The fragment is removed from the current history entry with
  `history.replaceState`.
- A wrong key, modified ciphertext, mismatched page identity, or mismatched build ID all produce
  the same generic unlock failure.
- A key blocks readers without the link; it cannot prevent an unlocked reader from copying or
  saving plaintext, and rotating a key cannot revoke already-copied plaintext.

## Encrypted resume

The resume is a custom route outside the Fumadocs docs and blog layouts. It reuses the same
preparer, envelope format, keyring, manifest, and `#key=` share links, but renders its own
independent UI and payload.

Set `site.resume.enabled: false` under `site` in `content/config.yaml` to turn the resume off
without deleting `content/certificates.yaml` or `content/resume.yaml`. This skips `/resume/`
rendering and PDF generation and cleans stale resume artifacts. It requires
`site.encryption.enabled: true` to be enabled.

### Source files and schema

`content/certificates.yaml` is the encrypted declaration and the certificate-wall document. It contains
only `encrypted`, `profile`, `certificates`, and `footer`:

```yaml
encrypted:
  id: resume

profile:
  name: 示例用户
  latin: Demo User
  role: DevOps Engineer
  avatar: assets/resume/images/avatar.png
  links:
    - icon: lucide:mail
      label: demo@example.com
      href: mailto:demo@example.com

certificates:
  - title: Example certificate
    image: assets/resume/images/example.webp
    url: https://example.com/credential

footer:
  email: demo@example.com
```

- `profile` supports `name`, `latin`, `role`, `intro`, `avatar`, `avatarAlt`, `focus`, and
  `links`. `links[].icon` accepts any full Iconify ID such as `lucide:mail` or
  `simple-icons:github`, and defaults to `lucide:link` when omitted. Legacy bare names are
  rejected.
- `certificates` supports `title`, `subtitle`, `date`, required `image`, and optional `url`.
- `footer` supports `label`, `email`, and `note`.
- `sections` and `next` are not supported in this file. The resume body belongs in
  `content/resume.yaml`.

`content/resume.yaml` holds the resume body. The preparer validates it, resolves `${VAR}`
placeholders, and embeds the parsed result at `data.next` inside the encrypted payload. The source
files stay separate on disk.

```yaml
metadata:
  name: 示例用户
  age: 27
  phone: ${PHONE}
  email: demo@example.com
  # photo: assets/resume/images/avatar.png
  github: example
  blog: example.com

sections:
  - title: 教育背景
    icon: lucide:graduation-cap
    entries:
      - title: 示例大学
        subtitle: 计算机科学与技术 - 本科
        date: 2018 年 9 月 - 2022 年 6 月
        items:
          - "在校期间获得 **校级奖学金**（示例奖项）"
  - title: 专业技能
    icon: lucide:terminal
    items:
      - "常用语言：<icon simple-icons:go> Go（Golang）、<icon simple-icons:typescript> TypeScript、<icon simple-icons:javascript> JavaScript。"
      - "熟练掌握 <icon simple-icons:kubernetes> Kubernetes 与 GitOps。"
  - title: 工作经历
    icon: lucide:briefcase
    description: "更多内容见 [项目集](https://example.com/)."
    entries:
      - title: Example Company
        subtitle: 运维工程师
        date: 2024 年 5 月 - 2024 年 12 月
        items:
          - label: 主要成绩
            children:
              - 构建交付自动化流水线
              - text: 子项也可以显式写作 mapping
        url: https://example.com
        image: assets/resume/images/example.webp

closing:
  text: 感谢阅读。

style:
  pageWidth: 840
  lineHeight:
    name: 1.15
    meta: 1.5
    sectionTitle: 1.3
    entryTitle: 1.5
    body: 1.75
    list: 1.75
  fontFamily:
    zh: "PingFang SC"
    en: "Helvetica Neue"
  fontSize:
    name: 36
    meta: 16
    sectionTitle: 22
    entryTitle: 18
    entrySubtitle: 15
    entryDate: 13
    body: 16
    description: 14
    list: 16
    closing: 14
```

Schema rules:

- The root accepts only `metadata`, `sections`, `closing`, and `style`; unknown fields fail
  validation.
- `style` is optional and defaults to the values shown above. `pageWidth` is an integer from 720
  to 920 px and controls the web page and long-page PDFs; A4 PDFs keep standard paper dimensions
  and their fixed compact typography. `lineHeight` accepts optional `name`, `meta`,
  `sectionTitle`, `entryTitle`, `body`, and `list` multipliers. Defaults are 1.15, 1.5, 1.3, 1.5,
  1.75, and 1.75; the supported ranges are 0.5-1.8 for `name`, 0.5-2.2 for `meta`, 0.5-2 for
  `sectionTitle` and `entryTitle`, and 0.5-2.4 for `body` and `list`.
- `fontFamily` selects concrete resume content font families separately for `zh` and `en`.
  Chinese defaults to `PingFang SC` and English defaults to `Helvetica Neue`. Each value is a
  concrete family name such as `Songti SC`, `Kaiti SC`, `FangSong`, `Georgia`, or
  `JetBrainsMono NF`; CSS generic families such as `sans-serif`, `serif`, or `monospace` are
  rejected as selected values. The CSS stack tries the English family first, then the Chinese
  family for Chinese glyphs, and ends with one fixed system fallback (`sans-serif`, `serif`, or
  `monospace`) derived from the font category. This keeps mixed Chinese/English lines on the
  selected concrete families while safely falling back when a font is unavailable. Legacy semantic
  IDs (`yahei`, `system-serif`, `kaiti`, `fangsong`, `system-mono`, `system-sans`, `maple-mono`,
  and `mono`) are no longer accepted and must be replaced with concrete family names. Font
  families apply to web and all PDF variants; A4 keeps its fixed compact font sizes. The site does
  not bundle or download remote font files.
- `fontSize` independently controls `name` (36 px), `meta` (16), `sectionTitle` (22),
  `entryTitle` (18), `entrySubtitle` (15), `entryDate` (13), `body` (16), `description` (14),
  `list` (16), and `closing` (14). Values are pixels within each field's supported range. The web,
  original PDF, and card PDF use these values; A4 print uses its existing compact sizes.
- The local development editor's style sliders update the preview immediately without saving. A
  value near a control's default snaps to that default as a detent with hysteresis to prevent
  boundary flicker, and changes are written to the normalized `style` block in
  `content/resume.yaml` only after clicking the save button. The
  `辅助与条目` slider keeps `meta` and `entryTitle` synchronized at the same multiplier, and active
  sliders highlight the affected resume regions. Each slider track marks its default position with
  a white ring that fills when the value snaps to the default.
- The local development editor's font picker loads installed fonts through the browser Local Font
  Access API (`window.queryLocalFonts()`, available in Chrome and Edge 103+) after clicking
  `加载已安装字体`. Loaded families are listed as concrete font names, deduplicated, searchable,
  and filterable by source (`已安装` / `内置` / `全部`), script (`全部` / `中文` / `西文` /
  `其他`), and category (`全部` / `无衬线` / `衬线` / `等宽` / `手写` / `标题` / `其他`).
  Categories are inferred from family-name keyword rules rather than OpenType metadata; for
  example, the `标题` category matches display/decorative/stencil/ornament keywords and named
  display faces such as `Impact`, `Copperplate`, `Baoli SC`, `报隶`, `隶变`, and `魏碑`. Browsers
  without Local Font Access support fall back to the built-in concrete font presets. Selected
  families are saved as quoted concrete family names in YAML.
- The font picker preflights loaded local fonts for likely PDF Type 3 output by reading each
  family's font-table directory and style metadata. It flags CFF/CFF2 outlines, variable fonts
  (`fvar`), bitmap fonts, and families without a real bold face (weight 600+). The `PDF` filter
  defaults to `隐藏 Type 3 风险`, hiding any inspected installed family that fails preflight;
  switch to `显示全部` to list those fonts again. Chrome embeds CFF, variable fonts, and synthetic
  bold as Type 3, which substantially increases PDF size. Where the OS/2 table is readable, the
  preflight trusts its `usWeightClass`; a face named `Bold` that still declares weight 400 is
  treated as synthetic bold. This preflight is advisory: a family that is not installed, or
  whose glyphs fall back to another font, cannot be guaranteed from the selected family alone.
  The filtered list can be copied as one family name per line, after applying the current filters
  and exclusions. Loaded font families, PDF preflight results, and temporary per-language
  exclusions are cached in browser storage so the picker can restore them on the next visit.
- In development, the unlocked `/resume/` page shows three fixed controls in the bottom-right
  corner: `编辑 YAML` opens the source editor, `字体字号` opens an in-place font card, and
  `间距滑块` opens an in-place spacing card. The font card selects Chinese and English fonts
  separately and provides an independent slider for each font-size category. Both cards preview
  changes immediately, preserve each other's draft values, close with the same motion as they
  open, and write to `content/resume.yaml` only after clicking save. These controls are not
  rendered in production or printed PDF output.
- `metadata.name` is required. Optional fields are `age` (integer 1-150), `phone`, `email`,
  `photo`, `github`, and `blog`. `github` accepts a handle or HTTP(S) URL; `blog` accepts a
  domain/path or HTTP(S) URL. Omit `photo` for no image; `photo: none` is not supported.
- Each section requires `title` and accepts optional `description`, an Iconify `icon`, and exactly
  one of `entries` or `items`.
- Each entry accepts optional `title`, plus `subtitle`, `date`, `description`, `icon`, recursive
  `items`, `url`, and `image`.
- Recursive `items` entries accept plain strings, `{ text: "..." }`, or
  `{ label: "...", children: [...] }`. Groups can nest up to five levels. Legacy `experience`,
  `highlights`, `- - nested` arrays, and `{ text, nested }` are rejected.
- Text supports `**bold**`, `[label](https://...)`, and inline
  `<icon prefix:name>` tokens such as `<icon simple-icons:go>`,
  `<icon simple-icons:typescript>`, and `<icon simple-icons:javascript>`. Inline icons can appear
  in section titles and descriptions, entry titles/subtitles/descriptions, recursive bullets, and
  `closing.text`. Raw HTML other than `<icon prefix:name>` such as `<b>` or
  `<i class="ti ...">` is rejected.
- Both YAML `icon` fields and inline `<icon prefix:name>` tokens accept Iconify IDs from
  <https://icon-sets.iconify.design/> only; legacy bare Lucide names are not accepted. Bare names
  must use the full Iconify ID, such as `lucide:graduation-cap` or `lucide:terminal`. During
  `pnpm dev`, `pnpm sealed:prepare`, or `pnpm build`, referenced SVG icons are fetched from
  `https://api.iconify.design/`, validated/sanitized, and embedded inside the encrypted payload.
  The unlocked page and all exported PDFs render the embedded SVG vectors without runtime
  requests to Iconify; PDFs stay self-contained and icons remain vector. Fetched SVGs are cached at
  `.sealed/resume-icon-cache.json`; adding a new icon ID requires network access unless it is
  already cached.
- `closing.text` renders centered at the end of the resume.
- Build-time variables use `${NAME}` in any string. `pnpm dev`, the editor, and `pnpm types:check`
  keep missing placeholders visible for preview. `pnpm build` and `pnpm sealed:prepare` fail when
  a referenced variable is missing; pass values through the environment, for example
  `PHONE=+86-... pnpm build`.
- Images in either YAML file must live under `content/assets/resume/images/` and use
  `assets/resume/images/...` paths, relative to `content/`.
  PNG, JPEG, GIF, WebP, and AVIF are validated by file signature and embedded as data URLs inside
  the encrypted payload (4 MiB per image, 24 MiB total). Remote images and paths outside the image
  directory are rejected.
- Source YAML and source images remain plaintext in the repository. Only the generated payload
  and public metadata are published; the source tree should still be treated as private.

The certificate wall uses a deterministic 12-column Bento layout on wide screens: every full
group of five cards becomes a complete two-row block with an alternating large card, and the
remaining 1-4 cards each form a complete final row. Tablet and mobile layouts preserve the same
no-gap rule. The page is monochrome while certificate scans keep their original colors.

The unlocked view places the Next-Resume-style YAML face and the certificate wall face inside one
paper card. The resume face renders `metadata`, `sections`, and `closing` from
`resume.yaml`, or an empty-state prompt when there are no sections. The certificate wall face
starts with the profile header, contacts, avatar, and intro from `certificates.yaml`, followed by the
Bento certificate wall and footer. The window owns the page scrollbar while the card grows with
the active face; the card header sticks below the toolbar with its rounded top edge and bottom
fade. The card header's flip button rotates the faces, restores the target face's page scroll
position, and keeps focus on the flip button; inactive content is removed from keyboard focus.
Add `?view=02` to a resume share link to open the
certificate wall first, or `?view=01` to open the resume face first. Without `view`, the resume
face opens first unless the resume body has no sections. The rotation respects
`prefers-reduced-motion`. On narrow screens each certificate shows the full scan with a caption
strip below; wide screens use the Bento overlay layout. The card header sticks below the toolbar
as the card's rounded top edge and fades out at the bottom instead of reading as a separate
floating glass bar. Certificate images zoom directly with no extra wrapper, and their open/link
controls use the active theme's glass treatment.

Three PDFs are generated before deployment from the real unlocked page:

- `original`: a single-page long sheet with the card's internal resume content, web colors, and no
  card header or outer card frame.
- `card`: a single-page long sheet that keeps the rounded frame, shadow, and canvas background,
  using the same web colors as the original, while hiding the web card header and flip controls.
- `a4`: A4 pages with `12mm` margins and the compact print typography.

All three include only the resume body (including the "技能证书" list) and exclude the
certificate wall, site toolbar, page controls, and card header.
The PDFs are encrypted with the same resume key and published under `/sealed-resume-pdf/v1/...`;
the browser decrypts them only after unlock and revokes the generated Blob URLs when locked or
unmounted. `CHROME_PATH` can point to a Chrome/Chromium executable; otherwise the generator
searches common install paths and `PATH`.
The concrete Kaiti families (`Kaiti SC`, `Kaiti TC`, `STKaiti`, `KaiTi`, and `BiauKai`) and Yuanti
families (`Yuanti SC` and `Yuanti TC`) map local regular and bold faces explicitly through
`@font-face` so exported PDFs embed the real bold face as a CID TrueType subset instead of
synthetic Type 3 outlines.

Inspect the generated PDFs with:

```sh
pnpm sealed:pdf:stats
pnpm sealed:pdf:stats -- --json
pnpm sealed:pdf:stats -- --no-color
pnpm sealed:pdf:stats -- path/to/exported.pdf
```

With no file arguments, the command reads the published encrypted resume PDFs, decrypts them in
memory, and never writes plaintext PDF files. The report distinguishes exact PDF `/Subtype
/Type3` objects from the browser's pre-export risk heuristic, attributes Type 3 font objects and
glyph streams to a byte total and file percentage, and summarizes CID TrueType, embedded font
streams, images, pages, and the largest objects. Type 3 detection is report-only: the command
exits successfully when Type 3 fonts are present. Human-readable output is colored on a TTY;
`--color` and `--no-color` override it, and `NO_COLOR` / `FORCE_COLOR` follow the same convention
as `sealed:list`. JSON output is never colored.

### Development and sharing

```sh
pnpm dev
```

`pnpm dev` creates a local `resume` key if missing, encrypts the combined resume payload into
`public/sealed-content/v1/...`, writes `.sealed/resume-artifact.json`, generates all three
encrypted resume PDFs against the local page, and prints the
`http://localhost:3000/resume/#key=<base64url>` share link. To preview the actual phone value,
start it as `PHONE=+86-... pnpm dev`. Content edits automatically refresh both the ciphertext and
the generated PDFs. Run `pnpm sealed:pdf` to regenerate PDFs separately against `out/`.

Open `http://localhost:3000/resume/edit/` during development for the local YAML editor:

- The editor opens `content/resume.yaml` by default and has tabs for both source files.
  `/resume/edit/?file=certificates` opens `content/certificates.yaml` directly.
- The page and `/api/dev-resume/*` routes only exist in development and are excluded from static
  export.
- Saving validates YAML and image references, checks the SHA-256 revision to detect concurrent
  edits, and atomically writes the exact YAML back so comments are preserved.
- `Ctrl/Command + /` toggles YAML comments for the selected lines.
- `Tab` and `Shift+Tab` indent and outdent the current line or selected lines by two spaces.
- `Ctrl/Command + Z` undoes and `Shift+Ctrl/Command + Z` or `Ctrl + Y` redoes editor changes;
  toolbar undo/redo buttons mirror the same history.
- The outer `pnpm dev` watcher re-encrypts the files and the editor waits for the new `buildId`.
- The editor reads source YAML and environment variable values only for local preview. In
  development, the debug panel's quick links also read the local `resume` key through a
  development-only endpoint so `/resume/#key=<base64url>` can be opened directly; neither the
  endpoint nor the development theme panel is included in production builds, and the keyring is
  never passed to the production Next.js process.

Create or rotate the key and print a share link:

```sh
pnpm sealed:key -- --page resume
pnpm sealed:link -- --page resume --path /resume/ --url https://cloudnative.love
```

The `/resume/` route is omitted from `sitemap.xml` and `llms.txt`, carries `noindex, nofollow`,
and `public/_headers` adds `X-Robots-Tag` plus `Referrer-Policy: no-referrer` to the route,
PDF metadata, and encrypted PDF directory. Refreshing or locking clears the decrypted document
and PDF cache and requires the key again.

### Security boundaries

- Public before unlock: the route, generic page metadata, ciphertext URL, page identity, and
  build ID.
- Encrypted: profile, contacts, avatar, resume metadata and sections, certificate titles,
  certificate scans, and footer.
- The browser fetches the static ciphertext, verifies it with Web Crypto, and removes `#key=`
  from the address bar with `history.replaceState`.
- PDF metadata contains only build identity, content type, byte counts, and ciphertext URLs.
  Headless Chrome returns plaintext PDF bytes over the local DevTools connection into memory; no
  plaintext PDF is written to `public/` or `out/`, and the isolated Chrome profile in the OS
  temporary directory is removed in a `finally` block.
- The production static export contains no `/resume/edit`, `/api/dev-resume`, source YAML, or
  plaintext source images, or plaintext PDF files.

## Standalone self-contained HTML reader

The standalone mode turns a compiled, self-contained HTML file into a reader at
`/sealed/<page-id>/`. It does not parse the page or depend on a content framework. Docs, blogs,
and custom pages can share the same pipeline by compiling them to one UTF-8 HTML file.

### Page contract

Compile the page separately to one UTF-8 HTML file. All styles, scripts, fonts, images, and other
resources needed by the page must be inside that file. Inline scripts and data URLs are supported.
Standard links to `http:`, `https:`, `mailto:`, and `tel:` URLs open through a small message
bridge.

The compiled page is trusted code, not sanitized content. It runs in an opaque-origin sandbox
without access to the reader, its key, cookies, or storage. A restrictive policy blocks network
requests, forms, nested frames, remote resources, and `eval` inside the page. Pages that need
those capabilities do not fit the single-file model.

The title, summary, language, layout, and back link are public. Everything inside the HTML file,
including its headings, table of contents, scripts, and embedded assets, is encrypted.

### Configuration

Keep keys in a keyring outside version control. The example path `.sealed/keys.json` is ignored
by Git:

```sh
pnpm sealed:key -- --page private-runbook --keyring .sealed/keys.json
```

Create a config file such as `sealed-pages.config.mjs` with the compiled HTML path and public
metadata:

```js
export default {
  outDir: "out/sealed",
  basePath: "/sealed",
  pages: [
    {
      id: "private-runbook",
      html: ".compiled/private-runbook.html",
      metadata: {
        title: "Private runbook",
        description: "Public summary shown before unlocking.",
        lang: "en",
        layout: "document",
        backUrl: "/docs/",
      },
    },
  ],
};
```

`layout` is `document` for a top-level article whose height is reported by the reader, or
`viewport` for a standalone application page. `backUrl` must be root-relative or HTTP(S).

The HTML file is an input to the sealing process only. Compile it outside the deploy directory;
do not publish the intermediate file or copy it into `public`.

The standalone reader is not included in the default `pnpm build`. Build it explicitly with:

```sh
node tools/sealed-pages/cli.js build --config sealed-pages.config.mjs
```

Create a standalone share link with:

```sh
pnpm sealed:link -- \
  --page private-runbook \
  --reader https://cloudnative.love/sealed \
  --keyring .sealed/keys.json
```

### Deployment headers

The generated standalone reader carries a restrictive policy in a document-level CSP. Configure
response headers at the static host as well, because clickjacking protections cannot be set from
a meta tag:

```text
/sealed/*
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
```

The site's `public/_headers` also applies `X-Robots-Tag: noindex, nofollow`,
`Referrer-Policy: no-referrer`, and immutable caching to content ciphertext under
`/sealed-content/*`. If the site has a global CSP, allow `blob:` frames for the standalone
reader. Do not add third-party scripts to reader pages.

## Key lifecycle

- A new page gets a random 256-bit key. Rebuilding a content page with the same key keeps old
  share links valid while replacing the ciphertext with the new revision.
- `--replace` rotates a key. Rebuild immediately afterward; links using the old key stop working.
- Keys cannot be recovered from the keyring file if it is lost, and they cannot be revoked from a
  recipient who already copied a decrypted page.
- For production content pages, the key is read only by the preparer. The dev runner strips
  `SEALED_PAGES_KEYRING` before starting Next.js. Do not expose the keyring to browser bundles or
  public build artifacts; in local development, the dev-only quick-link endpoint reads the
  default local keyring on demand to show the resume share URL.

## Verification

```sh
pnpm sealed:test
pnpm types:check
PHONE=+86-000-0000-0000 SEALED_PAGES_KEYRING=.sealed/keys.json pnpm build
pnpm verify:static
```

The test suite covers AES-GCM interoperability, canonical key encoding, authenticated page and
revision binding, tamper rejection, self-contained input validation, key rotation, content
staging and stubs, resume encryption and image inlining, the resume body schema, recursive
bullets, icon and Markdown-lite validation, build-time variable strictness, unsafe input
rejection, Bento layout coverage for 0-200 certificates, metadata validation, supported
Markdown/directives, local image embedding, localized blog routes, and checks that published
files contain neither plaintext nor embedded asset bytes.
