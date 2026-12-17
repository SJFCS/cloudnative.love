import { defineI18n } from "fumadocs-core/i18n";

export const i18n = defineI18n({
  defaultLanguage: "zh",
  languages: ["zh", "en"],
  hideLocale: "default-locale",
  parser: "dot",
});

const languageTagByLocale: Record<string, string> = {
  zh: "zh-CN",
  en: "en",
};

const openGraphLocaleByLocale: Record<string, string> = {
  zh: "zh_CN",
  en: "en_US",
};

export function getLanguageTag(locale: string) {
  return languageTagByLocale[locale] ?? locale;
}

export function getOpenGraphLocale(locale: string) {
  return openGraphLocaleByLocale[locale] ?? locale;
}
