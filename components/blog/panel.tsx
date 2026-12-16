"use client";

import { TextAlignStart } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { BlogNavPost } from "../../lib/blog-navigation";
import { cn } from "../../lib/cn";
import { getSiteScrollContainer } from "../../lib/site-scroll";
import { useTOCItems } from "../toc";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible";
import { BlogArticlePane, BlogShareButton, BlogTOCPlaceholder, BlogTocPane } from "./sidebar";

const panelScrollThreshold = 12;
const panelTopThreshold = 24;

interface BlogPanelProps {
  locale: string;
  posts: BlogNavPost[];
  related: BlogNavPost[];
  currentUrl: string;
  articleNavEnabled: boolean;
}

/** the article navigation panel, floating at the bottom on narrow screens */
export function BlogPanel({
  locale,
  posts,
  related,
  currentUrl,
  articleNavEnabled,
}: BlogPanelProps) {
  const hasArticles = articleNavEnabled && posts.length > 0;
  if (!hasArticles) return null;

  return (
    <BlogPanelContent
      key={currentUrl}
      locale={locale}
      posts={posts}
      related={related}
      currentUrl={currentUrl}
    />
  );
}

function BlogPanelContent({
  locale,
  posts,
  related,
  currentUrl,
}: Omit<BlogPanelProps, "articleNavEnabled">) {
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const anchorTopRef = useRef(0);
  const panelId = useId();
  const shown = visible || open;

  useEffect(() => {
    const container = getSiteScrollContainer();
    const target: HTMLElement | Window = container ?? window;
    const readTop = () => {
      const top = container ? container.scrollTop : window.scrollY;
      return Math.max(0, top);
    };

    anchorTopRef.current = readTop();

    const handleScroll = () => {
      const top = readTop();
      if (top <= panelTopThreshold) {
        anchorTopRef.current = top;
        setVisible(false);
        setOpen(false);
        return;
      }

      const delta = top - anchorTopRef.current;
      if (Math.abs(delta) < panelScrollThreshold) return;

      const nextVisible = delta > 0;
      setVisible(nextVisible);
      if (!nextVisible) setOpen(false);
      anchorTopRef.current = top;
    };

    target.addEventListener("scroll", handleScroll, { passive: true });
    return () => target.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      data-site-blog-panel=""
      data-blog-panel-state={shown ? "visible" : "hidden"}
      aria-hidden={!shown || undefined}
      inert={!shown || undefined}
      className={cn(
        "fixed bottom-[max(2rem,env(safe-area-inset-bottom,0px))] left-1/2 z-20 w-[calc(100%-1rem)] -translate-x-1/2 rounded-xl border bg-fd-secondary/90 p-1 text-sm shadow-md backdrop-blur-sm transition-[translate,opacity] duration-(--site-motion-quick) ease-(--site-motion-ease-out) motion-reduce:transition-none xl:hidden",
        shown
          ? "translate-y-0 opacity-100"
          : "pointer-events-none translate-y-[calc(100%+3rem)] opacity-0",
        open ? "max-w-[26rem]" : "max-w-[11rem]",
      )}
    >
      <CollapsibleContent>
        <div id={panelId} className="flex max-h-[calc(50dvh-2.5rem)] min-h-0 flex-col px-1 pt-1">
          <BlogArticlePane
            locale={locale}
            posts={posts}
            related={related}
            currentUrl={currentUrl}
            onNavigate={() => setOpen(false)}
            visible={open}
          />
        </div>
      </CollapsibleContent>

      <div className="flex items-center gap-1">
        <CollapsibleTrigger
          type="button"
          aria-controls={panelId}
          className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-2 font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
        >
          <TextAlignStart className="size-3.5 shrink-0" />
          {locale === "zh" ? "文章" : "Posts"}
        </CollapsibleTrigger>

        <BlogShareButton locale={locale} className="shrink-0 border-t-0 px-2 pt-0 text-xs" />
      </div>
    </Collapsible>
  );
}

interface BlogTOCSidebarProps {
  locale: string;
  reserve?: boolean;
  className?: string;
}

/** the table of contents of a post, sticky at the top right of wide screens */
export function BlogTOCSidebar({ locale, reserve = false, className }: BlogTOCSidebarProps) {
  const items = useTOCItems();

  if (items.length === 0 && !reserve) return null;

  return (
    <aside aria-label="Table of contents" className={cn("w-52 shrink-0 self-start", className)}>
      <div className="flex max-h-[calc(100dvh-10rem)] flex-col rounded-2xl border bg-fd-card/70 p-3 text-sm shadow-sm backdrop-blur-sm">
        <h2 className="flex items-center gap-1.5 px-1 pb-1 text-sm text-fd-muted-foreground">
          <TextAlignStart className="size-4 shrink-0" />
          {locale === "zh" ? "目录" : "Contents"}
        </h2>
        {items.length > 0 ? <BlogTocPane /> : <BlogTOCPlaceholder className="px-1 py-3" />}
        <BlogShareButton locale={locale} className="mt-1" />
      </div>
    </aside>
  );
}
