import { existsSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { i18n } from "./i18n";
import { contentCollections } from "./source";
import { toSourceContentPath } from "./staged-content";

export interface ContentLinkPage {
  absolutePath?: string;
  locale?: string;
  path: string;
  slugs: string[];
  url: string;
}

interface ContentLoader {
  getPage(slugs: string[], options?: { language?: string }): ContentLinkPage | undefined;
  getPages(language?: string): ContentLinkPage[];
}

interface ContentTarget {
  loader: ContentLoader;
  page: ContentLinkPage;
}

const contentRoot = resolve(process.cwd(), "content");
const publicRoot = resolve(process.cwd(), "public");

export function resolveContentHref(page: ContentLinkPage, href: string): string {
  const [pathname, suffix] = splitHref(href);
  if (!pathname.startsWith("./") && !pathname.startsWith("../")) return href;

  if (!page.absolutePath) {
    throw new Error(
      `Cannot resolve relative link "${href}" because the current page has no absolute path.`,
    );
  }

  let decodedPathname = pathname;
  try {
    decodedPathname = decodeURI(pathname);
  } catch {
    // Keep the original path when it contains malformed escape sequences.
  }

  const sourcePagePath = toSourceContentPath(page.absolutePath);
  if (!sourcePagePath) {
    throw new Error(
      `Cannot resolve relative link "${href}" because the current page has no source path.`,
    );
  }
  const targetPath = resolve(dirname(sourcePagePath), decodedPathname);

  if (isInside(contentRoot, targetPath)) {
    const target = findContentTarget(targetPath);
    if (!target) {
      throw new Error(
        `Relative content link "${href}" in ${sourcePagePath} does not point to a registered content collection.`,
      );
    }

    const locale = page.locale ?? i18n.defaultLanguage;
    const localizedPage = target.loader.getPage(target.page.slugs, { language: locale });

    if (!localizedPage) {
      throw new Error(
        `Relative content link "${href}" in ${sourcePagePath} has no ${locale} version of slug "${target.page.slugs.join("/")}".`,
      );
    }

    return `${localizedPage.url}${suffix}`;
  }

  if (isInside(publicRoot, targetPath)) {
    if (!existsSync(targetPath)) {
      throw new Error(
        `Relative public link "${href}" in ${sourcePagePath} does not exist: ${targetPath}`,
      );
    }

    const assetPath = relative(publicRoot, targetPath).split(sep).join("/");
    return `/${encodeAssetPath(assetPath)}${suffix}`;
  }

  return href;
}

function findContentTarget(absolutePath: string): ContentTarget | undefined {
  for (const collection of contentCollections) {
    const collectionRoot = resolve(process.cwd(), collection.dir);
    if (!isInside(collectionRoot, absolutePath)) continue;

    for (const page of collection.source.getPages()) {
      const sourcePath = toSourceContentPath(page.absolutePath);
      if (!sourcePath) continue;
      if (sourcePath === absolutePath) {
        return { loader: collection.source, page };
      }
    }
  }
}

function isInside(root: string, path: string) {
  const relativePath = relative(root, path);
  return relativePath === "" || (!relativePath.startsWith("..") && !isAbsolute(relativePath));
}

function splitHref(href: string): [pathname: string, suffix: string] {
  const suffixIndex = href.search(/[?#]/);
  if (suffixIndex === -1) return [href, ""];
  return [href.slice(0, suffixIndex), href.slice(suffixIndex)];
}

function encodeAssetPath(path: string) {
  return encodeURI(path).replaceAll("#", "%23").replaceAll("?", "%3F");
}
