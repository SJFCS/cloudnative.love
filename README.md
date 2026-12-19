# cloudnative.love

<p align="center">
<br>
<a href="https://cloudnative.love">🖥 Online Preview</a>
<br><br>
<a href="https://vercel.com/new/clone?repository-url=https://github.com/SJFCS/cloudnative.love/tree/main&project-name=cloudnative.love&repo-name=cloudnative.love" rel="nofollow"><img src="https://vercel.com/button" alt="Deploy with Vercel"></a>
<a href="https://app.netlify.com/start/deploy?repository=https://github.com/SJFCS/cloudnative.love" rel="nofollow"><img src="https://www.netlify.com/img/deploy/button.svg" alt="Deploy to Netlify"></a>
<a href="https://stackblitz.com/github/SJFCS/cloudnative.love" rel="nofollow"><img src="https://developer.stackblitz.com/img/open_in_stackblitz.svg" alt="Open in StackBlitz"></a>
</p>

notes, docs, blog and resume built with Next.js, Fumadocs, and Tailwind CSS. The site ships as a pure static export.

## Guides

You can directly modify the content directory of this project to build your own site. For a standalone documentation site, use the [site template](https://github.com/SJFCS/site_template); the template focuses on writing documentation only, not source code. See the [development preview](https://dev.cloudnative.love/).

## Development

```bash
mise run setup
pnpm install
pnpm dev
```

Open <http://localhost:3000>. The dev command prepares encrypted content, generates missing local keys in `.sealed/keys.json`, and watches `content/` for changes.

## Build

```bash
pnpm build   # static site + encrypted resume PDFs
pnpm serve   # preview out/ at http://localhost:3000
```

| Command           | Output                    | Keyring                    | Chrome |
| ----------------- | ------------------------- | -------------------------- | ------ |
| `pnpm build`      | Static site + resume PDFs | Yes                        | Yes    |
| `pnpm build:site` | Static site only          | Only for encrypted content | No     |

For a preview build that search engines should not index, run `pnpm build:noindex` (equivalent to `NEXT_PUBLIC_NOINDEX=true pnpm build`).

## Sealed pages

Encrypted docs, blog posts, and resume PDFs use build-time AES-256-GCM encryption. Keys live in `.sealed/keys.json` (gitignored); never commit or log them. See [`tools/sealed-pages/README.md`](tools/sealed-pages/README.md) for details.

```bash
pnpm sealed:key -- --page encrypted-blog-demo
pnpm sealed:list             # production-style share URLs
pnpm dev:sealed-list         # local keys and localhost URLs
pnpm sealed:list --current   # inspect out/ without modifying files
```

## Deployment

`pnpm build` writes the deployable static files to `out/`.

- Plain static site: Cloudflare Pages Git integration can run `pnpm build:site` and publish `out/`.
- With encrypted pages or resume PDFs: build locally with the keyring, then deploy `out/`.
