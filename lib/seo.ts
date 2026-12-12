import type { Metadata } from "next";
import { getContentConfig } from "@/lib/content-config";
import { i18n } from "@/lib/i18n";
import { siteUrl } from "@/lib/site-url";

export type LanguagePaths = Partial<Record<string, string>>;

export const isIndexingDisabled = process.env.NEXT_PUBLIC_NOINDEX === "true";

const hreflangByLocale: Record<string, string> = {
  [i18n.defaultLanguage]: "zh-CN",
  en: "en",
};

const openGraphLocaleByLocale: Record<string, string> = {
  [i18n.defaultLanguage]: "zh_CN",
  en: "en_US",
};

function normalizePagePath(path: string) {
  const pathname = path.startsWith("/") ? path : `/${path}`;
  const clean = pathname.split(/[?#]/, 1)[0] || "/";
  return clean === "/" ? clean : `${clean.replace(/\/+$/, "")}/`;
}

export function absolutePageUrl(path: string) {
  return new URL(normalizePagePath(path), siteUrl).toString();
}

export function absoluteAssetUrl(path: string) {
  return new URL(path, siteUrl).toString();
}

export function getAlternateLanguageUrls(paths: LanguagePaths) {
  const languages: Record<string, string> = {};

  for (const [locale, path] of Object.entries(paths)) {
    if (!path) continue;
    languages[hreflangByLocale[locale] ?? locale] = absolutePageUrl(path);
  }

  const defaultPath = paths[i18n.defaultLanguage] ?? Object.values(paths).find(Boolean);
  if (defaultPath) {
    languages["x-default"] = absolutePageUrl(defaultPath);
  }

  return languages;
}

interface PageMetadataOptions {
  lang: string;
  path: string;
  title: string;
  description?: string;
  image?: string;
  type?: "website" | "article";
  publishedTime?: string;
  keywords?: string[];
  languages?: LanguagePaths;
  noIndex?: boolean;
}

export function createPageMetadata({
  lang,
  path,
  title,
  description,
  image,
  type = "website",
  publishedTime,
  keywords,
  languages = { [lang]: path },
  noIndex = false,
}: PageMetadataOptions): Metadata {
  const siteTitle = getContentConfig().site.title;
  const canonical = absolutePageUrl(path);
  const imageUrl = image ? absoluteAssetUrl(image) : undefined;
  const locale = openGraphLocaleByLocale[lang] ?? lang;
  const alternateLocale = Object.keys(languages)
    .filter((language) => language !== lang)
    .map((language) => openGraphLocaleByLocale[language] ?? language);
  const alternateLanguages = getAlternateLanguageUrls(languages);
  const openGraphBase = {
    title,
    description,
    url: canonical,
    siteName: siteTitle,
    locale,
    alternateLocale: alternateLocale.length > 0 ? alternateLocale : undefined,
    images: imageUrl ? [imageUrl] : undefined,
  };

  return {
    title,
    description,
    keywords,
    alternates: {
      canonical,
      languages: alternateLanguages,
    },
    openGraph:
      type === "article"
        ? {
            ...openGraphBase,
            type: "article",
            publishedTime,
          }
        : {
            ...openGraphBase,
            type: "website",
          },
    twitter: {
      card: imageUrl ? "summary_large_image" : "summary",
      title,
      description,
      images: imageUrl ? [imageUrl] : undefined,
    },
    ...(noIndex || isIndexingDisabled
      ? {
          robots: {
            index: false,
            follow: false,
          },
        }
      : {}),
  };
}

export function getRootMetadata(lang: string): Metadata {
  const { favicon, title: siteTitle } = getContentConfig().site;

  return {
    metadataBase: new URL(siteUrl),
    applicationName: siteTitle,
    icons: {
      icon: favicon,
    },
    title: {
      default: siteTitle,
      template: `%s · ${siteTitle}`,
    },
    description:
      lang === i18n.defaultLanguage
        ? "记录云原生实践、工具链与学习笔记。"
        : "Notes on cloud native practices, tooling, and learning.",
  };
}
