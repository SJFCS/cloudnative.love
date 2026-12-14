"use client";

import Link from "fumadocs-core/link";
import { useMediaQuery } from "fumadocs-core/utils/use-media-query";
import { useI18n } from "fumadocs-ui/contexts/i18n";
import { type ComponentProps, useLayoutEffect, useRef, useState } from "react";
import { GitHubIcon } from "@/components/github-icon";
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
      className={cn(
        "relative inline-flex min-w-0 max-w-full items-center justify-end gap-1",
        className,
      )}
    >
      <div
        data-site-actions=""
        className="inline-flex min-w-0 max-w-full items-center justify-end gap-1"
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
      </div>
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
