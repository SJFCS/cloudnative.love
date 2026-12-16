"use client";

import { LayoutGridIcon, Rows3Icon } from "lucide-react";
import { type KeyboardEvent, useRef } from "react";
import { useSiteConfig } from "@/components/site-config-provider";
import type { BlogLayout } from "@/lib/blog-layout";
import { cn } from "@/lib/cn";
import { setBlogLayout, useBlogLayout } from "./layout-state";

const options = [
  { value: "flat", icon: Rows3Icon, labels: { zh: "平铺", en: "Flat" } },
  { value: "cards", icon: LayoutGridIcon, labels: { zh: "卡片", en: "Cards" } },
] as const satisfies ReadonlyArray<{
  value: BlogLayout;
  icon: typeof Rows3Icon;
  labels: { zh: string; en: string };
}>;

export function BlogLayoutSwitch({ locale, className }: { locale: string; className?: string }) {
  const { blogLayout: defaultLayout } = useSiteConfig();
  const layout = useBlogLayout(defaultLayout);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "ArrowUp" &&
      event.key !== "ArrowDown"
    ) {
      return;
    }

    event.preventDefault();
    const direction = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
    const next = options[(index + direction + options.length) % options.length];
    if (!next) return;
    setBlogLayout(next.value);
    buttonRefs.current[(index + direction + options.length) % options.length]?.focus();
  }

  return (
    <fieldset
      data-blog-layout-controls=""
      className={cn(
        "m-0 inline-flex min-w-0 shrink-0 items-center gap-0.5 rounded-xl border bg-fd-card/85 p-0.5 text-xs shadow-sm backdrop-blur-sm",
        className,
      )}
    >
      <legend className="sr-only">{locale === "zh" ? "博客布局" : "Blog layout"}</legend>
      {options.map(({ value, icon: Icon, labels }, index) => {
        const selected = layout === value;
        const label = locale === "zh" ? labels.zh : labels.en;

        return (
          <button
            key={value}
            ref={(node) => {
              buttonRefs.current[index] = node;
            }}
            type="button"
            aria-pressed={selected}
            aria-label={label}
            tabIndex={selected ? 0 : -1}
            data-blog-layout-option={value}
            className="blog-layout-option inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 font-medium outline-none focus-visible:ring-2 focus-visible:ring-fd-ring"
            onClick={() => setBlogLayout(value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
