"use client";

import { TextAlignStart } from "lucide-react";
import { useId, useState } from "react";
import type { BlogNavPost } from "../../lib/blog-navigation";
import { cn } from "../../lib/cn";
import { useTOCItems } from "../toc";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible";
import { BlogArticlePane, BlogShareButton, BlogTOCPlaceholder, BlogTocPane } from "./sidebar";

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
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const hasArticles = articleNavEnabled && posts.length > 0;

  if (!hasArticles) return null;

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      data-site-blog-panel=""
      className={cn(
        "fixed bottom-[max(2rem,env(safe-area-inset-bottom,0px))] left-1/2 z-20 w-[calc(100%-1rem)] -translate-x-1/2 rounded-xl border bg-fd-secondary/90 p-1 text-sm shadow-md backdrop-blur-sm xl:hidden",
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
