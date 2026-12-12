import type { ReactNode } from "react";

export function MobileDocsPanelFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-[calc(var(--fd-banner-height,0px)+var(--fd-header-height))] z-20 h-(--site-panel-enter-offset) bg-fd-card md:hidden"
      />
      <div
        data-site-mobile-panel=""
        className="sticky top-[calc(var(--fd-banner-height,0px)+var(--fd-header-height))] z-30 [grid-area:toc-popover] self-start md:hidden"
      >
        {children}
        <div className="pointer-events-none absolute inset-x-2 top-full h-[calc(var(--fd-layout-height)-var(--fd-header-height)-100%)] rounded-t-2xl border-x border-t outline-8 outline-fd-card [clip-path:inset(0_-8px_-8px)] bg-origin-border bg-linear-to-b from-fd-background to-transparent to-[16px]" />
      </div>
    </>
  );
}
