# cloudnative.love

This is a Next.js application generated with
[Create Fumadocs](https://github.com/fuma-nama/fumadocs).

Run the development server:

```bash
pnpm dev
```

Open <http://localhost:3000> with your browser to see the result.

`pnpm dev` runs `next dev` directly. The development theme panel saves changes through
the same-origin `/api/dev-config` Route Handler in
`app/api/dev-config/route.dev.ts`. The `.dev.ts` route is only registered while the
development server is running and is excluded from production builds.

## Deployment

Production uses `https://cloudnative.love` and is a pure static export.

```bash
pnpm build
pnpm start
```

`pnpm build` writes the site to `out/`. `pnpm start` (or `pnpm preview`) serves that
directory locally at <http://localhost:4173>.

### Environment

| Variable               | Default                    | Purpose                                                                            |
| ---------------------- | -------------------------- | ---------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL` | `https://cloudnative.love` | Base URL for canonical, hreflang, Open Graph, sitemap and robots.                  |
| `NEXT_PUBLIC_NOINDEX`  | unset                      | Set to `true` for preview builds to add `noindex` and disallow crawling in robots. |
| `STATIC_OUT_DIR`       | `out`                      | Override the directory inspected by `pnpm verify:static`.                          |

`NEXT_PUBLIC_*` values are inlined at build time. Set them before `pnpm build`, not
only when starting the static file server.

A clean build currently fetches the Inter font from `fonts.googleapis.com` through
`next/font/google`. The build environment therefore needs outbound network access,
or the font should be switched to a local/self-hosted copy.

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
- `/zh/...` is intentionally not generated.
- Locale switching between root layouts performs a full page reload.
- Search downloads `/api/search.json` and filters it in the browser.
- Markdown copies and `llms.txt` links use `/llms.mdx/...`, not request-time rewrites.

The static output requires a host that serves `out/` and uses `index.html` for
trailing-slash paths. Configure `404.html` at the hosting layer. Legacy `/zh/*`
and `/docs/*.md` URLs are intentionally unsupported and require no redirects or
rewrites; they should return 404.

## Static hosting requirements

- Serve `out/` as the document root, resolve trailing-slash directories to
  `index.html`, and preserve `_next/` unchanged.
- Return `out/404.html` with HTTP status `404` for unknown paths. Never use a SPA
  fallback that returns the home page with status `200`.
- Serve `api/search.json` as JSON, `llms.txt` as plain text, files under
  `llms.mdx/` as Markdown, `sitemap.xml`/`robots.txt` as XML/plain text, and OG
  images as PNG.
- Enable gzip or Brotli for HTML, JavaScript, CSS, JSON, text and Markdown files.
- Cache hashed files under `_next/static/` with
  `public, max-age=31536000, immutable`; revalidate HTML on each request.
- Do not cache `api/search.json`, `llms.txt`, `llms-full.txt` and `llms.mdx/`
  immutably across deployments. Use a short TTL or deployment-versioned URLs.
- If GitHub Pages is used, publish `.nojekyll` so `_next/` is not ignored.

## Explore

In the project, you can see:

- `lib/source.ts`: Code for content source adapter, [`loader()`](https://fumadocs.dev/docs/headless/source-api) provides the interface to access your content.
- `lib/layout.shared.tsx`: Shared options for layouts, optional but preferred to keep.

| Route                          | Description                                 |
| ------------------------------ | ------------------------------------------- |
| `app/(default)`                | Chinese root layout and root-path routes.   |
| `app/(localized)/[lang]`       | English root layout and `/en` routes.       |
| `app/api/search.json/route.ts` | Build-time static search index.             |
| `lib/pages`                    | Shared page views used by both route trees. |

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
