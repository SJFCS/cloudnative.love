"use client";
import { Dialog } from "@base-ui/react/dialog";
import { useTranslations } from "@fuma-translate/react";
import { useSearchContext } from "fumadocs-ui/contexts/search";
import { Search } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { SiteSectionSwitch } from "../../../components/site-section-switch";
import { SiteViewTransition } from "../../../components/site-view-transition";
import { type ButtonProps, buttonVariants } from "../../../components/ui/button";
import { cn } from "../../../lib/cn";

function SearchTransition({ name, children }: { name: string; children: ReactNode }) {
  return (
    <SiteViewTransition name={name} share="morph" default="none">
      {children}
    </SiteViewTransition>
  );
}

export interface SearchTriggerProps extends Omit<ComponentProps<"button">, "color">, ButtonProps {
  hideIfDisabled?: boolean;
}

export function MobileSearchTrigger(props: SearchTriggerProps) {
  return (
    <>
      <SiteSectionSwitch className="lg:hidden" />
      <SearchTrigger {...props} />
    </>
  );
}

export function SearchTrigger({
  hideIfDisabled,
  size = "icon-sm",
  color,
  variant = color ?? "ghost",
  ...props
}: SearchTriggerProps) {
  const { enabled, dialogHandle, setOpenSearch } = useSearchContext();
  const t = useTranslations({ note: "search trigger" });
  if (hideIfDisabled && !enabled) return null;

  return (
    <SearchTransition name="site-search-sm">
      <Dialog.Trigger
        handle={dialogHandle}
        type="button"
        className={cn(
          buttonVariants({
            size,
            variant,
          }),
          props.className,
        )}
        data-search=""
        aria-label={t("Open Search", { note: "aria-label" })}
        onClick={() => setOpenSearch(true)}
      >
        <Search />
      </Dialog.Trigger>
    </SearchTransition>
  );
}

export interface FullSearchTriggerProps extends ComponentProps<"button"> {
  hideIfDisabled?: boolean;
}

export function FullSearchTrigger({ hideIfDisabled, ...props }: FullSearchTriggerProps) {
  const { enabled, hotKey, dialogHandle, setOpenSearch } = useSearchContext();
  const t = useTranslations({ note: "search trigger" });
  if (hideIfDisabled && !enabled) return null;

  return (
    <SearchTransition name="site-search-full">
      <Dialog.Trigger
        handle={dialogHandle}
        type="button"
        data-search-full=""
        {...props}
        onClick={(event) => {
          props.onClick?.(event);
          setOpenSearch(true);
        }}
        className={cn(
          "inline-flex items-center gap-2 rounded-lg border bg-fd-secondary/50 p-1.5 ps-2 text-sm text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
          props.className,
        )}
      >
        <Search className="size-4" />
        {t("Search")}
        <div className="ms-auto inline-flex gap-0.5">
          {hotKey.map((k) => (
            <kbd
              key={
                typeof k.display === "string" || typeof k.display === "number"
                  ? k.display
                  : String(k.key)
              }
              className="rounded-md border bg-fd-background px-1.5"
            >
              {k.display}
            </kbd>
          ))}
        </div>
      </Dialog.Trigger>
    </SearchTransition>
  );
}
