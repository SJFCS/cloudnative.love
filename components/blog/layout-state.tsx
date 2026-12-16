"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { BlogPost } from "@/lib/blog";
import {
  BLOG_LAYOUT_CHANGE_EVENT,
  BLOG_LAYOUT_STORAGE_KEY,
  type BlogLayout,
  isBlogLayout,
} from "@/lib/blog-layout";
import { readBlogReturnLocation, writeBlogReturnLocation } from "@/lib/blog-return-storage";
import { getSiteScrollContainer } from "@/lib/site-scroll";

export const BLOG_TO_POST_TRANSITION = "blog-to-post";
export const BLOG_TO_LIST_TRANSITION = "blog-to-list";
export const BLOG_SHARED_TRANSITION_DURATION = 360;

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

const layoutListeners = new Set<() => void>();
const pendingListeners = new Set<() => void>();
const currentBlogDetailListeners = new Set<() => void>();
const navigationFailsafeMs = 10_000;
let nextPendingId = 0;
let pendingNavigation: BlogPendingNavigation | null = null;
let currentBlogDetail: { post: BlogNavigationPost; listUrl: string } | null = null;
let pendingClearTimer: number | undefined;
let browserListRestore: { path: string; scrollY: number } | null = null;
let layoutTransitionGeneration = 0;
let activeLayoutTransition: NativeViewTransition | null = null;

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

function readBlogLayout(defaultLayout: BlogLayout): BlogLayout {
  if (typeof document !== "undefined") {
    const current = document.documentElement.dataset.blogLayout;
    if (isBlogLayout(current)) return current;
  }

  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(BLOG_LAYOUT_STORAGE_KEY);
      if (isBlogLayout(stored)) return stored;
    } catch {
      // Fall through to the configured default when storage is unavailable.
    }
  }

  return defaultLayout;
}

function notifyLayoutChange() {
  for (const listener of layoutListeners) listener();
}

function subscribeBlogLayout(listener: () => void) {
  layoutListeners.add(listener);
  const handleEvent = () => listener();
  window.addEventListener(BLOG_LAYOUT_CHANGE_EVENT, handleEvent);
  return () => {
    layoutListeners.delete(listener);
    window.removeEventListener(BLOG_LAYOUT_CHANGE_EVENT, handleEvent);
  };
}

export function useBlogLayout(defaultLayout: BlogLayout) {
  return useSyncExternalStore(
    subscribeBlogLayout,
    () => readBlogLayout(defaultLayout),
    () => defaultLayout,
  );
}

function writeBlogLayoutPreference(layout: BlogLayout) {
  try {
    window.localStorage.setItem(BLOG_LAYOUT_STORAGE_KEY, layout);
  } catch {
    // The in-page layout still works when storage is unavailable.
  }
}

export function setBlogLayout(layout: BlogLayout) {
  if (!isBlogLayout(layout) || typeof document === "undefined") return;

  const root = document.documentElement;
  if (root.dataset.blogLayout === layout) return;

  writeBlogLayoutPreference(layout);
  const applyLayout = () => {
    root.dataset.blogLayout = layout;
    notifyLayoutChange();
  };
  let transitionActive = false;
  try {
    transitionActive = root.matches(":active-view-transition");
  } catch {
    transitionActive = false;
  }
  const transitionDocument = document as NativeViewTransitionDocument;
  if (
    typeof transitionDocument.startViewTransition !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    transitionActive
  ) {
    applyLayout();
    return;
  }

  const generation = ++layoutTransitionGeneration;
  activeLayoutTransition?.skipTransition();
  root.setAttribute("data-blog-layout-transition", "");

  try {
    const transition = transitionDocument.startViewTransition(() => {
      flushSync(applyLayout);
    });
    activeLayoutTransition = transition;
    void transition.finished
      .catch(() => undefined)
      .finally(() => {
        if (layoutTransitionGeneration !== generation) return;
        activeLayoutTransition = null;
        root.removeAttribute("data-blog-layout-transition");
      });
  } catch {
    if (layoutTransitionGeneration === generation) {
      activeLayoutTransition = null;
      root.removeAttribute("data-blog-layout-transition");
    }
    applyLayout();
  }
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
      const delay = pending.animate && !pending.slow ? BLOG_SHARED_TRANSITION_DURATION + 40 : 60;
      schedulePendingClear(pending.id, delay);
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
