"use client";

import { TextAlignStart } from "lucide-react";
import { useId, useState } from "react";
import type { BlogNavPost } from "../../lib/blog-navigation";
import { cn } from "../../lib/cn";
import { useTOCItems } from "../toc";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible";
import {
  BlogArticlePane,
  BlogShareButton,
  BlogSidebarTabs,
  BlogTocPane,
  type SidebarTab,
  useArticleNavTab,
  useTabTransition,
} from "./sidebar";

interface BlogPanelProps {
  locale: string;
  posts: BlogNavPost[];
  related: BlogNavPost[];
  currentUrl: string;
  articleNavEnabled: boolean;
  defaultTab?: SidebarTab;
}

/** the article navigation and TOC panel, floating at the bottom on narrow screens */
export function BlogPanel({
  locale,
  posts,
  related,
  currentUrl,
  articleNavEnabled,
  defaultTab,
}: BlogPanelProps) {
  const items = useTOCItems();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const hasToc = items.length > 0;
  const hasArticles = articleNavEnabled && posts.length > 0;
  const [tab, setTab] = useArticleNavTab(defaultTab);
  const activeTab: SidebarTab = !hasArticles ? "toc" : tab === "toc" && hasToc ? "toc" : "articles";
  const { animate, direction } = useTabTransition(activeTab);

  if (!hasToc && !hasArticles) return null;

  const onChange = (next: SidebarTab) => {
    if (open && activeTab === next) {
      setOpen(false);
      return;
    }

    setTab(next);
    setOpen(true);
  };

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="fixed bottom-[max(2rem,env(safe-area-inset-bottom,0px))] left-1/2 z-20 w-full max-w-[calc(100%-1rem)] -translate-x-1/2 rounded-xl border bg-fd-secondary/90 p-1 text-sm shadow-md backdrop-blur-sm sm:max-w-[420px] xl:hidden"
    >
      <CollapsibleContent>
        <div
          key={activeTab}
          id={panelId}
          role="tabpanel"
          aria-labelledby={`${panelId}-${activeTab}-tab`}
          data-direction={direction}
          className={cn(
            "flex max-h-[calc(50dvh-2.5rem)] min-h-0 flex-col px-1 pt-1",
            animate && "blog-tab-panel",
          )}
        >
          {activeTab === "articles" ? (
            <BlogArticlePane
              locale={locale}
              posts={posts}
              related={related}
              currentUrl={currentUrl}
              onNavigate={() => setOpen(false)}
              visible={open}
            />
          ) : (
            <div className="flex min-h-0 flex-auto flex-col">
              <h2 className="flex items-center gap-1.5 px-1 pb-1 text-sm text-fd-muted-foreground">
                <TextAlignStart className="size-4 shrink-0" />
                {locale === "zh" ? "目录" : "Contents"}
              </h2>
              <BlogTocPane onSelect={() => setOpen(false)} />
            </div>
          )}
        </div>
      </CollapsibleContent>

      <div className="flex items-center gap-1">
        {hasToc && hasArticles ? (
          <BlogSidebarTabs
            active={activeTab}
            hasToc
            locale={locale}
            onChange={onChange}
            panelId={panelId}
            className="min-w-0 flex-1"
          />
        ) : (
          <CollapsibleTrigger
            type="button"
            className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-2 font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
          >
            <TextAlignStart className="size-3.5 shrink-0" />
            {hasArticles
              ? locale === "zh"
                ? "文章"
                : "Posts"
              : locale === "zh"
                ? "目录"
                : "Contents"}
          </CollapsibleTrigger>
        )}

        <BlogShareButton locale={locale} className="shrink-0 border-t-0 px-2 pt-0 text-xs" />
      </div>
    </Collapsible>
  );
}

interface BlogTOCSidebarProps {
  locale: string;
  className?: string;
}

/** the table of contents of a post, sticky at the top right of wide screens */
export function BlogTOCSidebar({ locale, className }: BlogTOCSidebarProps) {
  const items = useTOCItems();

  if (items.length === 0) return null;

  return (
    <aside aria-label="Table of contents" className={cn("w-52 shrink-0 self-start", className)}>
      <div className="flex max-h-[calc(100dvh-10rem)] flex-col rounded-2xl border bg-fd-card/70 p-3 text-sm shadow-sm backdrop-blur-sm">
        <h2 className="flex items-center gap-1.5 px-1 pb-1 text-sm text-fd-muted-foreground">
          <TextAlignStart className="size-4 shrink-0" />
          {locale === "zh" ? "目录" : "Contents"}
        </h2>
        <BlogTocPane />
        <BlogShareButton locale={locale} className="mt-1" />
      </div>
    </aside>
  );
}
