import { createFromSource } from "fumadocs-core/search/server";
import { getSearchTags } from "@/lib/search-filter";
import { source } from "@/lib/source";

const search = createFromSource(source, {
  async buildIndex(page) {
    const data = await page.data.load();

    return {
      id: page.locale ? `${page.locale}:${page.url}` : page.url,
      title: page.data.title ?? page.slugs.at(-1) ?? page.url,
      description: page.data.description,
      url: page.url,
      tag: getSearchTags(page.slugs),
      structuredData: data.structuredData,
    };
  },
});

export function GET(request: Request) {
  const url = new URL(request.url);
  if (!url.searchParams.has("query")) return search.staticGET();
  return search.GET(request);
}
