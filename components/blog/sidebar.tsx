"use client";

import { useTranslations } from "@fuma-translate/react";
import Link from "fumadocs-core/link";
import { ListTree, ShareIcon, SparklesIcon, TextAlignStart } from "lucide-react";
import {
  type ComponentProps,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { BlogNavPost, BlogYearGroup } from "../../lib/blog-navigation";
import { groupPostsByYear } from "../../lib/blog-navigation";
import {
  type ArticleNavTab,
  countRelatedCandidates,
  groupRandomRelatedPosts,
} from "../../lib/blog-navigation-shared";
import { cn } from "../../lib/cn";
import { formatReadingWordCount } from "../../lib/reading-stats";
import { TOCScrollArea, useTOCItems } from "../toc";
import { TOCItem, TOCItems } from "../toc/default";

type SidebarTab = ArticleNavTab;
type TabDirection = "forward" | "backward";
let rememberedArticleNavTab: SidebarTab | undefined;
const articleNavTabListeners = new Set<() => void>();

export function useArticleNavTab(defaultTab: SidebarTab = "toc") {
  const tab = useSyncExternalStore(
    subscribeArticleNavTab,
    getArticleNavTabSnapshot,
    getServerArticleNavTabSnapshot,
  );

  const setTab = useCallback((next: SidebarTab) => {
    rememberedArticleNavTab = next;
    for (const listener of articleNavTabListeners) listener();
  }, []);

  return [tab ?? defaultTab, setTab] as const;
}

function subscribeArticleNavTab(listener: () => void) {
  articleNavTabListeners.add(listener);
  return () => {
    articleNavTabListeners.delete(listener);
  };
}

function getArticleNavTabSnapshot() {
  return rememberedArticleNavTab;
}

function getServerArticleNavTabSnapshot() {
  return undefined;
}

export function useTabTransition(active: SidebarTab) {
  const previousRef = useRef(active);
  const initialRef = useRef(true);
  const animate = !initialRef.current && active !== previousRef.current;
  const direction: TabDirection =
    active === "articles" && previousRef.current === "toc" ? "forward" : "backward";

  useEffect(() => {
    initialRef.current = false;
  }, []);

  useEffect(() => {
    previousRef.current = active;
  }, [active]);

  return { animate, direction };
}

interface BlogArticlePaneProps {
  locale: string;
  posts: BlogNavPost[];
  related: BlogNavPost[];
  currentUrl: string;
  onNavigate?: () => void;
  visible?: boolean;
}

interface BlogSidebarProps {
  locale: string;
  posts: BlogNavPost[];
  related: BlogNavPost[];
  currentUrl: string;
  defaultTab?: SidebarTab;
  mode?: "tab" | "articles";
  reserveToc?: boolean;
  className?: string;
}

interface BlogSidebarTabsProps {
  active: SidebarTab;
  hasToc: boolean;
  locale: string;
  onChange: (tab: SidebarTab) => void;
  panelId: string;
  className?: string;
}

function isAbortError(error: unknown) {
  return (
    typeof error === "object" && error !== null && "name" in error && error.name === "AbortError"
  );
}

function useSharePost(locale: string) {
  const [shared, setShared] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    };
  }, []);

  const onShare = useCallback(() => {
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    setShared(false);

    const share = async () => {
      if (navigator.share) {
        await navigator.share({ title: document.title, url: location.href });
      } else {
        await navigator.clipboard.writeText(location.href);
      }

      setShared(true);
      timeoutRef.current = window.setTimeout(() => {
        setShared(false);
        timeoutRef.current = null;
      }, 1500);
    };

    void share().catch((error: unknown) => {
      if (isAbortError(error)) return;
      console.error("Failed to share post", error);
    });
  }, []);

  return {
    shared,
    onShare,
    labels: locale === "zh" ? { idle: "分享", done: "已复制" } : { idle: "Share", done: "Copied" },
  };
}

export function BlogShareButton({
  locale,
  className,
  ...props
}: Omit<ComponentProps<"button">, "children"> & { locale: string }) {
  const { shared, onShare, labels } = useSharePost(locale);

  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex items-center gap-1.5 border-t px-1 pt-2 text-xs text-fd-muted-foreground transition-colors hover:text-fd-primary",
        className,
      )}
      onClick={onShare}
    >
      <ShareIcon className="size-3.5 shrink-0" />
      {shared ? labels.done : labels.idle}
    </button>
  );
}

export function BlogSidebarTabs({
  active,
  hasToc,
  locale,
  onChange,
  panelId,
  className,
}: BlogSidebarTabsProps) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabs: Array<{ value: SidebarTab; label: string; icon: typeof ListTree }> = [];

  if (hasToc) {
    tabs.push({
      value: "toc",
      label: locale === "zh" ? "目录" : "Contents",
      icon: TextAlignStart,
    });
  }

  tabs.push({
    value: "articles",
    label: locale === "zh" ? "文章" : "Posts",
    icon: ListTree,
  });

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();

    const direction = event.key === "ArrowRight" ? 1 : -1;
    const next = tabs[(index + direction + tabs.length) % tabs.length];
    if (!next) return;
    onChange(next.value);
    buttonRefs.current[tabs.indexOf(next)]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={locale === "zh" ? "文章导航" : "Post navigation"}
      className={cn(
        "relative grid gap-1 rounded-xl bg-fd-muted/70 p-1 text-sm",
        hasToc ? "grid-cols-2" : "grid-cols-1",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-y-1 rounded-lg bg-fd-card shadow-sm transition-[left,width] duration-300 ease-out motion-reduce:transition-none",
          hasToc
            ? active === "toc"
              ? "left-1 w-[calc(50%-6px)]"
              : "left-[calc(50%+2px)] w-[calc(50%-6px)]"
            : "left-1 right-1",
        )}
      />
      {tabs.map(({ value, label, icon: Icon }, index) => {
        const selected = active === value;

        return (
          <button
            key={value}
            ref={(node) => {
              buttonRefs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`${panelId}-${value}-tab`}
            aria-controls={panelId}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className={cn(
              "relative z-10 inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 font-medium transition-colors duration-200",
              selected ? "text-fd-foreground" : "text-fd-muted-foreground hover:text-fd-foreground",
            )}
            onClick={() => onChange(value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <Icon className="size-3.5 shrink-0" />
            {label}
          </button>
        );
      })}
    </div>
  );
}

function ArticlePanelHeading({ locale }: { locale: string }) {
  return (
    <div className="flex h-8 items-center gap-1.5 px-1 text-sm text-fd-muted-foreground">
      <ListTree className="size-4 shrink-0" />
      {locale === "zh" ? "文章" : "Posts"}
    </div>
  );
}

export function BlogTocPane({
  onSelect,
  className,
}: {
  onSelect?: () => void;
  className?: string;
}) {
  const items = useTOCItems();

  return (
    <TOCScrollArea className={cn("min-h-0 flex-auto", className)}>
      <TOCItems>
        {items.map((item) => (
          <TOCItem key={item.url} item={item} onClick={onSelect} />
        ))}
      </TOCItems>
    </TOCScrollArea>
  );
}

export function BlogTOCPlaceholder({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex flex-col gap-2.5", className)}>
      {[88, 68, 78, 58, 84, 64, 74, 52].map((width, index) => (
        <div
          key={width}
          className={cn(
            "h-3 rounded-sm bg-fd-muted/55",
            index === 1 || index === 3 || index === 5 || index === 7 ? "ms-3" : undefined,
          )}
          style={{ width: `${width}%` }}
        />
      ))}
    </div>
  );
}

export function BlogArticlePane({
  locale,
  posts,
  related,
  currentUrl,
  onNavigate,
  visible = true,
}: BlogArticlePaneProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => groupPostsByYear(posts), [posts]);
  const [relatedPosts, setRelatedPosts] = useState(related);
  const [relatedIncoming, setRelatedIncoming] = useState<BlogNavPost[] | null>(null);
  const relatedTimerRef = useRef<number | null>(null);
  const relatedGroupsRef = useRef<BlogNavPost[][]>([]);
  const relatedGroupIndexRef = useRef(0);
  const canCycle = useMemo(
    () => countRelatedCandidates(posts, currentUrl) > related.length,
    [currentUrl, posts, related.length],
  );

  useEffect(() => {
    if (relatedTimerRef.current !== null) {
      window.clearTimeout(relatedTimerRef.current);
      relatedTimerRef.current = null;
    }
    const groups = groupRandomRelatedPosts(posts, currentUrl, related.length, related);
    relatedGroupsRef.current = groups;
    relatedGroupIndexRef.current = 0;
    setRelatedPosts(related);
    setRelatedIncoming(null);
  }, [currentUrl, posts, related]);

  useEffect(() => {
    return () => {
      if (relatedTimerRef.current !== null) window.clearTimeout(relatedTimerRef.current);
    };
  }, []);

  const refreshRelated = useCallback(() => {
    if (relatedIncoming || !canCycle) return;

    const groups = relatedGroupsRef.current;
    if (groups.length === 0) return;

    const nextIndex = (relatedGroupIndexRef.current + 1) % groups.length;
    const next = groups[nextIndex] ?? related;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      relatedGroupIndexRef.current = nextIndex;
      setRelatedPosts(next);
      return;
    }

    setRelatedIncoming(next);
    relatedTimerRef.current = window.setTimeout(() => {
      relatedGroupIndexRef.current = nextIndex;
      setRelatedPosts(next);
      setRelatedIncoming(null);
      relatedTimerRef.current = null;
    }, 170);
  }, [canCycle, related, relatedIncoming]);

  useEffect(() => {
    if (!visible) return;

    const content = contentRef.current;
    const item = Array.from(content?.querySelectorAll<HTMLElement>("[data-post-url]") ?? []).find(
      (element) => element.dataset.postUrl === currentUrl,
    );
    if (!content || !item) return;

    const contentRect = content.getBoundingClientRect();
    const itemRect = item.getBoundingClientRect();
    if (itemRect.top >= contentRect.top && itemRect.bottom <= contentRect.bottom) return;

    content.scrollTop += itemRect.top - contentRect.top - 24;
  }, [currentUrl, visible]);

  return (
    <div ref={contentRef} className="blog-sidebar-scroll min-h-0 flex-auto overflow-y-auto px-1">
      {relatedPosts.length > 0 && (
        <BlogRelatedPosts
          locale={locale}
          posts={relatedPosts}
          currentUrl={currentUrl}
          onNavigate={onNavigate}
          onRefresh={refreshRelated}
          incoming={relatedIncoming}
          canCycle={canCycle}
        />
      )}

      <section aria-label={locale === "zh" ? "文章时间轴" : "Post timeline"} className="pb-4">
        <div className="mb-1.5 flex h-6 items-center px-0.5 text-[11px] text-fd-muted-foreground">
          <span className="font-medium uppercase tracking-wide">
            {locale === "zh" ? "时间轴" : "Timeline"}
          </span>
        </div>
        <div className="pr-1">
          <div className="relative flex flex-col gap-2">
            {groups.map((group) => (
              <TimelineYear
                key={group.key}
                group={group}
                currentUrl={currentUrl}
                locale={locale}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function TimelineYear({
  group,
  currentUrl,
  locale,
  onNavigate,
}: {
  group: BlogYearGroup;
  currentUrl: string;
  locale: string;
  onNavigate?: () => void;
}) {
  return (
    <section>
      <div className="mb-1 flex items-center gap-2 text-[10px] leading-none text-fd-muted-foreground/50 tabular-nums">
        <span>
          {group.key === "undated" ? (locale === "zh" ? "未标注" : "Undated") : group.label}
        </span>
        <span aria-hidden className="h-px flex-1 bg-fd-border/30" />
      </div>
      <div className="flex flex-col gap-0.5">
        {group.posts.map((post) => (
          <TimelinePostRow
            key={post.url}
            post={post}
            current={post.url === currentUrl}
            locale={locale}
            onClick={onNavigate}
          />
        ))}
      </div>
    </section>
  );
}

function TimelinePostRow({
  post,
  current,
  locale,
  onClick,
}: {
  post: BlogNavPost;
  current: boolean;
  locale: string;
  onClick?: () => void;
}) {
  return (
    <Link
      href={post.url}
      aria-label={postTooltip(post, locale)}
      title={postTooltip(post, locale)}
      aria-current={current ? "page" : undefined}
      data-current={current ? "true" : undefined}
      data-post-url={post.url}
      className={cn(
        "block rounded-lg px-1.5 py-1.5 text-[12px] leading-snug transition-colors outline-none focus-visible:ring-1 focus-visible:ring-fd-ring focus-visible:ring-offset-1 focus-visible:ring-offset-fd-card",
        current
          ? "bg-fd-primary/10 text-fd-primary"
          : "text-fd-muted-foreground hover:bg-fd-accent/60 hover:text-fd-accent-foreground",
      )}
      onClick={onClick}
    >
      <span className="flex min-w-0 items-baseline gap-1.5">
        <span className="shrink-0 tabular-nums text-[10px] opacity-80">
          {formatMonthDay(post.date)}
        </span>
        <span aria-hidden className="opacity-45">
          ·
        </span>
        <span className="min-w-0 flex-1 truncate">{post.title}</span>
      </span>
    </Link>
  );
}

function BlogRelatedPosts({
  locale,
  posts,
  currentUrl,
  onNavigate,
  onRefresh,
  incoming,
  canCycle,
}: {
  locale: string;
  posts: BlogNavPost[];
  currentUrl: string;
  onNavigate?: () => void;
  onRefresh: () => void;
  incoming: BlogNavPost[] | null;
  canCycle: boolean;
}) {
  return (
    <section className="border-b border-fd-border/60 pb-3">
      <div className="mb-1.5 flex h-6 items-center gap-1.5 px-0.5 text-[11px] font-medium uppercase tracking-wide text-fd-muted-foreground">
        <h3 className="flex items-center gap-1.5">
          <SparklesIcon className="size-3.5 shrink-0" />
          {locale === "zh" ? "相关阅读" : "Related"}
        </h3>
        {canCycle && (
          <button
            type="button"
            aria-label={locale === "zh" ? "换一批相关阅读" : "Shuffle related posts"}
            title={locale === "zh" ? "换一批相关阅读" : "Shuffle related posts"}
            disabled={incoming !== null}
            className="ms-auto inline-flex size-6 shrink-0 items-center justify-center rounded-md text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-fd-ring disabled:pointer-events-none"
            onClick={onRefresh}
          >
            <RandomIcon className="size-3.5" />
          </button>
        )}
      </div>
      <div className={cn(incoming && "overflow-hidden")}>
        <div
          className={cn(
            "relative",
            incoming && "transition-transform duration-150 ease-out motion-reduce:transition-none",
            incoming ? "-translate-y-full" : "translate-y-0",
          )}
        >
          <div className="flex flex-col gap-0.5">
            {posts.map((post) => (
              <PostRow
                key={post.url}
                post={post}
                locale={locale}
                current={post.url === currentUrl}
                onNavigate={onNavigate}
              />
            ))}
          </div>
          {incoming && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-full flex flex-col gap-0.5"
            >
              {incoming.map((post) => (
                <PostRow
                  key={post.url}
                  post={post}
                  locale={locale}
                  current={post.url === currentUrl}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function RandomIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      className={className}
      fill="currentColor"
      viewBox="0 0 640 640"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M467.8 98.4c12-5 25.7-2.2 34.9 6.9l64 64c6 6 9.4 14.1 9.4 22.6s-3.4 16.6-9.4 22.6l-64 64c-9.2 9.2-22.9 11.9-34.9 6.9S448 268.9 448 256v-32h-32c-10.1 0-19.6 4.7-25.6 12.8L358 280l-40-53.3l21.2-28.3c18.1-24.2 46.6-38.4 76.8-38.4h32v-32c0-12.9 7.8-24.6 19.8-29.6M218 360l40 53.3l-21.2 28.3C218.7 465.8 190.2 480 160 480H96c-17.7 0-32-14.3-32-32s14.3-32 32-32h64c10.1 0 19.6-4.7 25.6-12.8zm284.6 174.6c-9.2 9.2-22.9 11.9-34.9 6.9S448 524.9 448 512v-32h-32c-30.2 0-58.7-14.2-76.8-38.4L185.6 236.8c-6-8.1-15.5-12.8-25.6-12.8H96c-17.7 0-32-14.3-32-32s14.3-32 32-32h64c30.2 0 58.7 14.2 76.8 38.4l153.6 204.8c6 8.1 15.5 12.8 25.6 12.8h32v-32c0-12.9 7.8-24.6 19.8-29.6s25.7-2.2 34.9 6.9l64 64c6 6 9.4 14.1 9.4 22.6s-3.4 16.6-9.4 22.6l-64 64z" />
    </svg>
  );
}

function PostRow({
  post,
  locale,
  current,
  onNavigate,
}: {
  post: BlogNavPost;
  locale: string;
  current: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={post.url}
      aria-label={postTooltip(post, locale)}
      title={postTooltip(post, locale)}
      aria-current={current ? "page" : undefined}
      data-current={current ? "true" : undefined}
      data-post-url={post.url}
      className={cn(
        "group flex items-baseline gap-2 rounded-lg px-1.5 py-1.5 text-[12px] leading-snug transition-colors",
        current
          ? "bg-fd-primary/10 text-fd-primary"
          : "text-fd-muted-foreground hover:bg-fd-accent/60 hover:text-fd-accent-foreground",
      )}
      onClick={onNavigate}
    >
      <span className="w-8 shrink-0 tabular-nums opacity-80">{formatMonthDay(post.date)}</span>
      <span className="block min-w-0 flex-1 truncate">{post.title}</span>
    </Link>
  );
}

export function BlogSidebar({
  locale,
  posts,
  related,
  currentUrl,
  defaultTab,
  mode = "tab",
  reserveToc = false,
  className,
}: BlogSidebarProps) {
  const tocItems = useTOCItems();
  const hasToc = tocItems.length > 0 || reserveToc;
  const [tab, setTab] = useArticleNavTab(defaultTab);
  const panelId = useId();
  const activeTab = mode === "articles" ? "articles" : tab === "toc" && hasToc ? "toc" : "articles";
  const t = useTranslations({ note: "table of contents" });
  const { animate, direction } = useTabTransition(activeTab);

  return (
    <aside className={cn("w-72 shrink-0", className)}>
      <div className="flex max-h-[calc(100dvh-10rem)] flex-col rounded-2xl border bg-fd-card/70 p-3 text-sm shadow-sm backdrop-blur-sm">
        {mode === "tab" ? (
          <BlogSidebarTabs
            active={activeTab}
            hasToc={hasToc}
            locale={locale}
            onChange={setTab}
            panelId={panelId}
          />
        ) : (
          <ArticlePanelHeading locale={locale} />
        )}

        <div
          key={activeTab}
          id={panelId}
          role="tabpanel"
          aria-labelledby={`${panelId}-${activeTab}-tab`}
          data-direction={direction}
          className={cn("mt-2 flex min-h-0 flex-auto flex-col", animate && "blog-tab-panel")}
        >
          {activeTab === "articles" ? (
            <BlogArticlePane
              locale={locale}
              posts={posts}
              related={related}
              currentUrl={currentUrl}
            />
          ) : (
            <div className="min-h-0 flex-auto overflow-hidden">
              <h2 className="flex items-center gap-1.5 px-1 pb-1 text-sm text-fd-muted-foreground">
                <TextAlignStart className="size-4 shrink-0" />
                {t("On this page")}
              </h2>
              {tocItems.length > 0 ? <BlogTocPane /> : <BlogTOCPlaceholder className="px-1 py-3" />}
            </div>
          )}
        </div>

        <BlogShareButton locale={locale} className="mt-1" />
      </div>
    </aside>
  );
}

function formatMonthDay(date: Date | undefined): string {
  if (!date) return "—";
  const parts = new Intl.DateTimeFormat("en-US", {
    month: "2-digit",
    day: "2-digit",
    timeZone: "UTC",
  }).formatToParts(date);
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${month}.${day}`;
}

function postTooltip(post: BlogNavPost, locale: string): string {
  const date =
    post.date?.toISOString().slice(0, 10) ?? (locale === "zh" ? "未标注日期" : "Undated");
  const minutes = new Intl.NumberFormat(locale === "zh" ? "zh-CN" : "en-US").format(post.minutes);
  return `${date} · ${post.title} · ${formatReadingWordCount(post.words, locale)} · ${minutes} ${locale === "zh" ? "分钟" : "min"}`;
}

export type { SidebarTab };
