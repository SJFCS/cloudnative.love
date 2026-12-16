import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function MobileTocFrame({
  children,
  className,
  topClassName = "top-[calc(var(--fd-banner-height,0px)+var(--fd-header-height))]",
}: {
  children: ReactNode;
  className?: string;
  topClassName?: string;
}) {
  return (
    <>
      <div
        aria-hidden
        data-mobile-toc-spacer=""
        className="pointer-events-none fixed inset-x-0 top-[calc(var(--fd-banner-height,0px)+var(--fd-header-height))] z-20 h-(--site-panel-enter-offset) bg-fd-card md:hidden"
      />
      <div data-site-mobile-panel="" className={cn("sticky z-30", topClassName, className)}>
        <div data-mobile-toc-bar="" className="relative">
          {children}
          <div
            aria-hidden
            data-mobile-toc-card-edge=""
            className="pointer-events-none absolute inset-x-2 top-full h-[calc(var(--fd-layout-height)-var(--fd-header-height)-100%)] rounded-t-2xl border-x border-t outline-8 outline-fd-card [clip-path:inset(0_-8px_-8px)] bg-origin-border bg-linear-to-b from-fd-background to-transparent to-[16px]"
          />
        </div>
      </div>
    </>
  );
}
