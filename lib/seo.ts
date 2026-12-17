import type { Metadata } from "next";
import { getContentConfig } from "@/lib/content-config";
import { getLanguageTag, getOpenGraphLocale, i18n } from "@/lib/i18n";
import { resolveLocalizedText } from "@/lib/localized-text";
import { siteUrl } from "@/lib/site-url";

export type LanguagePaths = Partial<Record<string, string>>;

export const isIndexingDisabled = process.env.NEXT_PUBLIC_NOINDEX === "true";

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
    languages[getLanguageTag(locale)] = absolutePageUrl(path);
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
  const locale = getOpenGraphLocale(lang);
  const alternateLocale = Object.keys(languages)
    .filter((language) => language !== lang)
    .map(getOpenGraphLocale);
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
  const { description, favicon, title: siteTitle } = getContentConfig().site;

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
    description: resolveLocalizedText(description, lang),
  };
}
