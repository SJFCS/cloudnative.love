import { createI18nSearchAPI } from "fumadocs-core/search/server";
import { i18n } from "@/lib/i18n";
import { blogSource } from "@/lib/source";

export const dynamic = "force-static";
export const revalidate = false;

const search = createI18nSearchAPI("advanced", {
  i18n,
  async indexes() {
    return Promise.all(
      blogSource.getPages().map(async (page) => {
        const locale = page.locale ?? i18n.defaultLanguage;
        const data = await page.data.load();

        return {
          id: page.locale ? `${page.locale}:${page.url}` : page.url,
          title: page.data.title ?? page.slugs.at(-1) ?? page.url,
          description: page.data.description,
          url: page.url,
          locale,
          tag: Array.from(new Set(page.data.tags ?? [])),
          breadcrumbs: [locale === "zh" ? "博客" : "Blog"],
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
