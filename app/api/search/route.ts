import type { Folder, Root } from "fumadocs-core/page-tree";
import type { SortedResult } from "fumadocs-core/search";
import { createI18nSearchAPI } from "fumadocs-core/search/server";
import { tagSlug } from "@/lib/blog";
import { i18n } from "@/lib/i18n";
import { getSearchTags, type SearchFilterMode } from "@/lib/search-filter";
import { blogSource, source } from "@/lib/source";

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
    const [docs, posts] = await Promise.all([
      Promise.all(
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
            structuredData: data.structuredData,
          };
        }),
      ),
      Promise.all(
        blogSource.getPages().map(async (page) => {
          const locale = page.locale ?? i18n.defaultLanguage;
          const data = await page.data.load();
          const tags = new Set(["blog", ...(page.data.tags ?? []).map(tagSlug)]);

          return {
            id: page.locale ? `${page.locale}:${page.url}` : page.url,
            title: page.data.title ?? page.slugs.at(-1) ?? page.url,
            description: page.data.description,
            url: page.url,
            locale,
            tag: Array.from(tags),
            breadcrumbs: [locale === "zh" ? "博客" : "Blog"],
            structuredData: data.structuredData,
          };
        }),
      ),
    ]);

    return [...docs, ...posts];
  },
});

function getTags(url: URL, key: string) {
  return Array.from(
    new Set(
      url.searchParams
        .get(key)
        ?.split(",")
        .filter((tag) => tag.length > 0),
    ),
  );
}

function mergeResults(groups: SortedResult[][], limit: number) {
  const results: SortedResult[] = [];
  const seen = new Set<string>();
  const maxLength = Math.max(0, ...groups.map((group) => group.length));

  for (let index = 0; index < maxLength && results.length < limit; index++) {
    for (const group of groups) {
      const result = group[index];
      if (!result) continue;

      const key = `${result.type}:${result.id}`;
      if (seen.has(key)) continue;

      seen.add(key);
      results.push(result);
      if (results.length >= limit) break;
    }
  }

  return results;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!url.searchParams.has("query")) return search.staticGET();

  const query = url.searchParams.get("query") ?? "";
  const locale = url.searchParams.get("locale") ?? undefined;
  const limitParam = Number(url.searchParams.get("limit"));
  const limit = Number.isInteger(limitParam) && limitParam > 0 ? limitParam : undefined;
  const tags = getTags(url, "tag");
  const filters = getTags(url, "filter");
  const mode: SearchFilterMode = url.searchParams.get("filterMode") === "and" ? "and" : "or";

  if (filters.length === 0 || mode === "and") {
    return Response.json(
      await search.search(query, {
        locale,
        limit,
        tag: Array.from(new Set([...tags, ...filters])),
      }),
    );
  }

  const groups = await Promise.all(
    filters.map((filter) =>
      search.search(query, {
        locale,
        limit,
        tag: Array.from(new Set([...tags, filter])),
      }),
    ),
  );

  return Response.json(mergeResults(groups, limit ?? 60));
}
