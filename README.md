# cloudnative.love

This is a Next.js application generated with
[Create Fumadocs](https://github.com/fuma-nama/fumadocs).

Run the development server:

```bash
pnpm dev
```

Open <http://localhost:3000> with your browser to see the result.

Development loads `.env.development`, which sets `NEXT_PUBLIC_SITE_URL` to
`http://localhost:3000`, so canonical and Open Graph URLs point at the local
server. Production builds do not load this file.

`pnpm dev` runs `next dev` directly. The development theme panel saves changes through
the same-origin `/api/dev-config` Route Handler in
`app/api/dev-config/route.dev.ts`. The `.dev.ts` route is only registered while the
development server is running and is excluded from production builds. Giscus
`repoId` and `categoryId` lookups use `/api/dev-giscus` so GitHub requests happen on
the server.

`pnpm dev:og` starts the same development server with
`NEXT_PUBLIC_SITE_URL=http://localhost:3000` pinned in the command, for previewing
OG cards against local URLs.

## Site configuration

`content/config.yaml` groups site-wide settings under `site` and reusable defaults
under `components`:

```yaml
site:
  theme: ocean # official color preset
  defaultTheme: dark # light (day) | dark (night) | system (auto)
  brandTheme: false # false follows site.theme; or use a preset id
  moreMenu:
    prefetch: false
    links:
      - label: { zh: 资源, en: Resources }
        icon: lucide:library # Iconify id, inlined at build time
        collapse: auto
        children:
          - label: { zh: 关于, en: About }
            href: { zh: /about/, en: /en/about/ }
            prefetch: true
      - label: GitHub
        href: https://github.com/SJFCS/cloudnative.love
        icon: simple-icons:github
        collapse: always
  pageFooter:
    gitInfo: true
  encryption:
    enabled: true # global encryption switch for docs, blog, and resume
  resume:
    enabled: true # encrypted /resume/ page and PDFs; requires encryption.enabled
  giscus:
    enabled: false

components:
  codeBlock: {}
  fileExplorer: {}
  terminal: {}

blog:
  showImages: true # cover images on blog list and tag cards
```

Menu `label` and `href` accept either a string or a locale map. Locale-map keys must
match `i18n.languages` in `lib/i18n.ts`; a missing current locale falls back to the
default language. Children are recursive and can carry their own `href`, `icon`,
`children`, and `prefetch`.

Top-level links also accept `collapse`: `always` keeps the whole link tree in the
More menu, `mobile` shows it in the desktop navbar but moves it to More on mobile,
and `auto` keeps it in the navbar while there is room. Overflow is never dropped:
the full tree moves into More. Parent links may omit `href`; clicking the row then
expands or collapses its children.

`prefetch` defaults to `false` and is inherited from the nearest parent. External
links (`http(s)`, `mailto`, `tel`, and protocol-relative URLs) and non-HTML targets
such as RSS XML never prefetch. Missing optional component fields receive the
defaults defined in `lib/content-config-schema.ts`.

`site.encryption.enabled: false` builds pages that declare `encrypted:` frontmatter as
plain Markdown/MDX, skips keyring requirements, and removes encrypted/resume artifacts.
`site.resume.enabled` controls both the `/resume/` page and its PDF generation; it must be
`false` when encryption is disabled and defaults to `true` when encryption is enabled.

## Deployment

Production uses `https://cloudnative.love` and is a pure static export.

```bash
pnpm build
pnpm serve
```

`pnpm build` writes the site to `out/` and generates the encrypted resume PDFs.
`pnpm serve` serves that directory locally at <http://localhost:4173>.

The build is split so environments without Chrome can skip PDF generation:

| Command                 | Output                             | Requires keyring                 | Requires Chrome |
| ----------------------- | ---------------------------------- | -------------------------------- | --------------- |
| `pnpm build`            | Static site + resume PDFs          | Yes                              | Yes             |
| `pnpm build:site`       | Static site, without PDFs          | Only if encrypted content exists | No              |
| `pnpm sealed:pdf`       | Resume PDFs for an existing `out/` | Yes                              | Yes             |
| `pnpm sealed:pdf:stats` | PDF font and size statistics       | Only for encrypted PDFs          | No              |

`pnpm build:site` still runs the sealed-page preparer because Fumadocs reads its
staged content from `.sealed/content`. When encryption or resume is disabled in
`content/config.yaml`, the preparer and PDF step skip the disabled work and need
neither a keyring nor Chrome for it.

`pnpm build:site` runs `tools/build-cache/build-site.mjs`, which wraps
`next build` and keeps route artifacts in `.next/cache/cloudnative-build` and
generated OG PNGs in `.next/cache/cloudnative-og`. Unchanged docs, blog posts,
tags, `llms.mdx` files, and OG images are reused instead of being rendered again.
The cache lives under `.next/cache`, so CI needs to preserve that directory to
reuse it across runs; both GitHub Actions workflows persist
`.next/cache/cloudnative-build` and `.next/cache/cloudnative-og` with
`actions/cache`. Run `pnpm build:site -- --force` (or set
`CLOUDNATIVE_FORCE_BUILD=1`) to ignore the cache. Override the cache locations
with `CLOUDNATIVE_BUILD_CACHE_DIR` and `CLOUDNATIVE_OG_CACHE_DIR` when needed.

### Cloudflare Pages

This repository includes `.github/workflows/deploy-cloudflare-pages.yml`, which
builds on GitHub Actions with Chrome and deploys `out/` to Cloudflare Pages by
Direct Upload. Configure the repository before pushing to `main`:

- Secret `SEALED_PAGES_KEYRING_B64`: base64-encoded contents of the persisted
  `.sealed/keys.json`.
- Secret `CLOUDFLARE_API_TOKEN`: a Cloudflare API token with Cloudflare Pages
  edit permission.
- Secret `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID.
- Optional variable `CLOUDFLARE_PAGES_PROJECT`: the Pages project name; defaults
  to `cloudnative-love`.

Create the keyring secret on macOS with:

```bash
base64 < .sealed/keys.json | tr -d '\n'
```

Use a Cloudflare Pages project configured for Direct Upload so Cloudflare does
not run a second, conflicting Git build.

If the site does not use encrypted pages or resume PDF generation, Cloudflare
Pages Git integration is enough: use `pnpm build:site` as the build command and
`out` as the output directory. No keyring or Chrome is needed in that mode.
Encrypted pages without PDFs can also build directly on Cloudflare Pages if the
keyring is provided through an encrypted environment variable and restored
before running `pnpm build:site`. Resume PDF generation requires Chrome, so the
GitHub Actions workflow is the simpler production path for the full site.

Use `pnpm sealed:list` to print `#key=` share URLs for the current environment, or
`pnpm sealed:list --current` to inspect the existing `out/` export. Add `--ciphertext` to include
the `.bin` ciphertext and PDF addresses. Use `pnpm dev:sealed-list` for local development keys and
`http://localhost:3000` share URLs. Keyed output is sensitive; do not paste it into public logs.

### Environment

| Variable               | Default              | Purpose                                                                            |
| ---------------------- | -------------------- | ---------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL` | `site.url` in config | Overrides the config URL for canonical, hreflang, Open Graph, sitemap and robots.  |
| `NEXT_PUBLIC_NOINDEX`  | unset                | Set to `true` for preview builds to add `noindex` and disallow crawling in robots. |
| `STATIC_OUT_DIR`       | `out`                | Override the directory inspected by `pnpm verify:static`.                          |
| `GITHUB_TOKEN`         | unset                | Optional development-only token for resolving Giscus discussion categories.        |

`NEXT_PUBLIC_*` values are inlined at build time. Set them before `pnpm build`, not
only when starting the static file server.

The site uses the locally installed Maple Mono NF CN family for both body text
and code, with the system `sans-serif` or `monospace` family as the fixed
fallback. Builds do not fetch web fonts and the browser does not download
separate font files.

In the development resume editor, the font picker loads installed fonts through
the Local Font Access API and filters them by source, script, category, and PDF
compatibility. It preflights CFF/variable outlines and real bold weights to warn
about fonts likely to produce large Type 3 fonts in exported PDFs, and hides
detected Type 3 risks by default until the PDF filter is switched to show all.
When OS/2 weight metadata is readable, a face labeled `Bold` that still declares
weight 400 is treated as synthetic bold instead of a real bold face.
The current filtered result can be copied as one family name per line. The font
list and PDF preflight results are cached in browser storage, and
temporarily excluded font families are persisted there as well.

`pnpm sealed:pdf:stats` reports actual PDF font subtypes, Type 3 glyph data,
embedded font size, images, and the largest objects. With no arguments it
decrypts the published resume PDFs in memory; pass one or more PDF paths to
inspect plaintext files instead. Add `-- --json` for machine-readable output.
Finding Type 3 fonts is reported as statistics and never changes the command to
a failure exit status.

OG images also prefer a local Maple Mono NF CN installation. Set `OG_FONT_PATH`
and optionally `OG_FONT_BOLD_PATH` to font files when building on a machine with a
different font location; otherwise generation falls back to the bundled JetBrains
Mono files.

The deterministic background system includes 16 compositions, spanning blueprint
grids, halftone dots, constellation maps, square-grid fields, perspective horizons,
layered light beams, radial halos, network graphs, Voronoi cells, particle fields,
frosted glass, audio waveforms, oscilloscope traces, crystal lattices, pixel noise,
and mechanical diagrams. Generated cards show the title, an optional two-line
description, and the site.

In development, open <http://localhost:3000/og-demo/> to preview every composition.
The dev-only image route accepts `composition` and `palette` query parameters, for
example <http://localhost:3000/og-demo/image/?composition=voronoi&palette=2>.

Preview build:

```bash
NEXT_PUBLIC_NOINDEX=true pnpm build
NEXT_PUBLIC_NOINDEX=true pnpm verify:static
```

### Verification

Run the same checks as CI:

```bash
pnpm lint
pnpm types:check
pnpm build
pnpm verify:static
```

`pnpm verify:static` checks required route files, the absence of `out/zh` and the
development API, sitemap/canonical/hreflang metadata, `404.html` noindex, both
search locales and tag data, and internal `href`/`src` targets. The workflow is in
`.github/workflows/static-export.yml`.

## URLs and static data

- Chinese is the default language and has no locale prefix: `/`, `/docs`, `/blog`.
- English uses `/en`: `/en`, `/en/docs`, `/en/blog`.
- Blog feeds are available at `/blog/rss.xml` and `/blog/atom.xml`; English feeds use `/en/blog/rss.xml` and `/en/blog/atom.xml`.
- `/zh/...` is intentionally not generated.
- Locale switching between root layouts performs a full page reload.
- Search downloads `/api/search/docs.json` and `/api/search/blog.json` separately, then filters each index in the browser.
- Markdown copies and `llms.txt` links use `/llms.mdx/...`, not request-time rewrites.

Relative Markdown links and images are resolved from the source file path (`./` or
`../`). Targets under `content/docs` or `content/blog` resolve through the page's
locale-neutral `slugs`, so translations can copy the same link and still receive
`/docs/...` or `/en/docs/...`. Targets under `public/` resolve to site-root asset
URLs. Query strings and fragments are preserved.

Link rules:

- Point content links at real page files, for example `../docs/guide/readme.mdx`.
  Directory-only targets such as `../docs/guide` are not resolved.
- A relative target inside a content collection that is not a registered page fails
  the build, as does a missing `public/` asset.
- Relative targets outside `content/` and `public/` are passed through unchanged.
- Content page links are language-agnostic and safe to copy across translations.
  `public/` assets and MDX `ref` attributes resolve on the real filesystem, so each
  translation must use a `../` depth matching its own file location.

All documentation content belongs under `content/docs`. Organize sections as nested
directories such as `content/docs/notes` or
`content/docs/tutorials`; do not create sibling top-level docs collections. Blog content stays
under `content/blog`.

## i18n layout

`lib/i18n.ts` configures `defaultLanguage: "zh"` and `parser: "dot"`:

- Chinese (default) files live next to their translations: `guide/page.mdx` and
  `guide/page.en.mdx`; navigation uses `meta.json` and `meta.en.json`.
- Public URLs are `/docs` and `/blog` for Chinese and `/en/docs` and `/en/blog` for
  other languages. The default locale has no prefix.

Switching `parser` to `"dir"` changes the file layout (`en/guide/page.mdx` and
`en/guide/meta.json`) and requires moving all content and meta files. Route params,
search, sitemap and page trees are layout-independent, but link resolution currently
uses real file paths: the same `../docs/...` link can no longer be copied verbatim
across languages because translated files sit one directory deeper. Dir mode needs
per-locale link depths, or the resolver must be reworked to match locale-neutral
virtual paths instead of `absolutePath`.

## Frontmatter slug

`slug` is an optional, language-neutral frontmatter field. It overrides the URL
derived from the file path; the locale prefix is added from the page language.

- Leading slashes are stripped: `slug: /guide/custom` becomes `guide/custom`.
- Segments cannot be `.`, `..`, or empty, and cannot contain `\`, `?`, or `#`, or a
  `.md`/`.mdx` extension.
- Docs slugs may contain multiple segments. Blog routes have one segment, so blog
  slugs must contain exactly one segment.
- Use the same slug on every translation of a page so language switching can find
  the matching page.
- Write literal, unencoded text: spaces become `%20`. Input that already contains
  percent sequences is encoded again, so `a%20b` becomes `a%2520b`.

When `slug` is unset, the slug is derived from the file path relative to the
collection root without the `.md`/`.mdx` extension. Docs also strip a trailing
`readme` segment so folder index pages map to the folder URL.

The static output requires a host that serves `out/` and uses `index.html` for
trailing-slash paths. Configure `404.html` at the hosting layer. Legacy `/zh/*`
and `/docs/*.md` URLs are intentionally unsupported and require no redirects or
rewrites; they should return 404.

## Static hosting requirements

- Serve `out/` as the document root, resolve trailing-slash directories to
  `index.html`, and preserve `_next/` unchanged.
- Return `out/404.html` with HTTP status `404` for unknown paths. Never use a SPA
  fallback that returns the home page with status `200`.
- Serve `api/search/docs.json` and `api/search/blog.json` as JSON, `llms.txt` as
  plain text, files under `llms.mdx/` as Markdown, `sitemap.xml`/`robots.txt` as
  XML/plain text, blog feeds as `application/rss+xml` or `application/atom+xml`,
  and OG images as PNG.
- Enable gzip or Brotli for HTML, JavaScript, CSS, JSON, text and Markdown files.
- Cache hashed files under `_next/static/` with
  `public, max-age=31536000, immutable`; revalidate HTML on each request.
- Do not cache `api/search/docs.json`, `api/search/blog.json`, `llms.txt`,
  `llms-full.txt` and `llms.mdx/` immutably across deployments. Use a short TTL
  or deployment-versioned URLs.
- If GitHub Pages is used, publish `.nojekyll` so `_next/` is not ignored.

## Explore

In the project, you can see:

- `lib/source.ts`: Code for content source adapter, [`loader()`](https://fumadocs.dev/docs/headless/source-api) provides the interface to access your content.
- `lib/content-links.ts`: Resolves relative Markdown links and images to page URLs or `public/` assets.
- `lib/frontmatter/slug.ts`: Parses and validates the language-neutral frontmatter `slug`.
- `lib/layout.shared.tsx`: Shared options for layouts, optional but preferred to keep.

| Route                               | Description                                 |
| ----------------------------------- | ------------------------------------------- |
| `app/(default)`                     | Chinese root layout and root-path routes.   |
| `app/(localized)/[lang]`            | English root layout and `/en` routes.       |
| `app/api/search/docs.json/route.ts` | Build-time static docs search index.        |
| `app/api/search/blog.json/route.ts` | Build-time static blog search index.        |
| `lib/pages`                         | Shared page views used by both route trees. |

### Fumadocs MDX

Collections are defined with the [Macro API](https://fumadocs.dev/docs/mdx/macro) in `lib/source.ts`.

Read the [Introduction](https://fumadocs.dev/docs/mdx) for further details.

## Learn More

To learn more about Next.js and Fumadocs, take a look at the following
resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js
  features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.
- [Fumadocs](https://fumadocs.dev) - learn about Fumadocs
