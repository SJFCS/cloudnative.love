export const articleNavPlacements = ["right", "left", "none"] as const;
export const articleNavTabs = ["toc", "articles"] as const;

export type ArticleNavPlacement = (typeof articleNavPlacements)[number];
export type ArticleNavTab = (typeof articleNavTabs)[number];

export const defaultArticleNavPlacement: ArticleNavPlacement = "right";
export const defaultArticleNavTab: ArticleNavTab = "toc";

export const defaultRelatedLimit = 3;

interface RelatedPostCandidate {
  url: string;
  tags: ReadonlyArray<{ name: string }>;
}

/**
 * Deterministically shuffles posts that share at least one tag with the current post.
 * The current post is always excluded.
 */
export function pickRandomRelatedPosts<T extends RelatedPostCandidate>(
  posts: readonly T[],
  currentUrl: string,
  limit: number,
  random: () => number = createSeededRandom(currentUrl),
): T[] {
  if (limit <= 0) return [];

  const candidates = getRelatedCandidates(posts, currentUrl);
  return shuffle(candidates, random).slice(0, limit);
}

/**
 * Keeps the server-provided first group, shuffles the remaining tag-related
 * posts once, and splits them into groups for stable round-robin switching.
 */
export function groupRandomRelatedPosts<T extends RelatedPostCandidate>(
  posts: readonly T[],
  currentUrl: string,
  limit: number,
  initial: readonly T[],
  random: () => number = createSeededRandom(currentUrl),
): T[][] {
  if (limit <= 0) return [];

  const candidates = getRelatedCandidates(posts, currentUrl);
  const candidateUrls = new Set(candidates.map((post) => post.url));
  const first = initial.filter((post) => candidateUrls.has(post.url));
  const firstUrls = new Set(first.map((post) => post.url));
  const remaining = shuffle(
    candidates.filter((post) => !firstUrls.has(post.url)),
    random,
  );
  const pool = [...first, ...remaining];
  const groups: T[][] = [];

  for (let index = 0; index < pool.length; index += limit) {
    const group = pool.slice(index, index + limit);
    if (group.length > 0 && group.length < limit && pool.length >= limit) {
      group.push(...pool.slice(0, limit - group.length));
    }
    if (group.length > 0) groups.push(group);
  }

  return groups;
}

export function countRelatedCandidates<T extends RelatedPostCandidate>(
  posts: readonly T[],
  currentUrl: string,
): number {
  return getRelatedCandidates(posts, currentUrl).length;
}

export function resolveArticleNavPlacement(
  pageValue: ArticleNavPlacement | undefined,
  configuredValue: ArticleNavPlacement | undefined,
): ArticleNavPlacement {
  return pageValue ?? configuredValue ?? defaultArticleNavPlacement;
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];

  for (let index = result.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }

  return result;
}

function createSeededRandom(seed: string): () => number {
  let state = 2166136261;

  for (let index = 0; index < seed.length; index++) {
    state ^= seed.charCodeAt(index);
    state = Math.imul(state, 16777619);
  }

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function getRelatedCandidates<T extends RelatedPostCandidate>(
  posts: readonly T[],
  currentUrl: string,
): T[] {
  const current = posts.find((post) => post.url === currentUrl);
  if (!current) return [];

  const currentTags = new Set(current.tags.map((tag) => tag.name));
  if (currentTags.size === 0) return [];

  return posts.filter(
    (post) => post.url !== currentUrl && post.tags.some((tag) => currentTags.has(tag.name)),
  );
}
