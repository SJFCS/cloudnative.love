import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { sitePanelClassName } from "@/lib/site-styles";

export function SitePage({
  className,
  panel = "page",
  contentWidth = "content",
  children,
  ...props
}: ComponentProps<"div"> & {
  panel?: "page" | "blog";
  /** `full` opts out of `--site-content-width` for full-bleed homepage sections. */
  contentWidth?: "content" | "full";
}) {
  return (
    <div
      {...props}
      data-site-panel={panel}
      className={cn("relative flex min-h-0 flex-1 flex-col", sitePanelClassName, "shadow-sm")}
    >
      <div data-site-page={contentWidth} className={cn("flex w-full flex-1 flex-col", className)}>
        {children}
      </div>
    </div>
  );
}
