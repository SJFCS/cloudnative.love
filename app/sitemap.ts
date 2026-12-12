import type { MetadataRoute } from "next";
import { getBlogAuthorRegistry } from "@/lib/authors-config";
import { getBlogUrl, getPosts, getTags } from "@/lib/blog";
import { i18n } from "@/lib/i18n";
import { absolutePageUrl, getAlternateLanguageUrls, type LanguagePaths } from "@/lib/seo";
import { blogSource, source } from "@/lib/source";

export const dynamic = "force-static";

type ChangeFrequency = NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;

export default function sitemap(): MetadataRoute.Sitemap {
  const entries = new Map<string, MetadataRoute.Sitemap[number]>();

  function add(paths: LanguagePaths, changeFrequency: ChangeFrequency, priority: number) {
    const availablePaths = Object.values(paths).filter((path): path is string => Boolean(path));
    const languages = getAlternateLanguageUrls(paths);

    for (const path of availablePaths) {
      const url = absolutePageUrl(path);
      if (entries.has(url)) continue;

      entries.set(url, {
        url,
        changeFrequency,
        priority,
        alternates: availablePaths.length > 1 ? { languages } : undefined,
      });
    }
  }

  add(
    Object.fromEntries(
      i18n.languages.map((lang) => [lang, lang === i18n.defaultLanguage ? "/" : `/${lang}`]),
    ) satisfies LanguagePaths,
    "weekly",
    1,
  );

  const docsRoutes = new Map<string, LanguagePaths>();
  for (const lang of i18n.languages) {
    for (const page of source.getPages(lang)) {
      const key = page.slugs.join("/") || "__root";
      const paths = docsRoutes.get(key) ?? {};
      paths[lang] = page.url;
      docsRoutes.set(key, paths);
    }
  }
  for (const paths of docsRoutes.values()) add(paths, "monthly", 0.8);

  add(
    Object.fromEntries(
      i18n.languages.map((lang) => [lang, getBlogUrl([], lang)]),
    ) satisfies LanguagePaths,
    "weekly",
    0.8,
  );
  add(
    Object.fromEntries(
      i18n.languages.map((lang) => [lang, getBlogUrl(["tags"], lang)]),
    ) satisfies LanguagePaths,
    "weekly",
    0.6,
  );

  const blogPostRoutes = new Map<string, LanguagePaths>();
  for (const lang of i18n.languages) {
    for (const page of blogSource.getPages(lang)) {
      const key = page.slugs.join("/");
      if (!key) continue;
      const paths = blogPostRoutes.get(key) ?? {};
      paths[lang] = page.url;
      blogPostRoutes.set(key, paths);
    }
  }
  for (const paths of blogPostRoutes.values()) add(paths, "monthly", 0.7);

  const tagRoutes = new Map<string, LanguagePaths>();
  const authorRegistry = getBlogAuthorRegistry();
  for (const lang of i18n.languages) {
    for (const tag of getTags(getPosts(blogSource.getPages(lang), authorRegistry))) {
      const paths = tagRoutes.get(tag.name) ?? {};
      paths[lang] = tag.url;
      tagRoutes.set(tag.name, paths);
    }
  }
  for (const paths of tagRoutes.values()) add(paths, "monthly", 0.6);

  return Array.from(entries.values()).sort((a, b) => a.url.localeCompare(b.url));
}
