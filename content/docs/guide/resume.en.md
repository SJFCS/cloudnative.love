---
title: Resume page
description: Maintain the /resume/ resume and certificate wall, development editor, encrypted PDFs, and share links
---

[resume](/resume/) (#key=6qs3h8KzOK7mEPEEaS8QQ9149h5Iu3hz-dnV7N41QB4) is a standalone encrypted page: the same card can flip between "Resume" and "Certificate
wall" sides. Resume content comes from `content/resume.yaml`; the profile, certificates, and footer
come from `content/certificates.yaml`. The page and PDFs are encrypted at build time by default,
and only readers with a `#key=` share link or who enter the key on the page can view the content.

For encryption principles and general configuration, see
[Encrypted static pages](./encrypted-pages.mdx).

## Source files

| File                            | Purpose                                                  |
| ------------------------------- | -------------------------------------------------------- |
| `content/certificates.yaml`     | `encrypted.id`, profile, certificate list, and footer    |
| `content/resume.yaml`           | Resume metadata, experience sections, closing, and style |
| `content/assets/resume/images/` | Local images such as the avatar and certificate scans    |

The source YAML and source images are stored as plaintext in the repository; only the generated
ciphertext and public metadata are published to the site. The source directory, backups, and
repository permissions still need to be managed as private content.

## content/certificates.yaml

```yaml
encrypted:
  id: resume

profile:
  name: Sample User
  latin: Demo User
  role: DevOps Engineer
  intro: A short personal introduction.
  avatar: assets/resume/images/avatar.png
  avatarAlt: Avatar of Sample User
  focus:
    - Cloud Native
    - Linux
  links:
    - icon: lucide:mail
      label: demo@example.com
      href: mailto:demo@example.com

certificates:
  - title: Sample Certificate
    subtitle: Demo placeholder
    date: 2026-01
    image: assets/resume/images/cert-placeholder.jpg
    url: https://example.com/cert

footer:
  label: Let's Chat.
  email: demo@example.com
  note: Thanks for reading.
```

Field reference:

- `encrypted.id`: Required, 1–63 lowercase letters, digits, or inner hyphens; currently fixed to `resume`.
- `profile`: Required. `name` and `role` are required; `latin`, `intro`, `avatar`, and `avatarAlt` are optional; `focus` allows up to 12 items; `links` allows up to 10 entries.
- `profile.links[]`: `label` and `href` are required; `icon` is optional and defaults to `lucide:link`; `href` supports `http`, `https`, `mailto`, and `tel`.
- `certificates`: Up to 200 entries. `title` and `image` are required; `subtitle`, `date`, and `url` are optional; `url` only allows `http` / `https`.
- `footer`: Optional; supports `label`, `email`, and `note`.
- `sections` and `next` are not allowed; the resume body must be written in `content/resume.yaml`.
- Unknown fields are rejected by validation and are not silently ignored.

## content/resume.yaml

```yaml
metadata:
  name: Sample User
  email: demo@example.com
  github: example
  blog: example.com
  # phone: ${PHONE}
  # photo: assets/resume/images/avatar.png

sections:
  - title: Work Experience
    icon: lucide:briefcase
    entries:
      - title: Sample Tech
        subtitle: Cloud Native Engineer
        date: July 2022 - Present
        items:
          - label: Platform engineering
            children:
              - Manage test environments with Kubernetes and Helm.
          - Write delivery scripts to reduce repetitive deployment work.

closing:
  text: Thanks for reading.

style:
  pageWidth: 840
  fontFamily:
    zh: "PingFang SC"
    en: "Helvetica Neue"
```

Field reference:

- `metadata`: Required. `name` is required; `age` is an integer from 1–150; `phone`, `email`, and `photo` are optional; `github` accepts a username or `http(s)` URL; `blog` accepts a domain/path or `http(s)` URL.
- `sections`: Up to 30 sections. Each `title` is required; `description` and `icon` are optional; choose either `entries` or `items`.
- `entries`: Up to 50 entries. Each entry can use `title`, `subtitle`, `date`, `description`, `icon`, `items`, `url`, and `image`; `url` only allows `http` / `https`.
- `items`: Hierarchical list; each item can be a string, `{ text: "..." }`, or `{ label: "...", children: [...] }`; nesting is limited to 5 levels.
- `closing`: Optional; when `closing` is present, `text` is required and is displayed centered at the end of the resume.
- The root only accepts `metadata`, `sections`, `closing`, and `style`; unknown fields cause errors.

### Layout style

`style` is optional; omitted fields use their defaults. It mainly controls the web page and
long-page PDFs (`original`, `card`); the A4 PDF keeps a fixed paper size and compact type but
applies the selected font families.

| Field           | Default          | Range / notes                                                                                     |
| --------------- | ---------------- | ------------------------------------------------------------------------------------------------- |
| `pageWidth`     | 840              | Integer from 720–920, applied to the web page and long-page PDFs                                  |
| `fontFamily.zh` | `PingFang SC`    | A concrete font family name, not a generic CSS keyword such as `sans-serif`                       |
| `fontFamily.en` | `Helvetica Neue` | A concrete font family name; legacy semantic IDs such as `yahei` or `system-mono` are not allowed |

`lineHeight` supports `name`, `meta`, `sectionTitle`, `entryTitle`, `body`, and `list`:

| Key            | Default | Range   |
| -------------- | ------- | ------- |
| `name`         | 1.15    | 0.5–1.8 |
| `meta`         | 1.5     | 0.5–2.2 |
| `sectionTitle` | 1.3     | 0.5–2   |
| `entryTitle`   | 1.5     | 0.5–2   |
| `body`         | 1.75    | 0.5–2.4 |
| `list`         | 1.75    | 0.5–2.4 |

`fontSize` is in pixels:

| Key             | Default | Range |
| --------------- | ------- | ----- |
| `name`          | 36      | 24–60 |
| `meta`          | 16      | 11–24 |
| `sectionTitle`  | 22      | 16–36 |
| `entryTitle`    | 18      | 13–28 |
| `entrySubtitle` | 15      | 11–24 |
| `entryDate`     | 13      | 9–18  |
| `body`          | 16      | 11–24 |
| `description`   | 14      | 10–22 |
| `list`          | 16      | 11–24 |
| `closing`       | 14      | 10–20 |

In the development environment, the "Fonts & sizes" and "Spacing sliders" controls in the
bottom-right corner of the page can preview and save these values directly.

## Images, icons, and rich text

- **Images**: Can only be placed under `content/assets/resume/images/` and written in YAML as `assets/resume/images/...`. Supports PNG, JPEG, GIF, WebP, and AVIF; at most 4 MiB per image and 24 MiB total; remote images and paths outside the directory are rejected. Images are validated by file signature and embedded into the encrypted payload.
- **Icons**: Both `icon` fields in YAML and `<icon prefix:name>` in rich text use full Iconify IDs, such as `lucide:terminal` or `simple-icons:go`. Icons are fetched from the Iconify API, validated, and embedded into the ciphertext during prepare or build, and cached in `.sealed/resume-icon-cache.json`; adding an uncached icon requires network access.
- **Rich text**: Titles, descriptions, and entry text support `**bold**`, `[label](url)`, and `<icon prefix:name>`; raw HTML other than `<icon>` is rejected.
- **Environment variables**: Strings in `content/resume.yaml` support `${VAR}` (for example, `phone: ${PHONE}`). Development preview, the editor, and `pnpm types:check` preserve missing placeholders; `pnpm build` and `pnpm sealed:prepare` fail directly when a variable is missing.

## Development and editing

```sh
pnpm dev
```

`pnpm dev` automatically generates the missing `resume` key, prepares the ciphertext and PDFs, and
prints a preview URL with the key:

```text
http://localhost:3000/resume/#key=<base64url>
```

To preview real contact details, pass the variable to the command, for example
`PHONE=+86-... pnpm dev`.

### In-page development tools

After unlocking, the `/resume/` page shows three tools in the bottom-right corner only in
development:

- `Edit YAML`: Opens the YAML source editor.
- `Fonts & sizes`: Selects Chinese and English fonts and adjusts font sizes.
- `Spacing sliders`: Adjusts line height, page width, and other layout parameters.

These tools preview changes immediately, but only write to `content/resume.yaml` after clicking
save; production pages and PDFs do not show them.

### Standalone editor

In development you can also open `http://localhost:3000/resume/edit/`:

- Edits `content/resume.yaml` by default, and can switch to `content/certificates.yaml`.
- Opening `http://localhost:3000/resume/edit/?file=certificates` shows `content/certificates.yaml` directly.
- Before saving, validates YAML, image references, and SHA-256 revision (to detect concurrent edits); after validation, writes back atomically and preserves existing comments.
- `Ctrl/Command + /` toggles comments; `Tab` / `Shift+Tab` indents or outdents by two spaces; supports undo and redo.
- `/resume/edit/` and `/api/dev-resume/*` exist only in development and are not included in the static export.

## Page and PDFs

The unlocked `/resume/` is a card that can be flipped between two sides:

- `?view=01` opens the resume side; `?view=02` opens the certificate wall.
- Without `view`, the resume side opens by default; if `resume.yaml` has no sections, the certificate wall opens by default.

`pnpm build` generates three encrypted PDFs after building the site, containing only the resume
content, not the certificate wall, site toolbar, page controls, or card header:

- `original`: Single-page tall image using the web color scheme, without the card border.
- `card`: Single-page tall image keeping the card's rounded corners, shadow, and background.
- `a4`: A4 paper, 12 mm margins, compact print layout.

PDFs are encrypted with the same `resume` key and published under `/sealed-resume-pdf/v1/...`;
the browser downloads and decrypts them only after unlocking, and plaintext PDFs are never written
to `public/` or `out/`.

Related commands:

```sh
pnpm build:site     # generate the static site and ciphertext under out/
pnpm sealed:pdf     # regenerate the three PDFs separately from out/
pnpm sealed:pdf:stats  # inspect the published PDFs' fonts, Type 3 usage, images, and sizes
```

Generating PDFs requires Chrome or Chromium; by default common paths are searched automatically,
or you can specify the executable with `CHROME_PATH`.

`/resume/` is excluded from `sitemap.xml` and `llms.txt` and has `noindex, nofollow`. When
deploying, keep the `X-Robots-Tag` and `Referrer-Policy: no-referrer` configured for `/resume`,
`/sealed-resume-pdf/*`, and similar paths in `public/_headers`.

## Keys and sharing

The default keyring is `.sealed/keys.json` (ignored by Git). `pnpm dev` fills in a missing `resume`
key automatically; to create or rotate it manually:

```sh
pnpm sealed:key -- --page resume
pnpm sealed:key -- --page resume --replace
```

`--replace` generates a new key and invalidates old share links; existing ciphertext is updated on
the next build, and old links cannot unlock the new build.

`pnpm build` reads `.sealed/keys.json` by default. When the key is missing, the build fails directly
instead of falling back to plaintext; to use another keyring, specify it explicitly:

```sh
SEALED_PAGES_KEYRING=.sealed/keys.json pnpm build
```

Normally you should use a persistent keyring; if each build generates temporary keys, later builds
cannot match links that have already been shared.

Generate a share link or list all encrypted page URLs:

```sh
pnpm sealed:link -- --page resume --path /resume/ --url https://cloudnative.love
pnpm dev:sealed-list                 # local URLs, development semantics
pnpm sealed:list                     # production URLs
pnpm sealed:list --current --no-key  # redacted check of the current out/ export
```

The `#key=` in a share link exists only in the URL fragment, is not sent in HTTP requests, and is
immediately removed from the address bar via `history.replaceState` after the browser reads it.
The key exists only in page memory and is not written to cookies, `sessionStorage`, or IndexedDB.
Refreshing or clicking "Lock" requires re-entering the key. A share link is equivalent to a
password; do not paste it into public logs or public repositories.

## Switches

Control encryption and the resume feature in `content/config.yaml`:

```yaml title="content/config.yaml"
site:
  encryption:
    enabled: true # global encryption switch
  resume:
    enabled: true # /resume/, PDFs, editor, and related APIs
```

- `resume.enabled: true` requires `encryption.enabled: true`; when disabling encryption, you must also set `resume.enabled: false`.
- When `encryption.enabled: false`, normal docs with `encrypted` are built as plaintext, and resume preparation is skipped.
- When only `resume.enabled: false` is set, normal encrypted docs are unaffected; `/resume/`, PDFs, the development editor, and related APIs are skipped, and old resume artifacts are cleaned up.

## Security boundary

- Public before encryption: the `/resume/` route, general page metadata, ciphertext URLs, page identity, and build ID.
- Encrypted content: profile, contact details, avatar, resume body, certificate titles and scans, footer, and PDF body.
- `content/resume.yaml`, `content/certificates.yaml`, and `content/assets/resume/images/` are always plaintext in the repository; manage them as private source.
- Readers who have unlocked the page can still copy or save the plaintext; rotating the key can only stop old links from unlocking it and cannot recall saved content.
- The static export does not include `/resume/edit`, `/api/dev-resume`, source YAML, plaintext source images, or plaintext PDFs.
