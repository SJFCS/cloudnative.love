"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import type { BlogPost } from "@/lib/blog";
import { readBlogReturnLocation, writeBlogReturnLocation } from "@/lib/blog-return-storage";
import { getSiteScrollContainer } from "@/lib/site-scroll";

export const BLOG_TO_POST_TRANSITION = "blog-to-post";
export const BLOG_TO_LIST_TRANSITION = "blog-to-list";

export interface BlogNavigationPost extends BlogPost {
  words: number;
  minutes: number;
  hasToc: boolean;
  authorAvatars?: ReactNode[];
  detailAuthorAvatars?: ReactNode[];
}

export interface BlogPendingNavigation {
  id: number;
  direction: "to-post" | "to-list";
  sourceUrl: string;
  targetUrl: string;
  sourceListUrl?: string;
  post: BlogNavigationPost;
  scrollY: number;
  startedAt: number;
  animate: boolean;
  slow: boolean;
}

interface NativeViewTransition {
  skipTransition: () => void;
  finished: Promise<void>;
}

type NativeViewTransitionDocument = Document & {
  startViewTransition?: (
    callback: () => void | Promise<void>,
    options?: { types?: string[] },
  ) => NativeViewTransition;
};

const pendingListeners = new Set<() => void>();
const currentBlogDetailListeners = new Set<() => void>();
const navigationFailsafeMs = 10_000;
let nextPendingId = 0;
let pendingNavigation: BlogPendingNavigation | null = null;
let currentBlogDetail: { post: BlogNavigationPost; listUrl: string } | null = null;
let pendingClearTimer: number | undefined;
let browserListRestore: { path: string; scrollY: number } | null = null;

export function normalizeBlogPath(value: string) {
  const pathname =
    value.startsWith("http://") || value.startsWith("https://")
      ? new URL(value).pathname
      : value.split(/[?#]/, 1)[0] || "/";
  return pathname.replace(/\/+$/, "") || "/";
}

export function needsBlogNavigationAnimation() {
  if (typeof document === "undefined" || typeof window === "undefined") return false;
  const documentWithTransitions = document as NativeViewTransitionDocument;

  return (
    typeof documentWithTransitions.startViewTransition === "function" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function notifyPendingChange() {
  for (const listener of pendingListeners) listener();
}

function clearPendingTimer() {
  if (pendingClearTimer === undefined) return;
  window.clearTimeout(pendingClearTimer);
  pendingClearTimer = undefined;
}

function schedulePendingClear(id: number, delay: number) {
  clearPendingTimer();
  pendingClearTimer = window.setTimeout(() => clearBlogPendingNavigation(id), delay);
}

function isViewTransitionActive() {
  try {
    if (document.documentElement.matches(":active-view-transition")) return true;
  } catch {}

  return document.documentElement.getAnimations({ subtree: true }).some((animation) => {
    const effect = animation.effect;
    if (!effect || !("pseudoElement" in effect)) return false;
    const pseudoElement = (effect as AnimationEffect & { pseudoElement?: string | null })
      .pseudoElement;
    return (
      animation.playState === "running" && Boolean(pseudoElement?.startsWith("::view-transition"))
    );
  });
}

function schedulePendingClearAfterTransition(id: number) {
  clearPendingTimer();
  const startedAt = pendingNavigation?.startedAt ?? Date.now();
  const deadline = startedAt + navigationFailsafeMs;
  const startedWaitingAt = Date.now();
  let observedActive = false;

  function check() {
    if (!pendingNavigation || pendingNavigation.id !== id) return;

    const active = isViewTransitionActive();
    if (active) observedActive = true;

    if (
      Date.now() >= deadline ||
      (observedActive && !active) ||
      (!observedActive && Date.now() - startedWaitingAt >= 250)
    ) {
      clearBlogPendingNavigation(id);
      return;
    }

    pendingClearTimer = window.setTimeout(check, 40);
  }

  pendingClearTimer = window.setTimeout(check, 40);
}

function setPendingNavigation(next: BlogPendingNavigation | null) {
  pendingNavigation = next;
  notifyPendingChange();
}

export function getBlogPendingNavigation() {
  return pendingNavigation;
}

export function clearBlogPendingNavigation(id?: number) {
  if (!pendingNavigation || (id !== undefined && pendingNavigation.id !== id)) return;
  clearPendingTimer();
  setPendingNavigation(null);
}

export function subscribeBlogPendingNavigation(listener: () => void) {
  pendingListeners.add(listener);
  return () => pendingListeners.delete(listener);
}

export function useBlogPendingNavigation() {
  return useSyncExternalStore(subscribeBlogPendingNavigation, getBlogPendingNavigation, () => null);
}

function notifyCurrentBlogDetailChange() {
  for (const listener of currentBlogDetailListeners) listener();
}

export function setCurrentBlogDetail(next: { post: BlogNavigationPost; listUrl: string } | null) {
  currentBlogDetail = next;
  notifyCurrentBlogDetailChange();
}

export function useCurrentBlogDetail() {
  return useSyncExternalStore(
    (listener) => {
      currentBlogDetailListeners.add(listener);
      return () => currentBlogDetailListeners.delete(listener);
    },
    () => currentBlogDetail,
    () => null,
  );
}

export function prepareBlogPostNavigation({
  post,
  listUrl,
  scrollY,
}: {
  post: BlogNavigationPost;
  listUrl: string;
  scrollY: number;
}) {
  writeBlogReturnLocation({ postUrl: post.url, listUrl, scrollY });
  if (!needsBlogNavigationAnimation()) return null;

  const id = ++nextPendingId;
  const startedAt = Date.now();
  setPendingNavigation({
    id,
    direction: "to-post",
    sourceUrl: post.url,
    targetUrl: post.url,
    sourceListUrl: listUrl,
    post,
    scrollY,
    startedAt,
    animate: true,
    slow: false,
  });
  schedulePendingClear(id, navigationFailsafeMs);
  return id;
}

export function prepareBlogListNavigation({
  post,
  listUrl,
  scrollY,
}: {
  post: BlogNavigationPost;
  listUrl: string;
  scrollY: number;
}) {
  const id = ++nextPendingId;
  const animate = needsBlogNavigationAnimation();
  setPendingNavigation({
    id,
    direction: "to-list",
    sourceUrl: post.url,
    targetUrl: listUrl,
    post,
    scrollY,
    startedAt: Date.now(),
    animate,
    slow: false,
  });
  schedulePendingClear(id, navigationFailsafeMs);
  return { id, animate };
}

export function markBlogPendingSlow(id: number) {
  if (!pendingNavigation || pendingNavigation.id !== id || pendingNavigation.slow) return false;
  pendingNavigation = { ...pendingNavigation, slow: true };
  notifyPendingChange();
  return true;
}

export function isBlogPostSharedActive(
  pending: BlogPendingNavigation | null,
  {
    url,
    surface,
  }: {
    url: string;
    surface: "list" | "detail";
  },
) {
  if (!pending?.animate || pending.slow) return false;

  const path = normalizeBlogPath(url);
  if (surface === "detail") {
    return pending.direction === "to-post"
      ? normalizeBlogPath(pending.targetUrl) === path
      : normalizeBlogPath(pending.sourceUrl) === path;
  }

  return normalizeBlogPath(pending.sourceUrl) === path;
}

export function useBlogListRestore(listUrl: string) {
  useLayoutEffect(() => {
    const pending = getBlogPendingNavigation();
    let scrollY: number | null = null;

    if (
      pending?.direction === "to-list" &&
      normalizeBlogPath(pending.targetUrl) === normalizeBlogPath(listUrl)
    ) {
      scrollY = pending.scrollY;
    } else if (
      browserListRestore &&
      normalizeBlogPath(browserListRestore.path) === normalizeBlogPath(listUrl)
    ) {
      scrollY = browserListRestore.scrollY;
      browserListRestore = null;
    }

    if (scrollY === null) return;

    const container = getSiteScrollContainer();
    if (container) {
      const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
      container.scrollTop = Math.min(scrollY, maxScroll);
      return;
    }

    window.scrollTo(0, scrollY);
  }, [listUrl]);
}

export function BlogTransitionGuard() {
  const pathname = usePathname();

  useEffect(() => {
    function handlePopState() {
      clearBlogPendingNavigation();
      const location = readBlogReturnLocation();
      if (
        location &&
        normalizeBlogPath(location.listUrl) === normalizeBlogPath(window.location.pathname)
      ) {
        browserListRestore = {
          path: location.listUrl,
          scrollY: location.scrollY,
        };
      }
    }

    function handleOffline() {
      clearBlogPendingNavigation();
    }

    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) clearBlogPendingNavigation();
    }

    window.addEventListener("popstate", handlePopState);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, []);

  useEffect(() => {
    const pending = getBlogPendingNavigation();
    if (!pending) return;

    const current = normalizeBlogPath(pathname);
    if (current === normalizeBlogPath(pending.targetUrl)) {
      if (pending.animate && !pending.slow) {
        schedulePendingClearAfterTransition(pending.id);
      } else {
        schedulePendingClear(pending.id, 60);
      }
      return;
    }

    const sourceListMatches =
      pending.sourceListUrl !== undefined && current === normalizeBlogPath(pending.sourceListUrl);
    if (current !== normalizeBlogPath(pending.sourceUrl) && !sourceListMatches) {
      clearBlogPendingNavigation(pending.id);
    }
  }, [pathname]);

  return null;
}
