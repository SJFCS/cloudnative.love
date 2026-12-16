import { createGetUrl, type Page } from "fumadocs-core/source";
import type { z } from "zod";
import type { BlogAuthor, BlogAuthorRegistry } from "./authors";
import type { ArticleNavPlacement } from "./blog-navigation-shared";
import type { blogPageSchema } from "./frontmatter/schemas";
import { i18n } from "./i18n";
import { getBlogPostImageUrl } from "./shared";

function resolveAuthors(
  entries: z.output<typeof blogPageSchema>["authors"],
  registry: BlogAuthorRegistry,
): BlogAuthor[] {
  return (entries ?? []).map((entry) => {
    const author = registry.byName[entry.name] ?? registry.byName[entry.name.toLowerCase()];
    return {
      name: entry.name,
      title: entry.title ?? author?.title,
      url: entry.url ?? author?.url,
      image: entry.image ?? author?.image,
      icon: entry.icon ?? author?.icon,
    };
  });
}

export interface BlogTag {
  /** Original tag text and canonical tag identity. */
  name: string;
  /** URL of the tag page */
  url: string;
}

export interface BlogPost {
  /** Locale-independent content ID derived from the page slug path; unique within a locale. */
  id: string;
  url: string;
  locale?: string;
  title: string;
  description?: string;
  date?: Date;
  /** cover image URL, falling back to the generated social image */
  image?: string;
  /** pinned posts come first, lower values have higher priority */
  pin?: number;
  encrypted?: boolean;
  /** per-post article navigation placement override */
  articleNav?: ArticleNavPlacement;
  tags: BlogTag[];
  authors: BlogAuthor[];
}

export type BlogPage = Pick<
  Page<undefined, z.output<typeof blogPageSchema>>,
  "path" | "url" | "slugs" | "locale" | "data"
>;

/** URL of blog routes, like `getBlogUrl(['tags'], locale)` for the tags page. */
export const getBlogUrl = createGetUrl("/blog", i18n);

/**
 * Development routing decodes the segment once. Static export escapes path
 * delimiters in its generated directories, so those URLs need one more
 * transport-encoding pass. This affects transport only; `BlogTag.name` stays exact.
 */
function tagPathSegment(tag: string): string {
  if (process.env.NODE_ENV === "development") {
    return encodeURIComponent(tag).replaceAll(".", "%2E");
  }

  const staticExportSegment = tag.replace(/([/#?\\]|%(?:2f|23|3f|5c))/gi, (value) =>
    encodeURIComponent(value),
  );
  return encodeURIComponent(staticExportSegment).replaceAll(".", "%2E");
}

/** Tag page URL; encoding is limited to the URL transport, never the tag identity. */
export function getTagUrl(tag: string, locale?: string): string {
  const url = getBlogUrl(["tags", tagPathSegment(tag)], locale);
  return url.endsWith("/") ? url : `${url}/`;
}

/** Static-export prefetches loop for tags containing URL path delimiters. */
export function isTagPrefetchable(tag: BlogTag): boolean {
  return !/[/%#?\\]/.test(tag.name);
}

/**
 * Posts of blog pages: pinned posts first by ascending priority, then newest first.
 *
 * @param authorRegistry - author lookup by name and the default author list
 */
export function getPosts(
  pages: BlogPage[],
  authorRegistry: BlogAuthorRegistry = { byName: {}, defaultAuthors: [] },
): BlogPost[] {
  const posts: BlogPost[] = [];

  for (const { url, slugs, locale, data } of pages) {
    const postAuthors = data.authors?.length
      ? resolveAuthors(data.authors, authorRegistry)
      : authorRegistry.defaultAuthors;
    const post: BlogPost = {
      id: slugs.join("/") || "__root",
      url,
      locale,
      title: data.title,
      description: data.description,
      date: data.date === undefined ? undefined : new Date(data.date),
      image: data.image ?? getBlogPostImageUrl({ slugs, locale }).url,
      pin: data.pin,
      encrypted: data.encrypted !== undefined,
      articleNav: data.article_nav,
      tags: [],
      authors: postAuthors,
    };

    for (const name of data.tags ?? []) {
      post.tags.push({ name, url: getTagUrl(name, locale) });
    }
    posts.push(post);
  }

  return posts.sort((a, b) => {
    if (a.pin !== undefined || b.pin !== undefined) {
      if (a.pin === undefined) return 1;
      if (b.pin === undefined) return -1;
      if (a.pin !== b.pin) return a.pin - b.pin;
    }

    return compareChronological(a, b);
  });
}

/** the post of `url`, and the posts published right after (`newer`) and before (`older`) it */
export function findPost<T extends BlogPost>(
  posts: T[],
  url: string,
): { post: T; newer?: T; older?: T } | undefined {
  const chronological = [...posts].sort(compareChronological);
  const index = chronological.findIndex((post) => post.url === url);
  const post = chronological[index];
  if (!post) return;

  return { post, newer: chronological[index - 1], older: chronological[index + 1] };
}

/** tags of posts with their number of posts, most used first */
export function getTags(posts: BlogPost[]): (BlogTag & { count: number })[] {
  const tags = new Map<string, BlogTag & { count: number }>();

  for (const post of posts) {
    for (const tag of post.tags) {
      const info = tags.get(tag.name);
      if (info) info.count++;
      else tags.set(tag.name, { ...tag, count: 1 });
    }
  }

  return Array.from(tags.values()).sort((a, b) => b.count - a.count);
}

/** a tag and its posts, `undefined` when no post has it */
export function getTagPosts<T extends BlogPost>(posts: T[], routeParam: string) {
  const keys = new Set([routeParam, decode(routeParam)]);
  let tag: BlogTag | undefined;
  const tagged: T[] = [];

  for (const post of posts) {
    const match = post.tags.find((item) => keys.has(item.name));
    if (!match) continue;

    tag ??= match;
    tagged.push(post);
  }

  if (tag) return { tag, posts: tagged };
}

/** routers may pass the slug URI encoded */
function decode(slug: string) {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

/** Newest first, with undated posts after dated posts and a locale-independent content ID tie-breaker. */
export function compareChronological(a: BlogPost, b: BlogPost): number {
  const aTime = a.date?.getTime();
  const bTime = b.date?.getTime();

  if (aTime === undefined && bTime !== undefined) return 1;
  if (aTime !== undefined && bTime === undefined) return -1;
  if (aTime !== undefined && bTime !== undefined && aTime !== bTime) return bTime - aTime;

  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}
