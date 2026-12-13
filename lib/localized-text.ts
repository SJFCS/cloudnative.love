import { i18n } from "./i18n";

export type LocalizedText = string | Record<string, string>;

export function resolveLocalizedText(value: LocalizedText, lang: string) {
  if (typeof value === "string") return value;

  return value[lang] ?? value[i18n.defaultLanguage] ?? Object.values(value)[0] ?? "";
}
