import { getBlogAuthorRegistry } from "./authors-config";
import { type BlogPost, compareChronological, getBlogUrl, getPosts } from "./blog";
import { type BlogFeedFormat, getBlogFeedUrl } from "./blog-feed";
import { getContentConfig } from "./content-config";
import { getLanguageTag } from "./i18n";
import { resolveLocalizedText } from "./localized-text";
import { absoluteAssetUrl, absolutePageUrl } from "./seo";
import { blogSource } from "./source";

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function getFeedCopy(lang: string) {
  const { blog } = getContentConfig();

  return {
    title: resolveLocalizedText(blog.seo.title, lang),
    description: resolveLocalizedText(blog.seo.description, lang),
    language: getLanguageTag(lang),
  };
}

function getFeedPosts(lang: string) {
  return getPosts(blogSource.getPages(lang), getBlogAuthorRegistry()).sort(compareChronological);
}

function getFeedUpdated(posts: BlogPost[]) {
  return posts.find((post) => post.date)?.date ?? new Date(0);
}

function renderAtom(posts: BlogPost[], lang: string) {
  const { site } = getContentConfig();
  const copy = getFeedCopy(lang);
  const blogUrl = absolutePageUrl(getBlogUrl([], lang));
  const feedUrl = absoluteAssetUrl(getBlogFeedUrl("atom", lang));
  const updated = getFeedUpdated(posts);

  const items = posts
    .map((post) => {
      const url = absolutePageUrl(post.url);
      const date = (post.date ?? updated).toISOString();
      const authors = post.authors
        .map((author) => `<author><name>${escapeXml(author.name)}</name></author>`)
        .join("");
      const categories = post.tags
        .map((tag) => `<category term="${escapeXml(tag.name)}" />`)
        .join("");

      return `<entry>
<title>${escapeXml(post.title)}</title>
<id>${escapeXml(url)}</id>
<link href="${escapeXml(url)}" rel="alternate" type="text/html" />
<published>${date}</published>
<updated>${date}</updated>
<summary type="text">${escapeXml(post.description ?? "")}</summary>
${categories}
${authors}
</entry>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${copy.language}">
<title>${escapeXml(`${site.title} · ${copy.title}`)}</title>
<subtitle>${escapeXml(copy.description)}</subtitle>
<id>${escapeXml(feedUrl)}</id>
<updated>${updated.toISOString()}</updated>
<link href="${escapeXml(feedUrl)}" rel="self" type="application/atom+xml" />
<link href="${escapeXml(blogUrl)}" rel="alternate" type="text/html" />
<author><name>${escapeXml(site.title)}</name></author>
${items}
</feed>`;
}

function renderRss(posts: BlogPost[], lang: string) {
  const { site } = getContentConfig();
  const copy = getFeedCopy(lang);
  const blogUrl = absolutePageUrl(getBlogUrl([], lang));
  const feedUrl = absoluteAssetUrl(getBlogFeedUrl("rss", lang));
  const updated = getFeedUpdated(posts);

  const items = posts
    .map((post) => {
      const url = absolutePageUrl(post.url);
      const date = post.date ? `<pubDate>${post.date.toUTCString()}</pubDate>` : "";
      const categories = post.tags
        .map((tag) => `<category>${escapeXml(tag.name)}</category>`)
        .join("");

      return `<item>
<title>${escapeXml(post.title)}</title>
<link>${escapeXml(url)}</link>
<guid isPermaLink="true">${escapeXml(url)}</guid>
${date}
<description>${escapeXml(post.description ?? "")}</description>
${categories}
</item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${escapeXml(`${site.title} · ${copy.title}`)}</title>
<link>${escapeXml(blogUrl)}</link>
<description>${escapeXml(copy.description)}</description>
<language>${copy.language}</language>
<lastBuildDate>${updated.toUTCString()}</lastBuildDate>
<atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
${items}
</channel>
</rss>`;
}

export async function renderBlogFeed(format: BlogFeedFormat, lang: string) {
  const posts = getFeedPosts(lang);
  return format === "atom" ? renderAtom(posts, lang) : renderRss(posts, lang);
}
