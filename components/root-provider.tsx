"use client";

import { RootProvider } from "fumadocs-ui/provider/next";
import type { ComponentProps } from "react";
import { type BlogSearchTag, BlogSearchTagsProvider } from "@/components/blog-search-tags";
import DocsSearchDialog from "@/components/search-dialog";
import { SiteConfigProvider, type SiteConfigValue } from "@/components/site-config-provider";

export function AppRootProvider({
  theme,
  search,
  blogTags = [],
  site,
  ...props
}: ComponentProps<typeof RootProvider> & {
  blogTags?: readonly BlogSearchTag[];
  site: SiteConfigValue;
}) {
  const scriptType = typeof window === "undefined" ? "text/javascript" : "application/json";

  return (
    <SiteConfigProvider value={site}>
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
    </SiteConfigProvider>
  );
}
