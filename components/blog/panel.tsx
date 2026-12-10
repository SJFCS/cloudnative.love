"use client";
import { useTranslations } from "@fuma-translate/react";
import { ChevronDown, ShareIcon, TextAlignStart } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { TOCScrollArea, useTOCItems } from "../toc";
import { TOCItem, TOCItems } from "../toc/default";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible";

const buttonClass =
  "inline-flex items-center gap-2 rounded-lg px-3 py-2 font-medium transition-all duration-150 hover:bg-fd-accent hover:text-fd-accent-foreground active:scale-95";

function isAbortError(error: unknown) {
  return (
    typeof error === "object" && error !== null && "name" in error && error.name === "AbortError"
  );
}

function useSharePost() {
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

  return { shared, onShare };
}

/** the table of contents and share button of a post, floating at the bottom on narrow screens */
export function BlogPanel() {
  const items = useTOCItems();
  const [open, setOpen] = useState(false);
  const { shared, onShare } = useSharePost();

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="fixed bottom-2 left-1/2 z-20 w-full max-w-[calc(100%-1rem)] -translate-x-1/2 rounded-xl border bg-fd-secondary/80 p-1 text-sm shadow-md backdrop-blur-sm sm:bottom-4 sm:max-w-[400px] xl:hidden"
    >
      <CollapsibleContent>
        <TOCScrollArea className="max-h-[min(600px,calc(100vh-7.5rem))]">
          <TOCItems>
            {items.map((item) => (
              <TOCItem key={item.url} item={item} onClick={() => setOpen(false)} />
            ))}
          </TOCItems>
        </TOCScrollArea>
      </CollapsibleContent>
      <div className="flex flex-row gap-2">
        {items.length > 0 && (
          <CollapsibleTrigger className={cn(buttonClass, "min-w-0")}>
            <span className="truncate">Table of Contents</span>
            <ChevronDown
              className={cn(
                "size-3.5 shrink-0 text-fd-muted-foreground transition-transform",
                open && "rotate-180",
              )}
            />
          </CollapsibleTrigger>
        )}
        <button
          type="button"
          className={cn(buttonClass, "ms-auto text-fd-muted-foreground")}
          onClick={onShare}
        >
          <ShareIcon className="size-3.5 shrink-0" />
          {shared ? "Copied" : "Share"}
        </button>
      </div>
    </Collapsible>
  );
}

/** the table of contents of a post, sticky at the top right of wide screens */
export function BlogTOCSidebar() {
  const items = useTOCItems();
  const t = useTranslations({ note: "table of contents" });
  const { shared, onShare } = useSharePost();

  if (items.length === 0) return null;

  return (
    <aside
      aria-label="Table of contents"
      className="hidden w-52 shrink-0 self-start xl:sticky xl:top-20 xl:block xl:pt-8"
    >
      <div className="flex max-h-[calc(100dvh-10rem)] flex-col rounded-2xl border bg-fd-card/70 p-3 text-sm shadow-sm backdrop-blur-sm">
        <h2 className="flex items-center gap-1.5 px-1 text-sm text-fd-muted-foreground">
          <TextAlignStart className="size-4 shrink-0" />
          {t("On this page")}
        </h2>
        <TOCScrollArea className="min-h-0 flex-1">
          <TOCItems>
            {items.map((item) => (
              <TOCItem key={item.url} item={item} />
            ))}
          </TOCItems>
        </TOCScrollArea>
        <button
          type="button"
          className="mt-1 inline-flex items-center gap-1.5 border-t px-1 pt-2 text-xs text-fd-muted-foreground transition-colors hover:text-fd-primary"
          onClick={onShare}
        >
          <ShareIcon className="size-3.5 shrink-0" />
          {shared ? "Copied" : "Share"}
        </button>
      </div>
    </aside>
  );
}
