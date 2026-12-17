"use client";

import { useLayoutEffect, useRef } from "react";
import { getBlogPendingNavigation } from "./layout-state";

const compactMediaQuery = "(max-width: 1279px)";
const reducedMotionMediaQuery = "(prefers-reduced-motion: reduce)";
const cardMotionDuration = 460;
const cardMotionEasing = "cubic-bezier(0.22, 1, 0.36, 1)";
const animatingAttribute = "data-blog-card-animating";

let previousArticleUrl: string | null = null;

export function BlogArticleCardMotion({ url }: { url: string }) {
  const settledUrlRef = useRef<string | null>(null);
  const shouldAnimateRef = useRef(false);

  useLayoutEffect(() => {
    if (settledUrlRef.current !== url) {
      const previousUrl = previousArticleUrl;
      previousArticleUrl = url;
      const pending = getBlogPendingNavigation();
      const pendingDetailOwnsMotion = pending?.direction === "to-post";
      const sharedTransitionActive = Boolean(pending?.animate && !pending.slow);

      shouldAnimateRef.current =
        previousUrl !== null &&
        previousUrl !== url &&
        !sharedTransitionActive &&
        !pendingDetailOwnsMotion;
      settledUrlRef.current = url;
    }

    if (!shouldAnimateRef.current) return;
    if (!window.matchMedia(compactMediaQuery).matches) return;
    if (window.matchMedia(reducedMotionMediaQuery).matches) return;

    const card = document.querySelector<HTMLElement>("[data-blog-detail-card]");
    if (!card) return;

    const toc = document.querySelector<HTMLElement>("[data-site-mobile-panel]");
    const header = document.querySelector<HTMLElement>("[data-blog-layout-header]");
    const offset = toc ? 40 : 8;
    const root = document.documentElement;

    const animations: Animation[] = [
      card.animate([{ transform: `translateY(-${offset}px)` }, { transform: "translateY(0)" }], {
        duration: cardMotionDuration,
        easing: cardMotionEasing,
        fill: "backwards",
      }),
    ];

    if (toc) {
      animations.push(
        toc.animate([{ transform: `translateY(-${offset}px)` }, { transform: "translateY(0)" }], {
          duration: cardMotionDuration,
          easing: cardMotionEasing,
          fill: "backwards",
        }),
      );
    }

    if (header) {
      animations.push(
        header.animate(
          [
            { opacity: 0.35, transform: "translateY(-14px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          {
            duration: cardMotionDuration,
            easing: cardMotionEasing,
            fill: "backwards",
          },
        ),
      );
    }

    root.setAttribute(animatingAttribute, "");
    let cancelled = false;

    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (!cancelled) root.removeAttribute(animatingAttribute);
    });

    return () => {
      cancelled = true;
      root.removeAttribute(animatingAttribute);
      for (const animation of animations) animation.cancel();
    };
  }, [url]);

  return null;
}
