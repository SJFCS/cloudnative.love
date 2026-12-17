"use client";

import { usePathname } from "fumadocs-core/framework";
import Link from "fumadocs-core/link";
import type { ComponentProps, MouseEvent } from "react";
import { normalizeBlogPath, useCurrentBlogDetail } from "@/components/blog/layout-state";
import { useBlogReturnNavigation } from "@/components/blog/use-blog-return-navigation";
import { useSiteNavigate } from "@/components/site-navigation";
import { i18n } from "@/lib/i18n";
import { scrollSiteTo } from "@/lib/site-scroll";
import { getSiteLocale, getSiteSection, normalizeSitePathname } from "@/lib/site-section";
import { clearPendingSectionRestore } from "@/lib/site-section-storage";
import { SiteLogo } from "./site-logo";

export function SiteNavTitle({ ...props }: ComponentProps<"a">) {
  const pathname = usePathname();
  const navigate = useSiteNavigate();
  const locale = getSiteLocale(pathname);
  const localePrefix = locale === i18n.defaultLanguage ? "" : `/${locale}`;
  const homeUrl = localePrefix || "/";
  const docsUrl = `${localePrefix}/docs`;
  const blogUrl = `${localePrefix}/blog`;
  const section = getSiteSection(pathname);
  const normalizedPathname = normalizeBlogPath(pathname);
  const isBlog = section === "blog";

  const currentBlogDetail = useCurrentBlogDetail();
  const blogDetailMatches =
    isBlog &&
    currentBlogDetail !== null &&
    normalizeBlogPath(currentBlogDetail.post.url) === normalizedPathname &&
    normalizeBlogPath(currentBlogDetail.listUrl) === normalizeBlogPath(blogUrl);
  const { prepare: prepareBlogReturn, navigateToBlogList } = useBlogReturnNavigation({
    post: blogDetailMatches ? currentBlogDetail.post : null,
    listUrl: blogUrl,
  });

  const sectionHref = section === "docs" ? docsUrl : isBlog ? blogUrl : homeUrl;
  const atSectionRoot =
    section !== "home" && normalizeSitePathname(pathname) === normalizeSitePathname(sectionHref);
  const href = atSectionRoot ? homeUrl : sectionHref;

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    event.preventDefault();
    if (
      normalizeSitePathname(pathname) === normalizeSitePathname(href) &&
      !window.location.search &&
      !window.location.hash
    ) {
      clearPendingSectionRestore();
      scrollSiteTo(0);
      return;
    }

    clearPendingSectionRestore();
    if (blogDetailMatches) {
      navigateToBlogList();
      return;
    }
    navigate(href);
  }

  return (
    <Link
      {...props}
      href={href}
      data-site-managed=""
      onMouseEnter={blogDetailMatches ? prepareBlogReturn : undefined}
      onFocus={blogDetailMatches ? prepareBlogReturn : undefined}
      onTouchStart={blogDetailMatches ? prepareBlogReturn : undefined}
      onPointerDown={blogDetailMatches ? prepareBlogReturn : undefined}
      onClick={handleClick}
    >
      <SiteLogo />
    </Link>
  );
}
