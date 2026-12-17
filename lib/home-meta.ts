import { getContentConfig } from "./content-config";
import { resolveLocalizedText } from "./localized-text";

export interface HomeMetaCopy {
  title: string;
  description: string;
}

export function getHomeMetaCopy(lang: string): HomeMetaCopy {
  const { home, site } = getContentConfig();
  const heroTitle = home?.hero?.title ? resolveLocalizedText(home.hero.title, lang) : undefined;
  const heroDescription = home?.hero?.description
    ? resolveLocalizedText(home.hero.description, lang)
    : undefined;

  return {
    title:
      normalizeTitle(home?.seo?.title ? resolveLocalizedText(home.seo.title, lang) : undefined) ??
      normalizeTitle(heroTitle) ??
      site.title,
    description:
      normalizeDescription(
        home?.seo?.description ? resolveLocalizedText(home.seo.description, lang) : undefined,
      ) ??
      normalizeDescription(heroDescription) ??
      resolveLocalizedText(site.description, lang),
  };
}

function normalizeTitle(value: string | undefined) {
  return value?.replace(/\s+/g, " ").trim() || undefined;
}

function normalizeDescription(value: string | undefined) {
  return value?.trim() || undefined;
}
