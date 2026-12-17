"use client";

import { type TOCItemInfo, useTOCSelector } from "fumadocs-core/toc";
import { ChevronDownIcon } from "lucide-react";
import { type ComponentProps, type CSSProperties, useEffect, useId, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { MobileTocFrame } from "../mobile-toc-frame";
import { useTOCItems } from "../toc";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible";
import { BlogTocPane } from "./sidebar";

const selectTopmost = (items: TOCItemInfo[]) => items.find((item) => item.active)?.original;
const selectProgress = (items: TOCItemInfo[]) =>
  (items.findLastIndex((item) => item.active) + 1) / Math.max(1, items.length);

export function BlogMobileToc({
  locale,
  title,
  className,
}: {
  locale: string;
  title?: string;
  className?: string;
}) {
  const items = useTOCItems();
  const active = useTOCSelector(selectTopmost);
  const progress = useTOCSelector(selectProgress);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) setOpen(false);
    };

    window.addEventListener("click", onClick);
    return () => window.removeEventListener("click", onClick);
  }, [open]);

  if (items.length === 0) return null;

  return (
    <MobileTocFrame className={cn("h-10 xl:hidden", className)} topClassName="top-0">
      <Collapsible open={open} onOpenChange={setOpen}>
        <div ref={ref} className="bg-fd-card">
          <CollapsibleTrigger className="flex h-10 w-full items-center gap-2.5 px-4 text-start text-sm text-fd-muted-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring">
            <TOCProgress
              value={progress}
              size={18}
              className={cn("shrink-0", open && "text-fd-primary")}
            />
            <ActiveHeading
              items={items}
              active={active}
              fallback={title ?? (locale === "zh" ? "本页目录" : "On this page")}
              className={cn("flex-1 transition-colors", open && "text-fd-foreground")}
            />
            <ChevronDownIcon
              className={cn("mx-0.5 size-4 shrink-0 transition-transform", open && "rotate-180")}
            />
          </CollapsibleTrigger>
          <CollapsibleContent id={panelId}>
            <div className="flex max-h-[calc(33.333dvh-2.5rem)] flex-col px-4">
              <BlogTocPane onSelect={() => setOpen(false)} className="ms-px" />
            </div>
          </CollapsibleContent>
        </div>
      </Collapsible>
    </MobileTocFrame>
  );
}

export function BlogMobileTocPlaceholder({
  title,
  className,
}: {
  title: string;
  className?: string;
}) {
  return (
    <MobileTocFrame className={cn("h-10 xl:hidden", className)} topClassName="top-0">
      <div className="flex h-10 w-full items-center gap-2.5 bg-fd-card px-4 text-start text-sm text-fd-muted-foreground">
        <span
          aria-hidden="true"
          className="size-[18px] shrink-0 rounded-full border-[1.5px] border-current/25"
        />
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <ChevronDownIcon className="mx-0.5 size-4 shrink-0" aria-hidden="true" />
      </div>
    </MobileTocFrame>
  );
}

function ActiveHeading({
  items,
  active,
  fallback,
  className,
}: {
  items: TOCItemInfo["original"][];
  active: TOCItemInfo["original"] | undefined;
  fallback: string;
  className?: string;
}) {
  const [shown, setShown] = useState({ item: active, roll: 1, animate: false });
  if (shown.item !== active) {
    const activeIndex = active ? items.indexOf(active) : -1;
    const shownIndex = shown.item ? items.indexOf(shown.item) : -1;
    setShown({
      item: active,
      roll: activeIndex >= shownIndex ? 1 : -1,
      animate: shown.item !== undefined,
    });
  }

  return (
    <span className={cn("flex min-w-0 overflow-hidden", className)}>
      <span
        key={shown.animate ? (shown.item?.url ?? "fallback") : "initial"}
        className={cn("truncate", shown.animate && "motion-safe:animate-fd-roll-in")}
        style={{ "--fd-roll": shown.roll } as CSSProperties}
      >
        {active?.title ?? fallback}
      </span>
    </span>
  );
}

function TOCProgress({
  size = 16,
  value,
  ...props
}: Omit<ComponentProps<"svg">, "children"> & { size?: number; value: number }) {
  const circle = { cx: size / 2, cy: size / 2, r: size / 2 - 1.5, fill: "none", strokeWidth: 1.5 };
  const circumference = 2 * Math.PI * circle.r;

  return (
    <svg
      role="progressbar"
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={1}
      {...props}
    >
      <circle {...circle} className="stroke-current/25" />
      <circle
        {...circle}
        stroke="currentColor"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - value)}
        transform={`rotate(-90 ${circle.cx} ${circle.cy})`}
        className="transition-[stroke-dashoffset] duration-300"
      />
    </svg>
  );
}
