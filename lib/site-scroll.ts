import { SITE_REDUCED_MOTION_MEDIA_QUERY } from "@/lib/site-breakpoints";

export const SITE_SCROLL_SELECTOR = "[data-site-scroll]";

export function getSiteScrollContainer() {
  if (typeof document === "undefined") return null;
  return document.querySelector<HTMLElement>(SITE_SCROLL_SELECTOR);
}

export function getSiteScrollTop() {
  if (typeof window === "undefined") return 0;
  return getSiteScrollContainer()?.scrollTop ?? window.scrollY;
}

export function scrollSiteTo(top: number, behavior: ScrollBehavior = "auto") {
  if (typeof window === "undefined") return;

  const nextTop = Math.max(0, top);
  const resolvedBehavior =
    behavior === "smooth" && window.matchMedia(SITE_REDUCED_MOTION_MEDIA_QUERY).matches
      ? "auto"
      : behavior;
  const container = getSiteScrollContainer();
  if (container) {
    container.scrollTo({ top: nextTop, behavior: resolvedBehavior });
    return;
  }

  window.scrollTo({ top: nextTop, behavior: resolvedBehavior });
}
