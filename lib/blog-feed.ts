import type { Metadata } from "next";
import { getBlogUrl } from "./blog";
import { absoluteAssetUrl } from "./seo";

export type BlogFeedFormat = "atom" | "rss";

export function getBlogFeedUrl(format: BlogFeedFormat, lang: string) {
  const blogPath = getBlogUrl([], lang).replace(/\/+$/, "");
  return `${blogPath}/${format}.xml`;
}

export function getBlogFeedAlternates(lang: string) {
  const rss = absoluteAssetUrl(getBlogFeedUrl("rss", lang));
  const atom = absoluteAssetUrl(getBlogFeedUrl("atom", lang));

  return {
    "application/rss+xml": [{ url: rss, title: lang === "zh" ? "RSS 订阅" : "RSS feed" }],
    "application/atom+xml": [{ url: atom, title: lang === "zh" ? "Atom 订阅" : "Atom feed" }],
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
