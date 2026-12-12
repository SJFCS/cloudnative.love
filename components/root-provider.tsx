"use client";

import type { SharedProps } from "fumadocs-ui/contexts/search";
import { RootProvider } from "fumadocs-ui/provider/next";
import { type ComponentProps, lazy, Suspense, useEffect, useState } from "react";
import { type BlogSearchTag, BlogSearchTagsProvider } from "@/components/blog-search-tags";
import { SiteConfigProvider, type SiteConfigValue } from "@/components/site-config-provider";
import { SiteNavigationGuard } from "@/components/site-navigation";
import { SitePanelEnterGuard } from "@/components/site-panel-motion";
import { SiteSectionRestoreGuard } from "@/components/site-section-restore";
import { SiteRouteTransitionTrigger } from "@/components/site-view-transition";

const LazyDocsSearchDialog = lazy(() => import("@/components/search-dialog"));

function DeferredSearchDialog(props: SharedProps) {
  const [mounted, setMounted] = useState(props.open);

  useEffect(() => {
    if (props.open) setMounted(true);
  }, [props.open]);

  if (!mounted) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      <LazyDocsSearchDialog {...props} />
    </Suspense>
  );
}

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
        <SiteNavigationGuard />
        <SiteRouteTransitionTrigger />
        <RootProvider
          {...props}
          search={{ SearchDialog: DeferredSearchDialog, ...search }}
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
      </BlogSearchTagsProvider>
    </SiteConfigProvider>
  );
}
