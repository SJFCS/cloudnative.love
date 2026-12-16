"use client";

import { ArrowLeftIcon } from "lucide-react";
import {
  type ComponentProps,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  ViewTransition,
} from "react";
import { cn } from "@/lib/cn";
import {
  BLOG_TO_LIST_TRANSITION,
  BLOG_TO_POST_TRANSITION,
  type BlogNavigationPost,
  isBlogPostSharedActive,
  useBlogPendingNavigation,
} from "./layout-state";
import { useBlogReturnNavigation } from "./use-blog-return-navigation";

const titleTransitionName = "blog-post-title";
const summaryTransitionName = "blog-post-summary";

export function BlogSharedText({
  as,
  kind,
  url,
  surface,
  className,
  children,
}: {
  as: "h1" | "h2" | "p";
  kind: "title" | "summary";
  url: string;
  surface: "list" | "detail";
  className?: string;
  children: ReactNode;
}) {
  const pending = useBlogPendingNavigation();
  const active = isBlogPostSharedActive(pending, { url, surface });
  const name = kind === "title" ? titleTransitionName : summaryTransitionName;
  const Tag = as;

  if (!active) {
    return <Tag className={className}>{children}</Tag>;
  }

  return (
    <ViewTransition
      name={name}
      default="none"
      enter={{
        [BLOG_TO_POST_TRANSITION]: "blog-shared",
        [BLOG_TO_LIST_TRANSITION]: "blog-shared",
        default: "none",
      }}
      exit={{
        [BLOG_TO_POST_TRANSITION]: "blog-shared",
        [BLOG_TO_LIST_TRANSITION]: "blog-shared",
        default: "none",
      }}
      share="blog-shared"
    >
      <Tag className={className}>{children}</Tag>
    </ViewTransition>
  );
}

export function BlogDetailMeta({ url, children }: { url: string; children: ReactNode }) {
  const pending = useBlogPendingNavigation();
  const active = isBlogPostSharedActive(pending, { url, surface: "detail" });

  return (
    <div
      className="flex w-full flex-col gap-4"
      style={active ? ({ viewTransitionName: "blog-detail-meta" } as CSSProperties) : undefined}
    >
      {children}
    </div>
  );
}

export function BlogBodyReveal({
  url,
  encrypted = false,
  className,
  children,
}: {
  url: string;
  encrypted?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const pending = useBlogPendingNavigation();
  const active =
    !encrypted &&
    pending?.direction === "to-post" &&
    isBlogPostSharedActive(pending, { url, surface: "detail" });

  return (
    <div
      className={cn("flex flex-col gap-6", className)}
      style={active ? ({ viewTransitionName: "blog-body" } as CSSProperties) : undefined}
    >
      {children}
    </div>
  );
}

export function BlogBackToIndexLink({
  post,
  listUrl,
  children,
  className,
  ...props
}: Omit<ComponentProps<"a">, "href"> & {
  post: BlogNavigationPost;
  listUrl: string;
  children: ReactNode;
}) {
  const { prepare, navigateToBlogList } = useBlogReturnNavigation({ post, listUrl });

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.currentTarget.hasAttribute("download") ||
      (event.currentTarget.target && event.currentTarget.target !== "_self")
    ) {
      return;
    }

    event.preventDefault();
    navigateToBlogList();
  }

  return (
    <a
      {...props}
      href={listUrl}
      className={cn(
        "inline-flex items-center gap-2 text-sm text-fd-muted-foreground transition-colors hover:text-fd-accent-foreground",
        className,
      )}
      onMouseEnter={prepare}
      onFocus={prepare}
      onTouchStart={prepare}
      onPointerDown={prepare}
      onClick={handleClick}
    >
      <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
      {children}
    </a>
  );
}
