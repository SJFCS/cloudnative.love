"use client";

import { RootProvider } from "fumadocs-ui/provider/next";
import type { ComponentProps } from "react";
import { type BlogSearchTag, BlogSearchTagsProvider } from "@/components/blog-search-tags";
import DocsSearchDialog from "@/components/search-dialog";

export function AppRootProvider({
  theme,
  search,
  blogTags = [],
  ...props
}: ComponentProps<typeof RootProvider> & { blogTags?: readonly BlogSearchTag[] }) {
  const scriptType = typeof window === "undefined" ? "text/javascript" : "application/json";

  return (
    <BlogSearchTagsProvider tags={blogTags}>
      <RootProvider
        {...props}
        search={{ SearchDialog: DocsSearchDialog, ...search }}
        theme={{
          ...theme,
          scriptProps: {
            ...theme?.scriptProps,
            type: scriptType,
          },
        }}
      />
    </BlogSearchTagsProvider>
  );
}
