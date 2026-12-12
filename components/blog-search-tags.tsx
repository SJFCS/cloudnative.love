"use client";

import { createContext, type ReactNode, use } from "react";

export interface BlogSearchTag {
  name: string;
  slug: string;
  count: number;
}

const BlogSearchTagsContext = createContext<readonly BlogSearchTag[]>([]);

export function BlogSearchTagsProvider({
  tags,
  children,
}: {
  tags: readonly BlogSearchTag[];
  children: ReactNode;
}) {
  return <BlogSearchTagsContext value={tags}>{children}</BlogSearchTagsContext>;
}

export function useBlogSearchTags() {
  return use(BlogSearchTagsContext);
}
