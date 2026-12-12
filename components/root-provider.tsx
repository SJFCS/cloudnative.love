"use client";

import { RootProvider } from "fumadocs-ui/provider/next";
import type { ComponentProps } from "react";
import { type BlogSearchTag, BlogSearchTagsProvider } from "@/components/blog-search-tags";
import DocsSearchDialog from "@/components/search-dialog";
import { SiteConfigProvider, type SiteConfigValue } from "@/components/site-config-provider";
import { SiteLogoMediaProvider } from "@/components/site-logo";
import { SiteNavigationGuard } from "@/components/site-navigation";
import { SitePanelEnterGuard } from "@/components/site-panel-motion";
import { SiteSectionRestoreGuard } from "@/components/site-section-restore";
import { SiteRouteTransitionTrigger } from "@/components/site-view-transition";

export function AppRootProvider({
  theme,
  search,
  blogTags = [],
  site,
  children,
  ...props
}: ComponentProps<typeof RootProvider> & {
  blogTags?: readonly BlogSearchTag[];
  site: SiteConfigValue;
}) {
  const scriptType = typeof window === "undefined" ? "text/javascript" : "application/json";

  return (
    <SiteConfigProvider value={site}>
      <BlogSearchTagsProvider tags={blogTags}>
        <SiteLogoMediaProvider>
          <SiteNavigationGuard />
          <SiteRouteTransitionTrigger />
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
          >
            <SitePanelEnterGuard />
            <SiteSectionRestoreGuard />
            {children}
          </RootProvider>
        </SiteLogoMediaProvider>
      </BlogSearchTagsProvider>
    </SiteConfigProvider>
  );
}
