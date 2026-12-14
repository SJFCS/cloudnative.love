import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { extname, join, relative, resolve } from "node:path";
import { parse } from "yaml";

const outDir = resolve(process.env.STATIC_OUT_DIR ?? "out");
const contentConfig = parse(await readFile(join(process.cwd(), "content/config.yaml"), "utf8"));
const siteUrl = new URL(
  process.env.NEXT_PUBLIC_SITE_URL?.trim() || contentConfig.site?.url || "https://cloudnative.love",
);
const expectsNoIndex = process.env.NEXT_PUBLIC_NOINDEX === "true";
const failures = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

async function read(path) {
  return readFile(join(outDir, path), "utf8");
}

function localFile(pathname) {
  const decoded = decodeURIComponent(pathname);
  const relativePath = decoded.replace(/^\/+/, "");

  if (!relativePath) return join(outDir, "index.html");
  if (decoded.endsWith("/")) return join(outDir, relativePath, "index.html");

  const direct = join(outDir, relativePath);
  if (extname(relativePath)) return direct;
  if (existsSync(join(direct, "index.html"))) return join(direct, "index.html");
  return `${direct}.html`;
}

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(path)));
    } else {
      files.push(path);
    }
  }

  return files;
}

async function collectHtmlFiles(directory) {
  return (await collectFiles(directory)).filter((path) => path.endsWith(".html"));
}

function pathnameForHtmlFile(path) {
  const relativePath = relative(outDir, path).replaceAll("\\", "/");
  if (relativePath === "index.html") return "/";
  if (relativePath.endsWith("/index.html")) {
    return `/${relativePath.slice(0, -"index.html".length)}`;
  }
  return `/${relativePath}`;
}

function decodeHtml(value) {
  return value.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#x27;", "'");
}

function getAttribute(tag, name) {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  return match ? decodeHtml(match[1] ?? match[2]) : undefined;
}

function collectInternalReferences(html) {
  const references = [];

  for (const match of html.matchAll(/<script\b[^>]*>/gi)) {
    const src = getAttribute(match[0], "src");
    if (src) references.push(src);
  }

  const markup = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");

  for (const match of markup.matchAll(/<(?:a|link|img|source|video|audio|iframe)\b[^>]*>/gi)) {
    const tag = match[0];
    for (const attribute of ["href", "src", "poster"]) {
      const value = getAttribute(tag, attribute);
      if (value) references.push(value);
    }

    const srcset = getAttribute(tag, "srcset");
    if (srcset) {
      for (const candidate of srcset.split(",")) {
        const value = candidate.trim().split(/\s+/, 1)[0];
        if (value) references.push(value);
      }
    }
  }

  return references;
}

for (const path of [
  "index.html",
  "en/index.html",
  "docs/index.html",
  "en/docs/index.html",
  "blog/index.html",
  "en/blog/index.html",
  "blog/atom.xml",
  "blog/rss.xml",
  "en/blog/atom.xml",
  "en/blog/rss.xml",
  "404.html",
  "api/search/docs.json",
  "api/search/blog.json",
  "llms.txt",
  "llms-full.txt",
  "sitemap.xml",
  "robots.txt",
  "icon.svg",
  "og/home/image.png",
  "en/og/home/image.png",
  "sealed/index.html",
  "sealed/catalog.json",
]) {
  check(existsSync(join(outDir, path)), `missing required file: ${path}`);
}

const sealedCatalog = JSON.parse(await read("sealed/catalog.json"));
check(sealedCatalog.version === 1, "sealed/catalog.json must use catalog version 1");
check(Array.isArray(sealedCatalog.pages), "sealed/catalog.json pages must be an array");
for (const page of sealedCatalog.pages ?? []) {
  check(
    typeof page.pageId === "string" &&
      typeof page.title === "string" &&
      typeof page.readerUrl === "string",
    "every sealed catalog entry must include public identity and a reader URL",
  );
  check(
    page.readerUrl === `/sealed/${page.pageId}/` &&
      existsSync(join(outDir, "sealed", page.pageId, "index.html")),
    `sealed reader is missing for ${page.pageId}`,
  );
  check(
    !("envelopeUrl" in page) && !("ciphertext" in page),
    `sealed catalog entry exposes implementation storage details for ${page.pageId}`,
  );
}

const sealedContentManifestPath = join(process.cwd(), ".sealed", "manifest.json");
if (existsSync(sealedContentManifestPath)) {
  const sealedContentManifest = JSON.parse(await readFile(sealedContentManifestPath, "utf8"));
  for (const page of sealedContentManifest.pages ?? []) {
    const pageFile = localFile(page.route);
    check(existsSync(pageFile), `missing encrypted page HTML for ${page.route}`);
    if (existsSync(pageFile)) {
      const html = await readFile(pageFile, "utf8");
      check(
        html.includes('data-sealed-document=""'),
        `encrypted page does not render the unlock component: ${page.route}`,
      );
      check(
        html.includes('data-encrypted-document-chrome=""'),
        `encrypted page is missing its lock/decrypt chrome: ${page.route}`,
      );
      check(
        html.includes(page.ciphertextUrl),
        `encrypted page does not reference its ciphertext: ${page.route}`,
      );
    }

    const ciphertextFile = join(outDir, page.ciphertextUrl.replace(/^\/+/, ""));
    check(existsSync(ciphertextFile), `missing encrypted ciphertext: ${page.ciphertextUrl}`);
    if (existsSync(ciphertextFile)) {
      const hash = createHash("sha256")
        .update(await readFile(ciphertextFile))
        .digest("hex");
      check(
        hash === page.ciphertextHash,
        `encrypted ciphertext hash mismatch: ${page.ciphertextUrl}`,
      );
    }
  }
}

for (const [page, imagePath] of [
  ["index.html", "/og/home/image.png"],
  ["en/index.html", "/en/og/home/image.png"],
]) {
  const html = await read(page);
  const expectedImage = new URL(imagePath, siteUrl).toString();
  const ogImage = html.match(/<meta property="og:image" content="([^"]*)"/)?.[1];
  const twitterCard = html.match(/<meta name="twitter:card" content="([^"]*)"/)?.[1];
  const twitterImage = html.match(/<meta name="twitter:image" content="([^"]*)"/)?.[1];

  check(ogImage === expectedImage, `${page} must set og:image to ${expectedImage}`);
  check(twitterCard === "summary_large_image", `${page} must use summary_large_image`);
  check(twitterImage === expectedImage, `${page} must set twitter:image to ${expectedImage}`);
}

check(!existsSync(join(outDir, "zh")), "legacy output directory out/zh must not exist");
check(!existsSync(join(outDir, "api/dev-config")), "development API must not exist in out/");
check(!existsSync(join(outDir, "api/dev-giscus")), "development API must not exist in out/");
const legacyMarkdownOutputs = (
  await Promise.all(
    ["docs", "blog"].map(async (directory) => {
      const files = await collectFiles(join(outDir, directory));
      return files.filter((path) => path.endsWith(".md"));
    }),
  )
)
  .flat()
  .map((path) => relative(outDir, path));
check(
  legacyMarkdownOutputs.length === 0,
  `legacy Markdown URL outputs must not exist: ${legacyMarkdownOutputs.join(", ")}`,
);

const sitemap = await read("sitemap.xml");
const sitemapUrls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) =>
  decodeHtml(match[1]),
);
const uniqueSitemapUrls = new Set(sitemapUrls);

check(sitemapUrls.length > 0, "sitemap.xml must contain at least one URL");
check(sitemapUrls.length === uniqueSitemapUrls.size, "sitemap.xml must not contain duplicate URLs");

for (const value of sitemapUrls) {
  const url = new URL(value);
  check(url.origin === siteUrl.origin, `sitemap URL has unexpected origin: ${value}`);
  check(!url.pathname.startsWith("/zh"), `sitemap URL points to unsupported /zh path: ${value}`);
  check(existsSync(localFile(url.pathname)), `sitemap URL has no static file: ${value}`);

  const htmlPath = localFile(url.pathname);
  if (!existsSync(htmlPath) || !htmlPath.endsWith(".html")) continue;

  const html = await readFile(htmlPath, "utf8");
  const title = html.match(/<title>(.*?)<\/title>/)?.[1];
  const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1];
  const canonical = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
  const ogUrl = html.match(/<meta property="og:url" content="([^"]*)"/)?.[1];
  const alternateLinks = [...html.matchAll(/<link\b[^>]*\brel=["']alternate["'][^>]*>/gi)].map(
    (match) => match[0],
  );
  const alternateUrls = new Map(
    alternateLinks
      .map((tag) => [getAttribute(tag, "hrefLang"), getAttribute(tag, "href")])
      .filter(([language, href]) => Boolean(language && href)),
  );
  const lang = html.match(/<html lang="([^"]*)"/)?.[1];
  const expectsEnglish = new URL(value).pathname.startsWith("/en/");
  const chinesePath = expectsEnglish
    ? new URL(value).pathname.replace(/^\/en(?=\/|$)/, "") || "/"
    : new URL(value).pathname;
  const englishPath = expectsEnglish
    ? new URL(value).pathname
    : `/en${new URL(value).pathname === "/" ? "/" : new URL(value).pathname}`;
  const chineseUrl = new URL(chinesePath, siteUrl).toString();
  const englishUrl = new URL(englishPath, siteUrl).toString();
  const defaultUrl = uniqueSitemapUrls.has(chineseUrl) ? chineseUrl : englishUrl;

  check(Boolean(title), `missing title: ${value}`);
  check(Boolean(description), `missing description: ${value}`);
  check(canonical === value, `canonical mismatch for ${value}: ${canonical ?? "missing"}`);
  check(ogUrl === value, `og:url mismatch for ${value}: ${ogUrl ?? "missing"}`);
  check(alternateUrls.get("x-default") === defaultUrl, `missing or invalid x-default: ${value}`);
  if (uniqueSitemapUrls.has(chineseUrl)) {
    check(alternateUrls.get("zh-CN") === chineseUrl, `invalid zh-CN alternate: ${value}`);
  }
  if (uniqueSitemapUrls.has(englishUrl)) {
    check(alternateUrls.get("en") === englishUrl, `invalid en alternate: ${value}`);
  }
  check(lang === (expectsEnglish ? "en" : "zh"), `html lang mismatch: ${value}`);
  if (expectsNoIndex) {
    check(
      html.includes('<meta name="robots" content="noindex, nofollow"'),
      `preview page must be noindex: ${value}`,
    );
  } else {
    check(!html.includes('name="robots" content="noindex'), `indexable page is noindex: ${value}`);
  }
}

const robots = await read("robots.txt");
if (expectsNoIndex) {
  check(robots.includes("Disallow: /"), "preview robots.txt must disallow all crawling");
} else {
  check(
    robots.includes(`Sitemap: ${new URL("/sitemap.xml", siteUrl).toString()}`),
    "robots.txt must reference sitemap.xml",
  );
  check(robots.includes("Disallow: /api/"), "robots.txt must disallow the search API");
}

const llms = await read("llms.txt");
check(llms.includes("](/llms.mdx/blog/"), "llms.txt must include Chinese blog pages");
check(llms.includes("](/llms.mdx/en/blog/"), "llms.txt must include English blog pages");

const rss = await read("blog/rss.xml");
const atom = await read("blog/atom.xml");
check(rss.includes('<rss version="2.0"'), "blog/rss.xml must be an RSS 2.0 feed");
check(
  atom.includes('<feed xmlns="http://www.w3.org/2005/Atom"'),
  "blog/atom.xml must be an Atom feed",
);
check(
  (await read("blog/index.html")).includes(
    `<link rel="alternate" type="application/rss+xml" href="${new URL("/blog/rss.xml", siteUrl).toString()}"`,
  ),
  "blog page must advertise the RSS feed",
);

const notFound = await read("404.html");
check(notFound.includes('<meta name="robots" content="noindex"/>'), "404.html must be noindex");

const docsSearchIndex = JSON.parse(await read("api/search/docs.json"));
const blogSearchIndex = JSON.parse(await read("api/search/blog.json"));
const docsSearchDocuments = Object.values(docsSearchIndex.docs?.docs ?? {});
const blogSearchDocuments = Object.values(blogSearchIndex.docs?.docs ?? {});
const searchDocuments = [...docsSearchDocuments, ...blogSearchDocuments];
check(docsSearchDocuments.length > 0, "docs search index must contain documents");
check(blogSearchDocuments.length > 0, "blog search index must contain documents");
check(
  searchDocuments.every((doc) => doc.locale === "zh" || doc.locale === "en"),
  "search index contains an unexpected locale",
);
check(
  searchDocuments.every((doc) => !doc.url?.startsWith("/zh")),
  "search index contains an unsupported /zh URL",
);
check(
  docsSearchDocuments.every(
    (doc) => doc.url?.startsWith("/docs") || doc.url?.startsWith("/en/docs"),
  ),
  "docs search index contains non-docs pages",
);
check(
  blogSearchDocuments.every(
    (doc) => doc.url?.startsWith("/blog") || doc.url?.startsWith("/en/blog"),
  ),
  "blog search index contains non-blog pages",
);
check(
  docsSearchDocuments.some((doc) => doc.url?.startsWith("/docs") && doc.tags?.includes("guide")),
  "docs search index is missing Chinese docs",
);
check(
  docsSearchDocuments.some((doc) => doc.url?.startsWith("/en/docs") && doc.tags?.includes("guide")),
  "docs search index is missing English docs",
);
check(
  docsSearchDocuments.some((doc) => doc.tags?.includes("nextjs")),
  "docs search index is missing variant tags",
);
check(
  blogSearchDocuments.some((doc) => doc.tags?.includes("Fumadocs") && doc.tags?.includes("Guide")),
  "blog search index is missing blog tag data",
);

const htmlFiles = await collectHtmlFiles(outDir);
let internalLinks = 0;

for (const file of htmlFiles) {
  const html = await readFile(file, "utf8");
  const route = pathnameForHtmlFile(file);

  for (const raw of collectInternalReferences(html)) {
    if (
      raw.startsWith("#") ||
      raw.startsWith("http:") ||
      raw.startsWith("https:") ||
      raw.startsWith("//") ||
      raw.startsWith("data:") ||
      raw.startsWith("mailto:") ||
      raw.startsWith("tel:") ||
      raw.startsWith("javascript:")
    ) {
      continue;
    }

    const url = new URL(raw, new URL(route, "https://static.invalid"));
    if (url.origin !== "https://static.invalid") continue;

    internalLinks++;
    check(
      existsSync(localFile(url.pathname)),
      `broken internal link in ${route}: ${raw} -> ${localFile(url.pathname)}`,
    );
  }
}

if (failures.length > 0) {
  console.error(`Static verification failed with ${failures.length} issue(s):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(
    `Verified ${sitemapUrls.length} sitemap URLs, ${htmlFiles.length} HTML files, ${internalLinks} internal links, and ${searchDocuments.length} search records.`,
  );
}
