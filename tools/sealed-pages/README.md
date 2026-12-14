# Sealed pages

`sealed-pages` provides build-time AES-256-GCM encryption and browser-side Web Crypto
decryption for static sites. It has two publishing modes:

- **Fumadocs content metadata** (default): an `encrypted` field in `content/docs` or
  `content/blog` encrypts the body at build time and renders an unlock dialog on the original
  `/docs/...` or `/blog/...` route with the normal Fumadocs layout.
- **Standalone self-contained HTML**: compile a page to one HTML file and publish a separate
  reader at `/sealed/<page-id>/`.

Both modes use the same AES-256-GCM envelope format, keyring, and `#key=` URL fragment sharing.
No backend, database, or Worker is involved.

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
4. Watches `content/docs` and `content/blog` and refreshes staged stubs on changes.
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

`pnpm build` runs the content preparer, `next build` (static export to `out/`), and the standalone
sealed reader build. Content encryption produces:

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

### Security boundaries

- Public: title, description, navigation placement, tags, and other explicitly public frontmatter.
- Encrypted: body, heading hierarchy, table of contents, code blocks, tables, and embedded images.
- Ciphertext URLs, ciphertext sizes, and request timing remain observable.
- Encrypted pages never show Copy Markdown or the Open menu. GitHub source links, Git metadata, and
  comments are hidden by default; `site.encryptedPages` in `content/config.yaml` can opt into each
  surface. When the repository is public, exposing GitHub links can reveal the source file even
  while the rendered page stays locked.
- The key is used only in memory. It is not written to cookies, `localStorage`, or
  IndexedDB. The fragment is removed from the current history entry with
  `history.replaceState`.
- A wrong key, modified ciphertext, mismatched page identity, or mismatched build ID all produce
  the same generic unlock failure.
- A key blocks readers without the link; it cannot prevent an unlocked reader from copying or
  saving plaintext, and rotating a key cannot revoke already-copied plaintext.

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

Compilers provide the compiled HTML path and public metadata in `sealed-pages.config.mjs`:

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

Build only the standalone reader with:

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
- For content pages, the key is read only by the preparer. The dev runner strips
  `SEALED_PAGES_KEYRING` before starting Next.js. Do not expose the keyring to browser bundles or
  public build artifacts.

## Verification

```sh
pnpm sealed:test
pnpm types:check
SEALED_PAGES_KEYRING=.sealed/keys.json pnpm build
pnpm verify:static
```

The test suite covers AES-GCM interoperability, canonical key encoding, authenticated page and
revision binding, tamper rejection, self-contained input validation, key rotation, content
staging and stubs, metadata validation, supported Markdown/directives, local image embedding,
localized blog routes, and checks that published files contain neither plaintext nor embedded
asset bytes.
