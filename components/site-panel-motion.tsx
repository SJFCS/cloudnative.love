"use client";

import { usePathname } from "fumadocs-core/framework";
import { useLayoutEffect, useRef } from "react";
import { SITE_MOBILE_MEDIA_QUERY, SITE_REDUCED_MOTION_MEDIA_QUERY } from "@/lib/site-breakpoints";
import { getSiteSection } from "@/lib/site-section";

const enterAttribute = "data-site-mobile-panel-enter";
const enterAnimationNames = new Set(["site-mobile-panel-in", "site-mobile-toc-in"]);
let activeGeneration = 0;

export function SitePanelEnterGuard() {
  const pathname = usePathname();
  const previousPathname = useRef(pathname);

  useLayoutEffect(() => {
    const previous = previousPathname.current;
    previousPathname.current = pathname;

    if (
      previous === pathname ||
      getSiteSection(previous) === getSiteSection(pathname) ||
      !window.matchMedia(SITE_MOBILE_MEDIA_QUERY).matches ||
      window.matchMedia(SITE_REDUCED_MOTION_MEDIA_QUERY).matches
    ) {
      return;
    }

    const root = document.documentElement;
    const generation = ++activeGeneration;
    root.setAttribute(enterAttribute, "");
    const panels = document.querySelectorAll<HTMLElement>(
      "[data-site-panel], [data-site-mobile-panel]",
    );

    if (panels.length === 0) {
      root.removeAttribute(enterAttribute);
      return;
    }

    let frame = 0;
    let cancelled = false;

    function finish() {
      if (cancelled || generation !== activeGeneration) return;
      root.removeAttribute(enterAttribute);
    }

    frame = window.requestAnimationFrame(() => {
      const animations = [...panels].flatMap((panel) =>
        panel
          .getAnimations()
          .filter(
            (animation): animation is CSSAnimation =>
              typeof (animation as CSSAnimation).animationName === "string" &&
              enterAnimationNames.has((animation as CSSAnimation).animationName),
          ),
      );

      if (animations.length === 0) {
        finish();
        return;
      }

      void Promise.allSettled(animations.map((animation) => animation.finished)).then(finish);
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      if (generation === activeGeneration) {
        activeGeneration += 1;
        root.removeAttribute(enterAttribute);
      }
    };
  }, [pathname]);

  return null;
}
