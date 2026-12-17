import { getContentConfig } from "./content-config";
import { resolveLocalizedText } from "./localized-text";

export function getBlogTitle(lang: string) {
  return resolveLocalizedText(getContentConfig().blog.seo.title, lang);
}

export function getBlogListCopy(lang: string) {
  const title = getBlogTitle(lang);

  return lang === "zh"
    ? {
        title,
        empty: "还没有文章，稍后再来看看。",
      }
    : {
        title,
        empty: "No posts yet. Check back soon.",
      };
}

export function getBlogTagsCopy(lang: string) {
  const title = getBlogTitle(lang);

  return lang === "zh"
    ? {
        title: `${title}标签`,
        empty: "还没有标签。",
      }
    : {
        title: `${title} Tags`,
        empty: "No tags yet.",
      };
}
