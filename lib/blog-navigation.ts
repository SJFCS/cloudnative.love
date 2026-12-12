import type { BlogAuthorRegistry } from "./authors";
import type { BlogPage, BlogPost } from "./blog";
import { compareChronological, getPosts } from "./blog";
import { pickRandomRelatedPosts } from "./blog-navigation-shared";
import { readReadingStats } from "./reading-stats";

export interface BlogNavPost extends BlogPost {
  words: number;
  minutes: number;
}

export type BlogPageWithLoad = BlogPage & {
  data: BlogPage["data"] & {
    load: () => Promise<{ _exports: Record<string, unknown> }>;
  };
};

export interface BlogYearGroup {
  key: string;
  label: string;
  posts: BlogNavPost[];
}

export async function getBlogNavPosts(
  pages: BlogPageWithLoad[],
  authorRegistry: BlogAuthorRegistry,
): Promise<BlogNavPost[]> {
  const posts = getPosts(pages, authorRegistry).sort(compareChronological);
  const stats = new Map<string, { words: number; minutes: number }>();

  await Promise.all(
    pages.map(async (page) => {
      try {
        const loaded = await page.data.load();
        const readingStats = readReadingStats(loaded._exports.readingStats);
        if (readingStats) stats.set(page.url, readingStats);
      } catch (error) {
        console.error(`Failed to read reading stats for ${page.url}`, error);
      }
    }),
  );

  return posts.map((post) => {
    const readingStats = stats.get(post.url);
    return {
      ...post,
      words: readingStats?.words ?? 0,
      minutes: readingStats?.minutes ?? 0,
    };
  });
}

const navPostsCache = new Map<string, Promise<BlogNavPost[]>>();

function getBlogNavCacheKey(
  lang: string,
  pages: BlogPageWithLoad[],
  authorRegistry: BlogAuthorRegistry,
) {
  const pageVersions = pages
    .map((page) => ({
      path: page.path,
      url: page.url,
      slugs: page.slugs,
      title: page.data.title,
      description: page.data.description,
      date: page.data.date?.toISOString(),
      image: page.data.image,
      pin: page.data.pin,
      tags: page.data.tags,
      authors: page.data.authors,
    }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  return JSON.stringify([lang, pageVersions, authorRegistry]);
}

/**
 * Reuse the expensive all-posts index during a production build.
 *
 * Production content is immutable for the lifetime of the process. The key still includes
 * page metadata and the author registry so a different page set cannot reuse stale results.
 */
export function getBlogNavPostsCached(
  lang: string,
  pages: BlogPageWithLoad[],
  authorRegistry: BlogAuthorRegistry,
): Promise<BlogNavPost[]> {
  if (process.env.NODE_ENV !== "production") {
    return getBlogNavPosts(pages, authorRegistry);
  }

  const key = getBlogNavCacheKey(lang, pages, authorRegistry);
  let cached = navPostsCache.get(key);
  if (!cached) {
    cached = getBlogNavPosts(pages, authorRegistry).catch((error) => {
      navPostsCache.delete(key);
      throw error;
    });
    navPostsCache.set(key, cached);
  }
  return cached;
}

export function getRelatedPosts(
  posts: BlogNavPost[],
  currentUrl: string,
  limit: number,
): BlogNavPost[] {
  return pickRandomRelatedPosts(posts, currentUrl, limit);
}

export function groupPostsByYear(posts: BlogNavPost[]): BlogYearGroup[] {
  const groups = new Map<string, BlogNavPost[]>();

  for (const post of posts) {
    const year = post.date?.getUTCFullYear();
    const key = year?.toString() ?? "undated";
    const group = groups.get(key);
    if (group) group.push(post);
    else groups.set(key, [post]);
  }

  return Array.from(groups, ([key, groupPosts]) => ({
    key,
    label: key === "undated" ? "undated" : key,
    posts: groupPosts,
  }));
}
