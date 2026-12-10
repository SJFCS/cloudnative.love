import { createGetUrl, type Page } from "fumadocs-core/source";
import type { z } from "zod";
import { docusaurusPageSchema } from "./docusaurus";
import { i18n } from "./i18n";

export const blogPageSchema = docusaurusPageSchema;

export interface BlogAuthor {
  name: string;
  /** role or job title */
  title?: string;
  /** link to profile or website */
  url?: string;
  /** avatar URL */
  image?: string;
}

export interface BlogAuthorRegistry {
  byName: Record<string, BlogAuthor>;
  defaultAuthors: BlogAuthor[];
}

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
      image: entry.image ?? entry.image_url ?? author?.image,
    };
  });
}

export interface BlogTag {
  /** as written in the first post using it */
  name: string;
  /** URL segment, see `tagSlug()` */
  slug: string;
  /** URL of the tag page */
  url: string;
}

export interface BlogPost {
  url: string;
  locale?: string;
  title: string;
  description?: string;
  date?: Date;
  /** cover image URL */
  image?: string;
  /** pinned posts come first, lower values have higher priority */
  pin?: number;
  tags: BlogTag[];
  authors: BlogAuthor[];
}

type BlogPage = Pick<Page<undefined, z.output<typeof blogPageSchema>>, "url" | "locale" | "data">;

/** URL of blog routes, like `getBlogUrl(['tags'], locale)` for the tags page. */
export const getBlogUrl = createGetUrl("/blog", i18n);

/** lowercase, whitespace replaced by `-` */
export function tagSlug(tag: string): string {
  return tag.toLowerCase().replace(/\s+/g, "-");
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

  for (const { url, locale, data } of pages) {
    const postAuthors = data.authors?.length
      ? resolveAuthors(data.authors, authorRegistry)
      : authorRegistry.defaultAuthors;
    const post: BlogPost = {
      url,
      locale,
      title: data.title,
      description: data.description,
      date: data.date === undefined ? undefined : new Date(data.date),
      image: data.image,
      pin: data.pin,
      tags: [],
      authors: postAuthors,
    };

    for (const name of data.tags ?? []) {
      const slug = tagSlug(name);
      post.tags.push({ name, slug, url: getBlogUrl(["tags", slug], locale) });
    }
    posts.push(post);
  }

  const now = Date.now();
  return posts.sort((a, b) => {
    if (a.pin !== undefined || b.pin !== undefined) {
      if (a.pin === undefined) return 1;
      if (b.pin === undefined) return -1;
      if (a.pin !== b.pin) return a.pin - b.pin;
    }

    return (b.date?.getTime() ?? now) - (a.date?.getTime() ?? now);
  });
}

/** the post of `url`, and the posts published right after (`newer`) and before (`older`) it */
export function findPost(
  posts: BlogPost[],
  url: string,
): { post: BlogPost; newer?: BlogPost; older?: BlogPost } | undefined {
  const now = Date.now();
  const chronological = [...posts].sort(
    (a, b) => (b.date?.getTime() ?? now) - (a.date?.getTime() ?? now),
  );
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
      const info = tags.get(tag.slug);
      if (info) info.count++;
      else tags.set(tag.slug, { ...tag, count: 1 });
    }
  }

  return Array.from(tags.values()).sort((a, b) => b.count - a.count);
}

/** a tag and its posts, `undefined` when no post has it */
export function getTagPosts(posts: BlogPost[], slug: string) {
  const key = decode(slug);
  let tag: BlogTag | undefined;
  const tagged: BlogPost[] = [];

  for (const post of posts) {
    const match = post.tags.find((item) => item.slug === key);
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
