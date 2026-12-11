import type { BlogAuthorRegistry } from "./authors";
import type { BlogPage, BlogPost } from "./blog";
import { getPosts } from "./blog";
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

function compareChronological(a: BlogPost, b: BlogPost): number {
  const aTime = a.date?.getTime();
  const bTime = b.date?.getTime();

  if (aTime === undefined && bTime !== undefined) return 1;
  if (aTime !== undefined && bTime === undefined) return -1;
  if (aTime !== undefined && bTime !== undefined && aTime !== bTime) return bTime - aTime;

  return a.title.localeCompare(b.title);
}
