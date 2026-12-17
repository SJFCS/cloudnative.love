import type { Metadata } from "next";
import { getBlogUrl } from "./blog";
import { getContentConfig } from "./content-config";
import { resolveLocalizedText } from "./localized-text";
import { absoluteAssetUrl } from "./seo";

export type BlogFeedFormat = "atom" | "rss";

export function getBlogFeedUrl(format: BlogFeedFormat, lang: string) {
  const blogPath = getBlogUrl([], lang).replace(/\/+$/, "");
  return `${blogPath}/${format}.xml`;
}

export function getBlogFeedAlternates(lang: string) {
  const rss = absoluteAssetUrl(getBlogFeedUrl("rss", lang));
  const atom = absoluteAssetUrl(getBlogFeedUrl("atom", lang));
  const blogTitle = resolveLocalizedText(getContentConfig().blog.seo.title, lang);

  return {
    "application/rss+xml": [
      {
        url: rss,
        title: lang === "zh" ? `${blogTitle} · RSS 订阅` : `${blogTitle} · RSS feed`,
      },
    ],
    "application/atom+xml": [
      {
        url: atom,
        title: lang === "zh" ? `${blogTitle} · Atom 订阅` : `${blogTitle} · Atom feed`,
      },
    ],
  };
}

export function withBlogFeedLinks(metadata: Metadata, lang: string): Metadata {
  return {
    ...metadata,
    alternates: {
      ...metadata.alternates,
      types: getBlogFeedAlternates(lang),
    },
  };
}
