import { getContentConfig } from "@/lib/content-config";
import { getHomeMetaCopy } from "@/lib/home-meta";
import { i18n } from "@/lib/i18n";
import { generateOgImage } from "@/lib/og/render";

export function generateHomeOgImage(lang: string) {
  const copy = getHomeMetaCopy(lang);

  return generateOgImage({
    seed: lang === i18n.defaultLanguage ? "/" : `/${lang}/`,
    title: copy.title,
    description: copy.description,
    site: getContentConfig().site.title,
  });
}
