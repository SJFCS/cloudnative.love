"use client";

import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Fragment,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { ReadingStatsBadge } from "@/components/reading-stats";
import { SitePage } from "@/components/site-page";
import { getBlogListCopy } from "@/lib/blog-copy";
import {
  type ArticleNavPlacement,
  type ArticleNavTab,
  defaultArticleNavPlacement,
  defaultArticleNavTab,
} from "@/lib/blog-navigation-shared";
import { cn } from "@/lib/cn";
import { getSiteScrollContainer, getSiteScrollTop } from "@/lib/site-scroll";
import {
  BlogAuthors,
  BlogDate,
  BlogDescription,
  BlogHeader,
  BlogImage,
  BlogPage,
  BlogPinBadge,
  BlogTags,
  BlogTitle,
} from "./index";
import {
  BLOG_TO_POST_TRANSITION,
  type BlogNavigationPost,
  clearBlogPendingNavigation,
  getBlogPendingNavigation,
  markBlogPendingSlow,
  needsBlogNavigationAnimation,
  normalizeBlogPath,
  prepareBlogPostNavigation,
  setCurrentBlogDetail,
  useBlogListRestore,
  useBlogPendingNavigation,
} from "./layout-state";
import { BlogLayoutSwitch } from "./layout-switch";
import { BlogMobileTocPlaceholder } from "./mobile-toc";
import { BlogDetailMeta, BlogSharedText } from "./transitions";

const pendingNavigationDelay = 180;
const bodyPlaceholderDelay = 180;

interface PreparedPostNavigation {
  push(options?: { scroll?: boolean; transitionTypes?: string[] }): void;
}

export function BlogListExperience({
  posts,
  listUrl,
  tagsUrl,
  locale,
  articleNavPlacement = defaultArticleNavPlacement,
  articleNavDefaultTab = defaultArticleNavTab,
  children,
}: {
  posts: BlogNavigationPost[];
  listUrl: string;
  tagsUrl: string;
  locale: string;
  articleNavPlacement?: ArticleNavPlacement;
  articleNavDefaultTab?: ArticleNavTab;
  children: ReactNode;
}) {
  useBlogListRestore(listUrl);
  const pending = useBlogPendingNavigation();
  const [showPending, setShowPending] = useState(false);
  const pendingForList =
    pending?.direction === "to-post" &&
    pending.sourceListUrl !== undefined &&
    normalizeBlogPath(pending.sourceListUrl) === normalizeBlogPath(listUrl) &&
    posts.some((post) => normalizeBlogPath(post.url) === normalizeBlogPath(pending.sourceUrl))
      ? pending
      : null;
  const pendingId = pendingForList?.id;
  const pendingStartedAt = pendingForList?.startedAt;

  useEffect(() => {
    if (pendingId === undefined || pendingStartedAt === undefined) {
      setShowPending(false);
      return;
    }

    function showPendingDetail() {
      const current = getBlogPendingNavigation();
      if (!current || current.id !== pendingId) return;

      flushSync(() => {
        markBlogPendingSlow(current.id);
        setShowPending(true);
      });
    }

    const delay = Math.max(0, pendingNavigationDelay - (Date.now() - pendingStartedAt));
    if (delay === 0) {
      showPendingDetail();
      return;
    }

    const timer = window.setTimeout(showPendingDetail, delay);
    return () => window.clearTimeout(timer);
  }, [pendingId, pendingStartedAt]);

  if (showPending && pending && pending.id === pendingId) {
    const hasToc = pending.post.hasToc;
    const reserveToc = hasToc && !pending.post.encrypted;

    return (
      <>
        {reserveToc && <BlogMobileTocPlaceholder title={pending.post.title} className="-mb-2" />}
        <SitePage panel="blog" tocMask={hasToc}>
          <BlogPendingDetail
            post={pending.post}
            posts={posts}
            listUrl={listUrl}
            tagsUrl={tagsUrl}
            locale={locale}
            startedAt={pending.startedAt}
            articleNavPlacement={articleNavPlacement}
            articleNavDefaultTab={articleNavDefaultTab}
          />
        </SitePage>
      </>
    );
  }

  return <SitePage panel="blog">{children}</SitePage>;
}

export function BlogDetailExperience({
  locale,
  listUrl,
  tagsUrl,
  currentUrl,
  post,
  posts,
  showImages,
  children,
}: {
  locale: string;
  listUrl: string;
  tagsUrl: string;
  currentUrl: string;
  post: BlogNavigationPost;
  posts: BlogNavigationPost[];
  showImages: boolean;
  children: ReactNode;
}) {
  const pending = useBlogPendingNavigation();
  const [showPendingList, setShowPendingList] = useState(false);
  useLayoutEffect(() => {
    setCurrentBlogDetail({ post, listUrl });
    return () => setCurrentBlogDetail(null);
  }, [listUrl, post]);
  const pendingForList =
    pending?.direction === "to-list" &&
    pending.animate &&
    normalizeBlogPath(pending.targetUrl) === normalizeBlogPath(listUrl) &&
    normalizeBlogPath(pending.sourceUrl) === normalizeBlogPath(currentUrl)
      ? pending
      : null;
  const pendingId = pendingForList?.id;
  const pendingStartedAt = pendingForList?.startedAt;

  useEffect(() => {
    if (pendingId === undefined || pendingStartedAt === undefined) {
      setShowPendingList(false);
      return;
    }

    function showPendingListView() {
      const current = getBlogPendingNavigation();
      if (!current || current.id !== pendingId || !current.animate) return;

      flushSync(() => {
        markBlogPendingSlow(current.id);
        setShowPendingList(true);
      });
    }

    const delay = Math.max(0, pendingNavigationDelay - (Date.now() - pendingStartedAt));
    if (delay === 0) {
      showPendingListView();
      return;
    }

    const timer = window.setTimeout(showPendingListView, delay);
    return () => window.clearTimeout(timer);
  }, [pendingId, pendingStartedAt]);

  if (showPendingList && pending && pending.id === pendingId && pending.animate) {
    return (
      <BlogPendingList
        locale={locale}
        listUrl={listUrl}
        tagsUrl={tagsUrl}
        posts={posts}
        showImages={showImages}
        scrollY={pending.scrollY}
      />
    );
  }

  return <>{children}</>;
}

function BlogPendingList({
  locale,
  listUrl,
  tagsUrl,
  posts,
  showImages,
  scrollY,
}: {
  locale: string;
  listUrl: string;
  tagsUrl: string;
  posts: BlogNavigationPost[];
  showImages: boolean;
  scrollY: number;
}) {
  const copy = getBlogListCopy(locale);

  useLayoutEffect(() => {
    const container = getSiteScrollContainer();
    if (container) {
      const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
      container.scrollTop = Math.min(scrollY, maxScroll);
      return;
    }

    window.scrollTo(0, scrollY);
  }, [scrollY]);

  return (
    <SitePage panel="blog">
      <div
        data-blog-pending-list=""
        aria-busy="true"
        className="blog-pending-list flex w-full flex-1 flex-col gap-6 px-4 py-12"
      >
        <BlogHeader data-blog-layout-header="">
          <div className="flex w-full flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <BlogTitle>{copy.title}</BlogTitle>
              <BlogDescription className="mt-2">{copy.description}</BlogDescription>
            </div>
            <BlogLayoutSwitch locale={locale} />
          </div>
          <Link href={tagsUrl} className="text-sm font-medium text-fd-primary hover:underline">
            {copy.tags}
          </Link>
        </BlogHeader>
        <BlogPostList
          posts={posts}
          showImages={showImages}
          locale={locale}
          listUrl={listUrl}
          tagsUrl={tagsUrl}
          pending
        />
        <span className="sr-only">{locale === "zh" ? "正在加载博客" : "Loading blog"}</span>
      </div>
    </SitePage>
  );
}

export function BlogPostList({
  posts,
  showImages,
  locale,
  listUrl,
  tagsUrl,
  pending = false,
}: {
  posts: BlogNavigationPost[];
  showImages: boolean;
  locale: string;
  listUrl: string;
  tagsUrl: string;
  pending?: boolean;
}) {
  const [animateNavigation, setAnimateNavigation] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const pendingNavigation = useBlogPendingNavigation();
  const skipTagAnimation = useRef(
    pendingNavigation?.direction === "to-list" &&
      pendingNavigation.slow &&
      normalizeBlogPath(pendingNavigation.targetUrl) === normalizeBlogPath(listUrl),
  ).current;

  useEffect(() => {
    setAnimateNavigation(needsBlogNavigationAnimation());
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;

    const tagContainers = [...list.querySelectorAll<HTMLElement>(".blog-post-tags")].filter(
      (container) => container.querySelector("[data-blog-tag]") !== null,
    );
    if (pending || skipTagAnimation) {
      for (const container of tagContainers) {
        container.setAttribute("data-blog-revealed", "instant");
      }
      return;
    }

    if (
      !("IntersectionObserver" in window) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      delete document.documentElement.dataset.blogMotion;
      for (const container of tagContainers) {
        container.setAttribute("data-blog-revealed", "true");
      }
      return;
    }

    document.documentElement.dataset.blogMotion = "on";
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-blog-revealed", "true");
          observer.unobserve(entry.target);
        }
      },
      {
        root: getSiteScrollContainer(),
        rootMargin: "0px 0px -4% 0px",
        threshold: 0.01,
      },
    );
    for (const container of tagContainers) {
      if (!container.hasAttribute("data-blog-revealed")) observer.observe(container);
    }
    return () => observer.disconnect();
  }, [pending, skipTagAnimation]);

  return (
    <ul
      ref={listRef}
      data-blog-layout-surface=""
      data-flat-featured={Math.min(posts.length, 3)}
      inert={pending || undefined}
      aria-hidden={pending || undefined}
      className={cn("blog-post-list", pending && "pointer-events-none select-none")}
    >
      {posts.map((post, index) => (
        <BlogPostItem
          key={post.url}
          post={post}
          index={index}
          showImage={showImages}
          locale={locale}
          listUrl={listUrl}
          tagsUrl={tagsUrl}
          animateNavigation={animateNavigation}
        />
      ))}
    </ul>
  );
}

function BlogPostItem({
  post,
  index,
  showImage,
  locale,
  listUrl,
  tagsUrl,
  animateNavigation,
}: {
  post: BlogNavigationPost;
  index: number;
  showImage: boolean;
  locale: string;
  listUrl: string;
  tagsUrl: string;
  animateNavigation: boolean;
}) {
  const router = useRouter();
  const preparedRef = useRef<PreparedPostNavigation | null>(null);
  const featured = index === 0 ? "lead" : index < 3 ? "secondary" : undefined;
  const readingStats = {
    words: post.words ?? 0,
    minutes: post.minutes ?? 0,
  };
  const hasReadingStats = readingStats.words > 0 || readingStats.minutes > 0;

  function preparePost() {
    if (preparedRef.current) return;

    if (router.experimental_prepare) {
      preparedRef.current = router.experimental_prepare(post.url);
      return;
    }

    router.prefetch(post.url, { kind: "navigation" });
  }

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

    const scrollY = getSiteScrollTop();
    const prepared = preparedRef.current;
    preparedRef.current = null;
    event.preventDefault();
    flushSync(() => {
      prepareBlogPostNavigation({ post, listUrl, scrollY });
    });

    const transitionTypes = animateNavigation ? [BLOG_TO_POST_TRANSITION] : undefined;
    try {
      if (prepared) {
        prepared.push({ transitionTypes });
      } else {
        router.push(post.url, { transitionTypes });
      }
    } catch {
      clearBlogPendingNavigation();
      router.push(post.url, { transitionTypes });
    }
  }

  return (
    <li
      className={featured ? `blog-post-item blog-post-item--${featured}` : "blog-post-item"}
      data-blog-index={featured ? index : undefined}
    >
      <article className="blog-post-entry">
        <div className="blog-post-date">
          {post.date ? <BlogDate date={post.date} /> : <span aria-hidden="true">—</span>}
        </div>

        <div className="blog-post-main">
          <Link
            href={post.url}
            prefetch={false}
            transitionTypes={animateNavigation ? [BLOG_TO_POST_TRANSITION] : undefined}
            className="blog-post-link"
            onMouseEnter={preparePost}
            onFocus={preparePost}
            onTouchStart={preparePost}
            onPointerDown={preparePost}
            onClick={handleClick}
          >
            {showImage && post.image && (
              <div className="blog-post-media">
                <BlogImage
                  src={post.image}
                  alt=""
                  width={1200}
                  height={630}
                  loading="lazy"
                  sizes="(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 100vw"
                  className="blog-post-image"
                />
              </div>
            )}

            <div className="blog-post-copy">
              <div className="blog-post-heading">
                <BlogSharedText
                  as="h2"
                  kind="title"
                  surface="list"
                  url={post.url}
                  className="blog-post-title"
                >
                  {post.title}
                </BlogSharedText>
                <BlogPinBadge pin={post.pin} locale={locale} className="shrink-0" />
              </div>
              {post.description && (
                <BlogSharedText
                  as="p"
                  kind="summary"
                  surface="list"
                  url={post.url}
                  className="blog-post-description"
                >
                  {post.description}
                </BlogSharedText>
              )}
            </div>
          </Link>

          <div className="blog-post-meta">
            {post.authors.length > 0 && post.authorAvatars && (
              <div className="blog-post-authors">
                {post.authors.map((author, index) => (
                  <Fragment key={author.name}>{post.authorAvatars?.[index]}</Fragment>
                ))}
              </div>
            )}
            {hasReadingStats && (
              <ReadingStatsBadge
                stats={readingStats}
                locale={locale}
                className="blog-post-reading"
              />
            )}
            {post.date && <BlogDate date={post.date} className="blog-post-card-date" />}
          </div>
        </div>

        <div className="blog-post-tags">
          <BlogTags
            tags={post.tags}
            tagsUrl={tagsUrl}
            tagsLabel={locale === "zh" ? "查看全部标签" : "Browse all tags"}
          />
        </div>
      </article>
    </li>
  );
}

function BlogPendingDetail({
  post,
  posts,
  listUrl,
  tagsUrl,
  locale,
  startedAt,
  articleNavPlacement,
  articleNavDefaultTab,
}: {
  post: BlogNavigationPost;
  posts: BlogNavigationPost[];
  listUrl: string;
  tagsUrl: string;
  locale: string;
  startedAt: number;
  articleNavPlacement: ArticleNavPlacement;
  articleNavDefaultTab: ArticleNavTab;
}) {
  const router = useRouter();
  const [showBodyPlaceholder, setShowBodyPlaceholder] = useState(
    () => Date.now() - startedAt >= bodyPlaceholderDelay,
  );
  const readingStats = {
    words: post.words ?? 0,
    minutes: post.minutes ?? 0,
  };
  const hasReadingStats = readingStats.words > 0 || readingStats.minutes > 0;

  useEffect(() => {
    const delay = Math.max(0, startedAt + bodyPlaceholderDelay - Date.now());
    if (delay === 0) {
      setShowBodyPlaceholder(true);
      return;
    }
    const timer = window.setTimeout(() => setShowBodyPlaceholder(true), delay);
    return () => window.clearTimeout(timer);
  }, [startedAt]);

  function handleBackClick(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    event.preventDefault();
    clearBlogPendingNavigation();
    router.push(listUrl, { scroll: false });
  }

  return (
    <BlogPage
      locale={locale}
      posts={posts}
      currentUrl={post.url}
      articleNav={post.articleNav ?? articleNavPlacement}
      articleNavDefaultTab={articleNavDefaultTab}
      reserveToc={post.hasToc && !post.encrypted}
      layoutClassName="blog-pending-detail"
      data-blog-pending-detail=""
      aria-busy="true"
    >
      <BlogHeader data-blog-layout-header="" className="pb-4">
        <div className="flex w-full items-center justify-between gap-3">
          <a
            href={listUrl}
            className="inline-flex items-center gap-2 text-sm text-fd-muted-foreground transition-colors hover:text-fd-accent-foreground"
            onClick={handleBackClick}
          >
            <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
            {locale === "zh" ? "返回博客" : "Back to Blog"}
          </a>
          <BlogLayoutSwitch locale={locale} />
        </div>
        <div className="flex w-full items-start justify-between gap-3">
          <BlogTitle>{post.title}</BlogTitle>
          <BlogPinBadge pin={post.pin} locale={locale} className="mt-1 shrink-0" />
        </div>
        {post.description && <BlogDescription>{post.description}</BlogDescription>}
        <BlogDetailMeta url={post.url}>
          <BlogAuthors authors={post.authors} avatars={post.detailAuthorAvatars} />
          <BlogTags
            tags={post.tags}
            tagsUrl={tagsUrl}
            tagsLabel={locale === "zh" ? "查看全部标签" : "Browse all tags"}
          />
          <div className="flex w-full flex-wrap items-center gap-2 text-sm text-fd-muted-foreground">
            {(post.date || hasReadingStats) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {post.date && <BlogDate date={post.date} />}
                {hasReadingStats && <ReadingStatsBadge stats={readingStats} locale={locale} />}
              </div>
            )}
            <div
              aria-hidden="true"
              className="invisible flex flex-wrap items-center gap-2 sm:ms-auto"
            >
              <span className="h-[30px] w-[134px]" />
              <span className="h-[30px] w-[69px]" />
            </div>
          </div>
        </BlogDetailMeta>
      </BlogHeader>

      {showBodyPlaceholder && !post.encrypted && (
        <div data-blog-body-placeholder="" aria-hidden="true" className="flex flex-col gap-4">
          <div className="h-7 w-3/5 rounded-md bg-fd-muted/65" />
          <div className="h-4 w-full rounded-md bg-fd-muted/50" />
          <div className="h-4 w-11/12 rounded-md bg-fd-muted/50" />
          <div className="h-4 w-4/5 rounded-md bg-fd-muted/50" />
          <div className="mt-2 h-44 w-full rounded-2xl bg-fd-muted/40" />
          <div className="h-4 w-full rounded-md bg-fd-muted/50" />
          <div className="h-4 w-10/12 rounded-md bg-fd-muted/50" />
          <div className="h-4 w-2/3 rounded-md bg-fd-muted/50" />
        </div>
      )}

      <span className="sr-only">{locale === "zh" ? "正在加载文章" : "Loading article"}</span>
    </BlogPage>
  );
}
