import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { sitePanelClassName } from "@/lib/site-styles";

export function SitePage({
  className,
  panel = "page",
  contentWidth = "content",
  tocMask = false,
  children,
  ...props
}: ComponentProps<"div"> & {
  panel?: "page" | "blog";
  /** `full` opts out of `--site-content-width` for full-bleed homepage sections. */
  contentWidth?: "content" | "full";
  /** The mobile TOC mask supplies the panel border below xl. */
  tocMask?: boolean;
}) {
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", panel === "blog" && "bg-fd-card")}>
      <div
        {...props}
        data-site-panel={panel}
        className={cn(
          "relative flex min-h-0 flex-1 flex-col overflow-hidden",
          sitePanelClassName,
          tocMask && "max-xl:border-0",
          "shadow-sm",
        )}
      >
        <div
          data-site-scroll=""
          className="min-h-0 w-full flex-1 overflow-x-clip overflow-y-auto overscroll-contain"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none sticky top-0 z-10 -mb-8 h-8 bg-linear-to-b from-fd-background to-transparent"
          />
          <div
            data-site-scroll-content=""
            data-site-page={contentWidth}
            className={cn("flex min-h-full w-full flex-col", className)}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
