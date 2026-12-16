"use client";

import { usePathname } from "fumadocs-core/framework";
import { useI18n } from "fumadocs-ui/contexts/i18n";
import NextLink from "next/link";
import {
  type MouseEvent,
  type AnimationEvent as ReactAnimationEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { normalizeBlogPath, useCurrentBlogDetail } from "@/components/blog/layout-state";
import { useBlogReturnNavigation } from "@/components/blog/use-blog-return-navigation";
import { useSiteNavigate, useSiteSectionChange } from "@/components/site-navigation";
import { cn } from "@/lib/cn";
import { i18n } from "@/lib/i18n";
import { SITE_REDUCED_MOTION_MEDIA_QUERY } from "@/lib/site-breakpoints";
import { scrollSiteTo } from "@/lib/site-scroll";
import { getSiteSection, normalizeSitePathname, type SiteSection } from "@/lib/site-section";
import {
  clearPendingSectionRestore,
  readSectionLocation,
  subscribeSectionMemory,
} from "@/lib/site-section-storage";

const flowAnimationNames = {
  "from-blog": "site-switch-flow-to-docs",
  "from-docs": "site-switch-flow-to-blog",
} as const;

type SectionSwitchFlow = keyof typeof flowAnimationNames;

export function SiteSectionSwitch({ className }: { className?: string }) {
  const pathname = usePathname();
  const navigate = useSiteNavigate();
  const sectionChange = useSiteSectionChange();
  const { locale } = useI18n();
  const currentLocale = locale ?? i18n.defaultLanguage;
  const localePrefix = currentLocale === i18n.defaultLanguage ? "" : `/${currentLocale}`;
  const docsUrl = `${localePrefix}/docs`;
  const blogUrl = `${localePrefix}/blog`;
  const activeSection = getSiteSection(pathname);
  const docsActive = activeSection === "docs";
  const blogActive = activeSection === "blog";
  const currentBlogDetail = useCurrentBlogDetail();
  const blogDetailMatches =
    blogActive &&
    currentBlogDetail !== null &&
    normalizeBlogPath(currentBlogDetail.post.url) === normalizeBlogPath(pathname) &&
    normalizeBlogPath(currentBlogDetail.listUrl) === normalizeBlogPath(blogUrl);
  const { prepare: prepareBlogReturn, navigateToBlogList } = useBlogReturnNavigation({
    post: blogDetailMatches ? currentBlogDetail.post : null,
    listUrl: blogUrl,
  });
  const hasSelection = docsActive || blogActive;
  const consumedChange = useRef(0);
  const switchRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const [flow, setFlow] = useState<SectionSwitchFlow>();
  const pendingFlow =
    sectionChange &&
    sectionChange.to === activeSection &&
    sectionChange.toPath === normalizeSitePathname(pathname) &&
    activeSection !== "home" &&
    sectionChange.id > consumedChange.current
      ? activeSection === "docs"
        ? "from-blog"
        : "from-docs"
      : undefined;
  const [sectionHrefs, setSectionHrefs] = useState({ docs: docsUrl, blog: blogUrl });
  const copy =
    currentLocale === "zh"
      ? { docs: "文档", blog: "博客", label: "切换文档与博客" }
      : { docs: "Docs", blog: "Blog", label: "Switch between docs and blog" };
  useEffect(() => {
    function updateSectionHrefs() {
      setSectionHrefs({
        docs: readSectionLocation("docs", currentLocale)?.href ?? docsUrl,
        blog: readSectionLocation("blog", currentLocale)?.href ?? blogUrl,
      });
    }

    updateSectionHrefs();
    return subscribeSectionMemory(updateSectionHrefs);
  }, [currentLocale, docsUrl, blogUrl]);

  useLayoutEffect(() => {
    if (!pendingFlow || !sectionChange) return;
    consumedChange.current = sectionChange.id;
    if (
      !switchRef.current?.getClientRects().length ||
      window.matchMedia(SITE_REDUCED_MOTION_MEDIA_QUERY).matches
    ) {
      return;
    }
    setFlow(pendingFlow);
  }, [pendingFlow, sectionChange]);

  useEffect(() => {
    const indicator = indicatorRef.current;
    if (!indicator) return;

    function onAnimationCancel(event: AnimationEvent) {
      if (!flow || event.animationName !== flowAnimationNames[flow]) return;
      setFlow(undefined);
    }

    indicator.addEventListener("animationcancel", onAnimationCancel);
    return () => indicator.removeEventListener("animationcancel", onAnimationCancel);
  }, [flow]);

  function finishFlow(event: ReactAnimationEvent<HTMLSpanElement>) {
    if (!flow || event.animationName !== flowAnimationNames[flow]) return;
    setFlow(undefined);
  }

  function goToSectionRoot(event: MouseEvent<HTMLAnchorElement>, section: SiteSection) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    event.preventDefault();
    const href = section === "docs" ? docsUrl : blogUrl;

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
    if (section === "blog" && blogDetailMatches) {
      navigateToBlogList();
      return;
    }
    navigate(href);
  }

  function switchSection(event: MouseEvent<HTMLAnchorElement>, section: SiteSection) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    event.preventDefault();

    const remembered = readSectionLocation(section, currentLocale);
    const target = remembered ?? {
      href: section === "docs" ? docsUrl : blogUrl,
      scrollY: 0,
    };

    navigate(target.href, { scroll: false, restore: target });
  }

  return (
    <nav
      ref={switchRef}
      aria-label={copy.label}
      className={cn(
        "relative inline-grid h-8 w-[5.75rem] shrink-0 cursor-pointer grid-cols-2 items-center overflow-hidden rounded-full border bg-fd-secondary/60 p-0.5 text-[0.6875rem] font-semibold tracking-wide text-fd-muted-foreground shadow-inner",
        className,
      )}
    >
      <span
        ref={indicatorRef}
        aria-hidden
        data-flow={pendingFlow ?? flow}
        onAnimationEnd={finishFlow}
        className={cn(
          "site-switch-indicator pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-0.125rem)] -skew-x-6 overflow-hidden rounded-full bg-linear-to-r from-fd-primary to-fd-primary/75 shadow-[0_0_12px_var(--color-fd-primary)] transition-transform duration-(--site-motion-switch) ease-(--site-motion-ease-out) motion-reduce:transition-none",
          blogActive && "translate-x-full",
          !hasSelection && "opacity-0",
        )}
      />
      {!hasSelection && (
        <span
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-px -translate-x-1/2 -translate-y-1/2 -skew-x-6 bg-fd-border"
        />
      )}
      <NextLink
        href={docsActive ? docsUrl : sectionHrefs.docs}
        scroll={docsActive}
        data-site-managed=""
        aria-current={docsActive ? "page" : undefined}
        onClick={
          docsActive
            ? (event) => {
                goToSectionRoot(event, "docs");
              }
            : (event) => {
                switchSection(event, "docs");
              }
        }
        className={cn(
          "relative z-10 flex h-full cursor-pointer items-center justify-center transition-colors duration-200 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring",
          docsActive ? "text-fd-primary-foreground" : "hover:text-fd-accent-foreground",
        )}
      >
        {copy.docs}
      </NextLink>
      <NextLink
        href={blogActive ? blogUrl : sectionHrefs.blog}
        scroll={blogActive}
        data-site-managed=""
        aria-current={blogActive ? "page" : undefined}
        onMouseEnter={blogDetailMatches ? prepareBlogReturn : undefined}
        onFocus={blogDetailMatches ? prepareBlogReturn : undefined}
        onTouchStart={blogDetailMatches ? prepareBlogReturn : undefined}
        onPointerDown={blogDetailMatches ? prepareBlogReturn : undefined}
        onClick={
          blogActive
            ? (event) => {
                goToSectionRoot(event, "blog");
              }
            : (event) => {
                switchSection(event, "blog");
              }
        }
        className={cn(
          "relative z-10 flex h-full cursor-pointer items-center justify-center transition-colors duration-200 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring",
          blogActive ? "text-fd-primary-foreground" : "hover:text-fd-accent-foreground",
        )}
      >
        {copy.blog}
      </NextLink>
    </nav>
  );
}
