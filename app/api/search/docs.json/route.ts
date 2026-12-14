import type { Folder, Root } from "fumadocs-core/page-tree";
import { createI18nSearchAPI } from "fumadocs-core/search/server";
import { i18n } from "@/lib/i18n";
import { getSearchTags } from "@/lib/search-filter";
import { source } from "@/lib/source";

export const dynamic = "force-static";
export const revalidate = false;

const breadcrumbCache = new Map<string, Map<string, string[]>>();

function getDocsBreadcrumbs(locale: string, url: string) {
  let breadcrumbs = breadcrumbCache.get(locale);

  if (!breadcrumbs) {
    breadcrumbs = collectBreadcrumbs(source.getPageTree(locale), [], new Map());
    breadcrumbCache.set(locale, breadcrumbs);
  }

  return breadcrumbs.get(url);
}

function collectBreadcrumbs(node: Root | Folder, parents: string[], out: Map<string, string[]>) {
  const path =
    typeof node.name === "string" && node.name.length > 0 ? [...parents, node.name] : parents;

  if (node.type === "folder" && node.index && !out.has(node.index.url)) {
    out.set(node.index.url, path);
  }

  let current = path;
  for (const child of node.children) {
    if (child.type === "separator") {
      current =
        typeof child.name === "string" && child.name.length > 0 ? [...path, child.name] : path;
    } else if (child.type === "folder") {
      collectBreadcrumbs(child, current, out);
    } else if (!out.has(child.url)) {
      out.set(child.url, current);
    }
  }

  return out;
}

const search = createI18nSearchAPI("advanced", {
  i18n,
  async indexes() {
    return Promise.all(
      source.getPages().map(async (page) => {
        const locale = page.locale ?? i18n.defaultLanguage;
        const data = await page.data.load();

        return {
          id: page.locale ? `${page.locale}:${page.url}` : page.url,
          title: page.data.title ?? page.slugs.at(-1) ?? page.url,
          description: page.data.description,
          url: page.url,
          locale,
          tag: getSearchTags(page.slugs),
          breadcrumbs: getDocsBreadcrumbs(locale, page.url),
          structuredData: page.data.encrypted
            ? { headings: [], contents: [] }
            : data.structuredData,
        };
      }),
    );
  },
});

export async function GET() {
  return search.staticGET();
}
