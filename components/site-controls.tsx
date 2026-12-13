"use client";

import Link from "fumadocs-core/link";
import { useMediaQuery } from "fumadocs-core/utils/use-media-query";
import { useI18n } from "fumadocs-ui/contexts/i18n";
import { type ComponentProps, useLayoutEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { SITE_MOBILE_MEDIA_QUERY } from "@/lib/site-breakpoints";
import { LanguageSwitchRoot } from "./language-switch";
import { useSiteConfig } from "./site-config-provider";
import { SiteMoreMenu, SiteNavItem } from "./site-more-menu";
import { SiteSectionSwitch } from "./site-section-switch";
import { ThemeCycleButton } from "./theme-cycle-button";

const NAV_ITEM_GAP = 2;
const ACTIONS_GAP = 4;
const MORE_TRIGGER_WIDTH = 30;

function setsEqual(left: Set<number>, right: Set<number>) {
  if (left.size !== right.size) return false;
  for (const value of left) {
    if (!right.has(value)) return false;
  }
  return true;
}

function GitHubIcon(props: ComponentProps<"svg">) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

function GitHubLink() {
  const { locale } = useI18n();
  const { githubUrl } = useSiteConfig();
  const label = locale === "zh" ? "GitHub 仓库" : "GitHub repository";

  return (
    <Link
      href={githubUrl}
      external
      aria-label={label}
      title={label}
      className={cn(
        buttonVariants({ variant: "ghost", size: "icon-sm" }),
        "text-fd-muted-foreground",
      )}
    >
      <GitHubIcon />
    </Link>
  );
}

export function SiteControls({ className, ...props }: ComponentProps<"div">) {
  const { moreMenuLinks } = useSiteConfig();
  const isMobile = useMediaQuery(SITE_MOBILE_MEDIA_QUERY);
  const rootRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [visibleIndexes, setVisibleIndexes] = useState<Set<number> | null>(null);

  useLayoutEffect(() => {
    let cancelled = false;
    let frame = 0;

    const update = () => {
      if (cancelled) return;
      if (isMobile) {
        setVisibleIndexes(new Set());
        return;
      }

      const root = rootRef.current;
      const controls = controlsRef.current;
      const measure = measureRef.current;
      if (!root || !controls || !measure) return;

      const rootWidth = root.getBoundingClientRect().width;
      if (rootWidth === 0) return;

      const controlsWidth = controls.getBoundingClientRect().width;
      const widths = new Map<number, number>();
      measure.querySelectorAll<HTMLElement>("[data-site-menu-measure]").forEach((element) => {
        widths.set(Number(element.dataset.siteMenuMeasure), element.getBoundingClientRect().width);
      });

      const eligibleIndexes = moreMenuLinks.flatMap((link, index) =>
        link.collapse === "always" ? [] : [index],
      );
      let visibleCount = eligibleIndexes.length;
      let hiddenCount = moreMenuLinks.length - visibleCount;

      for (let pass = 0; pass <= moreMenuLinks.length; pass++) {
        const moreWidth = hiddenCount > 0 ? MORE_TRIGGER_WIDTH + ACTIONS_GAP : 0;
        const available =
          rootWidth - controlsWidth - moreWidth - (visibleCount > 0 ? ACTIONS_GAP : 0);
        let used = 0;
        let nextVisibleCount = 0;

        for (const index of eligibleIndexes) {
          const width = widths.get(index) ?? 0;
          const gap = nextVisibleCount > 0 ? NAV_ITEM_GAP : 0;
          if (used + width + gap > Math.max(available, 0)) break;
          used += width + gap;
          nextVisibleCount++;
        }

        const nextHiddenCount = moreMenuLinks.length - nextVisibleCount;
        if (nextVisibleCount === visibleCount && nextHiddenCount === hiddenCount) {
          break;
        }

        visibleCount = nextVisibleCount;
        hiddenCount = nextHiddenCount;
      }

      const nextVisible = new Set(eligibleIndexes.slice(0, visibleCount));
      setVisibleIndexes((current) =>
        current && setsEqual(current, nextVisible) ? current : nextVisible,
      );
    };

    const scheduleUpdate = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };

    scheduleUpdate();
    const observer = new ResizeObserver(scheduleUpdate);
    if (rootRef.current) observer.observe(rootRef.current);
    if (controlsRef.current) observer.observe(controlsRef.current);
    if (measureRef.current) observer.observe(measureRef.current);
    window.addEventListener("resize", scheduleUpdate);
    void document.fonts?.ready.then(scheduleUpdate);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [isMobile, moreMenuLinks]);

  const visibleLinks = moreMenuLinks.filter((link, index) =>
    visibleIndexes ? visibleIndexes.has(index) : link.collapse !== "always",
  );
  const hiddenLinks = moreMenuLinks.filter((link, index) =>
    visibleIndexes ? !visibleIndexes.has(index) : link.collapse === "always",
  );

  return (
    <div
      {...props}
      ref={rootRef}
      data-site-actions=""
      className={cn(
        "relative inline-flex min-w-0 max-w-full items-center justify-end gap-1",
        className,
      )}
    >
      {visibleLinks.length > 0 && (
        <div className="flex min-w-0 items-center gap-0.5 overflow-hidden">
          {moreMenuLinks.map((link, index) =>
            visibleIndexes?.has(index) || (!visibleIndexes && link.collapse !== "always") ? (
              <SiteNavItem key={link.id} item={link} />
            ) : null,
          )}
        </div>
      )}
      <div ref={controlsRef} className="flex shrink-0 items-center gap-1">
        <SiteSectionSwitch className="max-md:hidden" />
        <ThemeCycleButton />
        <LanguageSwitchRoot className="size-7.5 p-1.5 text-fd-muted-foreground" />
        <GitHubLink />
      </div>
      <SiteMoreMenu links={hiddenLinks} />
      <div
        ref={measureRef}
        aria-hidden="true"
        inert={true}
        className="pointer-events-none invisible absolute top-0 flex w-max items-center gap-0.5"
        style={{ insetInlineStart: "-10000px" }}
      >
        {moreMenuLinks.map((link, index) => (
          <div key={link.id} data-site-menu-measure={index}>
            <SiteNavItem item={link} measure />
          </div>
        ))}
      </div>
    </div>
  );
}
