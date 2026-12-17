import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getBlogAuthorRegistry } from "@/lib/authors-config";
import { getPosts, getTagPosts, getTags } from "@/lib/blog";
import { getContentConfig } from "@/lib/content-config";
import { getGitFileInfo } from "@/lib/git-file-info";
import type { GitHubContentSource } from "@/lib/github";
import { i18n } from "@/lib/i18n";
import { getOgImageCacheKey } from "@/lib/og/cache";
import { blogSource, getDocsPageTree, source } from "@/lib/source";
import { toSourceContentPath } from "@/lib/staged-content";
import { getBuildCodeHash } from "./runtime";

const FINGERPRINT_SCHEMA = "cloudnative-route-cache-v1";

interface SourcePageIdentity {
  url: string;
  absolutePath?: string;
}

interface SourcePageWithData extends SourcePageIdentity {
  data: {
    title: string;
    description?: string;
  };
}

interface BlogPostData {
  post: ReturnType<typeof getPosts>[number];
  source: string;
  sealed: string;
}

const sourceHashCache = new Map<string, string>();
const gitHashCache = new Map<string, string>();
const docsTreeHashCache = new Map<string, string>();
const blogPostDataCache = new Map<string, BlogPostData[]>();
const blogCorpusHashCache = new Map<string, string>();
const llmsFingerprintCache = new Map<string, string>();
let sealedRoutes: Map<string, string> | undefined;
let docsRouteMapHash: string | undefined;
let blogSlugRouteMapHash: string | undefined;
let blogTagRouteMapHash: string | undefined;
let llmsPageMap: Map<string, SourcePageIdentity> | undefined;

export function getSourceContentHash(absolutePath: string | undefined): string {
  const sourcePath = toSourceContentPath(absolutePath) ?? absolutePath;
  if (!sourcePath) return "";

  const target = resolve(sourcePath);
  const cached = sourceHashCache.get(target);
  if (cached !== undefined) return cached;

  let hash = "missing";
  try {
    hash = createHash("sha256").update(readFileSync(target)).digest("hex");
  } catch {
    // A missing source should still produce a stable fingerprint.
  }
  sourceHashCache.set(target, hash);
  return hash;
}

export function getGitFingerprint(
  absolutePath: string | undefined,
  source?: GitHubContentSource,
): string {
  const sourcePath = toSourceContentPath(absolutePath) ?? absolutePath;
  if (!sourcePath) return "";

  const target = resolve(sourcePath);
  const cached = gitHashCache.get(target);
  if (cached !== undefined) return cached;

  const info = getGitFileInfo(sourcePath, source);
  const hash = info ? sha256String(JSON.stringify(info)) : "";
  gitHashCache.set(target, hash);
  return hash;
}

export function getDocsPageFingerprint(lang: string, page: SourcePageIdentity): string {
  return sha256String(
    JSON.stringify({
      schema: FINGERPRINT_SCHEMA,
      code: getBuildCodeHash(),
      url: page.url,
      source: getSourceContentHash(page.absolutePath),
      git: getGitFingerprint(page.absolutePath, "docs"),
      sealed: getSealedRouteHash(page.url),
      tree: getDocsTreeHash(lang),
      routes: getDocsRouteMapHash(),
    }),
  );
}

export function getBlogPostFingerprint(lang: string, page: SourcePageIdentity): string {
  return sha256String(
    JSON.stringify({
      schema: FINGERPRINT_SCHEMA,
      code: getBuildCodeHash(),
      url: page.url,
      source: getSourceContentHash(page.absolutePath),
      git: getGitFingerprint(page.absolutePath, "blog"),
      sealed: getSealedRouteHash(page.url),
      corpus: getBlogCorpusHash(lang),
      routes: getBlogSlugRouteMapHash(),
    }),
  );
}

export function getBlogTagFingerprint(lang: string, tagName: string): string {
  const data = getBlogPostData(lang);
  const result = getTagPosts(
    data.map(({ post }) => post),
    tagName,
  );
  const taggedUrls = new Set(result?.posts.map((post) => post.url) ?? []);
  const tagged = data
    .filter(({ post }) => taggedUrls.has(post.url))
    .map(({ post, source: sourceHash, sealed }) => [post.url, sourceHash, sealed])
    .sort((left, right) => String(left[0]).localeCompare(String(right[0])));

  return sha256String(
    JSON.stringify({
      schema: FINGERPRINT_SCHEMA,
      code: getBuildCodeHash(),
      lang,
      tag: result?.tag.name ?? tagName,
      tagUrl: result?.tag.url ?? "",
      posts: tagged,
      routes: getBlogTagRouteMapHash(),
    }),
  );
}

export async function getOgPageFingerprint(page: SourcePageWithData): Promise<string> {
  return getOgImageCacheKey({
    seed: page.url,
    title: page.data.title,
    description: page.data.description,
    site: getContentConfig().site.title,
  });
}

export function getLlmsFingerprint(file: string): string {
  const cached = llmsFingerprintCache.get(file);
  if (cached !== undefined) return cached;

  const normalized = safeDecodeURI(file);
  const page = getLlmsPageMap().get(file) ?? getLlmsPageMap().get(normalized);
  let fingerprint: string;

  if (page) {
    fingerprint = sha256String(
      JSON.stringify({
        schema: FINGERPRINT_SCHEMA,
        code: getBuildCodeHash(),
        file,
        url: page.url,
        source: getSourceContentHash(page.absolutePath),
        sealed: getSealedRouteHash(page.url),
      }),
    );
  } else {
    const section = parseLlmsSectionFile(normalized);
    if (section) {
      const pages =
        section.collection === "docs"
          ? source
              .getPages(section.lang)
              .filter((page) => isInSection(page.url, section.sectionUrl))
          : blogSource
              .getPages(section.lang)
              .filter((page) => isInSection(page.url, section.sectionUrl));
      const corpus = pages
        .map((page) => [
          page.url,
          getSourceContentHash(page.absolutePath),
          getSealedRouteHash(page.url),
        ])
        .sort((left, right) => String(left[0]).localeCompare(String(right[0])));

      fingerprint = sha256String(
        JSON.stringify({
          schema: FINGERPRINT_SCHEMA,
          code: getBuildCodeHash(),
          file,
          collection: section.collection,
          lang: section.lang,
          tree: section.collection === "docs" ? getDocsTreeHash(section.lang) : undefined,
          corpus: section.collection === "blog" ? getBlogCorpusHash(section.lang) : undefined,
          pages: corpus,
        }),
      );
    } else {
      const blogCorpus = Object.fromEntries(
        i18n.languages.map((lang) => [lang, getBlogCorpusHash(lang)]),
      );
      fingerprint = sha256String(
        JSON.stringify({
          schema: FINGERPRINT_SCHEMA,
          code: getBuildCodeHash(),
          file,
          docs: getDocsRouteMapHash(),
          blog: blogCorpus,
        }),
      );
    }
  }

  llmsFingerprintCache.set(file, fingerprint);
  return fingerprint;
}

export function getLlmsOutputPath(file: string): string {
  const decoded = safeDecodeURI(file);
  const combined = `/llms.mdx${decoded}`;
  return combined
    .split("/")
    .filter(Boolean)
    .map((segment) =>
      segment.replace(/([/#?\\]|%(?:2f|23|3f|5c))/gi, (value) => encodeURIComponent(value)),
    )
    .join("/");
}

function getDocsTreeHash(lang: string): string {
  const cached = docsTreeHashCache.get(lang);
  if (cached !== undefined) return cached;

  const hash = getDocsPageTree(lang).$id;
  docsTreeHashCache.set(lang, hash);
  return hash;
}

function getDocsRouteMapHash(): string {
  if (docsRouteMapHash) return docsRouteMapHash;

  const entries = source
    .getPages()
    .map((page) => [
      page.locale ?? i18n.defaultLanguage,
      page.url,
      page.slugs.join("/"),
      toSourceContentPath(page.absolutePath) ?? "",
    ])
    .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
  docsRouteMapHash = sha256String(JSON.stringify(entries));
  return docsRouteMapHash;
}

function getBlogPostData(lang: string): BlogPostData[] {
  const cached = blogPostDataCache.get(lang);
  if (cached) return cached;

  const pages = blogSource.getPages(lang);
  const pagesByUrl = new Map(pages.map((page) => [page.url, page] as const));
  const posts = getPosts(pages, getBlogAuthorRegistry());
  const data = posts.map((post) => ({
    post,
    source: getSourceContentHash(pagesByUrl.get(post.url)?.absolutePath),
    sealed: getSealedRouteHash(post.url),
  }));
  blogPostDataCache.set(lang, data);
  return data;
}

function getBlogCorpusHash(lang: string): string {
  const cached = blogCorpusHashCache.get(lang);
  if (cached) return cached;

  const hash = sha256String(
    JSON.stringify(
      getBlogPostData(lang)
        .map(({ post, source: sourceHash, sealed }) => [post.url, sourceHash, sealed])
        .sort((left, right) => String(left[0]).localeCompare(String(right[0]))),
    ),
  );
  blogCorpusHashCache.set(lang, hash);
  return hash;
}

function getBlogSlugRouteMapHash(): string {
  if (blogSlugRouteMapHash) return blogSlugRouteMapHash;

  const entries: string[][] = [];
  for (const lang of i18n.languages) {
    for (const page of blogSource.getPages(lang)) {
      entries.push([lang, page.url, page.slugs.join("/")]);
    }
  }
  entries.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
  blogSlugRouteMapHash = sha256String(JSON.stringify(entries));
  return blogSlugRouteMapHash;
}

function getBlogTagRouteMapHash(): string {
  if (blogTagRouteMapHash) return blogTagRouteMapHash;

  const registry = getBlogAuthorRegistry();
  const entries: string[][] = [];
  for (const lang of i18n.languages) {
    const posts = getPosts(blogSource.getPages(lang), registry);
    for (const tag of getTags(posts)) {
      entries.push([lang, tag.name, tag.url]);
    }
  }
  entries.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
  blogTagRouteMapHash = sha256String(JSON.stringify(entries));
  return blogTagRouteMapHash;
}

function getSealedRouteHash(route: string): string {
  sealedRoutes ??= loadSealedRoutes();
  return sealedRoutes.get(route) ?? "";
}

function loadSealedRoutes(): Map<string, string> {
  const routes = new Map<string, string>();
  try {
    const manifest = JSON.parse(
      readFileSync(resolve(process.cwd(), ".sealed", "manifest.json"), "utf8"),
    ) as {
      pages?: Array<Record<string, unknown>>;
    };
    for (const page of manifest.pages ?? []) {
      if (typeof page.route !== "string") continue;
      routes.set(
        page.route,
        sha256String(
          JSON.stringify([
            page.ciphertextHash,
            page.buildId,
            page.ciphertextUrl,
            page.artifactId,
            page.keyId,
          ]),
        ),
      );
    }
  } catch {
    // No sealed content manifest is needed for unencrypted builds.
  }
  return routes;
}

function getLlmsPageMap(): Map<string, SourcePageIdentity> {
  if (llmsPageMap) return llmsPageMap;

  const map = new Map<string, SourcePageIdentity>();
  for (const page of [...source.getPages(), ...blogSource.getPages()]) {
    const markdownPath = page.url === "/" ? "/index.md" : `${page.url.replace(/\/$/, "")}.md`;
    map.set(markdownPath, page);
    map.set(safeDecodeURI(markdownPath), page);
  }
  llmsPageMap = map;
  return llmsPageMap;
}

function parseLlmsSectionFile(
  file: string,
): { collection: "docs" | "blog"; lang: string; sectionUrl: string } | undefined {
  let routePath = file;
  if (routePath.startsWith("/llms.mdx/")) {
    routePath = routePath.slice("/llms.mdx".length);
  } else if (routePath === "/llms.mdx") {
    return undefined;
  }
  if (!/\/llms(?:-full)?\.txt$/.test(routePath)) return undefined;

  let lang = i18n.defaultLanguage;
  let withoutLocale = routePath;
  for (const language of i18n.languages) {
    if (language === i18n.defaultLanguage) continue;
    if (routePath.startsWith(`/${language}/`)) {
      lang = language;
      withoutLocale = routePath.slice(language.length + 1);
      break;
    }
  }

  const match = /^\/(docs|blog)(?:\/(.*))?\/llms(?:-full)?\.txt$/.exec(withoutLocale);
  if (!match) return undefined;

  const collection = match[1] as "docs" | "blog";
  const localePrefix = lang === i18n.defaultLanguage ? "" : `/${lang}`;
  const sectionPath = match[2] ?? "";
  return {
    collection,
    lang,
    sectionUrl: sectionPath
      ? `${localePrefix}/${collection}/${sectionPath}`
      : `${localePrefix}/${collection}`,
  };
}

function isInSection(url: string, sectionUrl: string) {
  const normalized = url.replace(/\/$/, "");
  return normalized === sectionUrl || normalized.startsWith(`${sectionUrl}/`);
}

function safeDecodeURI(value: string): string {
  try {
    return decodeURI(value);
  } catch {
    return value;
  }
}

function sha256String(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
