"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef } from "react";
import { flushSync } from "react-dom";
import { readBlogReturnLocation } from "@/lib/blog-return-storage";
import {
  BLOG_TO_LIST_TRANSITION,
  type BlogNavigationPost,
  clearBlogPendingNavigation,
  normalizeBlogPath,
  prepareBlogListNavigation,
} from "./layout-state";

interface PreparedListNavigation {
  push(options?: { scroll?: boolean; transitionTypes?: string[] }): void;
}

export function useBlogReturnNavigation({
  post,
  listUrl,
}: {
  post: BlogNavigationPost | null;
  listUrl: string;
}) {
  const router = useRouter();
  const preparedRef = useRef<PreparedListNavigation | null>(null);
  const preparedKeyRef = useRef<string | null>(null);

  const prepare = useCallback(() => {
    if (!post) return;

    const key = `${listUrl}\n${post.url}`;
    if (preparedKeyRef.current === key) {
      if (preparedRef.current || !router.experimental_prepare) return;
    } else {
      preparedKeyRef.current = key;
      preparedRef.current = null;
    }

    if (router.experimental_prepare) {
      preparedRef.current = router.experimental_prepare(listUrl);
      return;
    }

    router.prefetch(listUrl, { kind: "navigation" });
  }, [listUrl, post, router]);

  const navigateToBlogList = useCallback(() => {
    if (!post) return;

    const memory = readBlogReturnLocation();
    const scrollY =
      memory &&
      normalizeBlogPath(memory.postUrl) === normalizeBlogPath(post.url) &&
      normalizeBlogPath(memory.listUrl) === normalizeBlogPath(listUrl)
        ? memory.scrollY
        : 0;
    const pending = flushSync(() => prepareBlogListNavigation({ post, listUrl, scrollY }));
    const prepared =
      preparedKeyRef.current === `${listUrl}\n${post.url}` ? preparedRef.current : null;
    preparedRef.current = null;
    const options = {
      scroll: false,
      ...(pending.animate ? { transitionTypes: [BLOG_TO_LIST_TRANSITION] } : {}),
    };

    try {
      if (prepared) {
        prepared.push(options);
      } else {
        router.push(listUrl, options);
      }
    } catch {
      clearBlogPendingNavigation(pending.id);
      router.push(listUrl, options);
    }
  }, [listUrl, post, router]);

  return { prepare, navigateToBlogList };
}
