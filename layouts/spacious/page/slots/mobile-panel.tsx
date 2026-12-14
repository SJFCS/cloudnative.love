import type { ReactNode } from "react";
import { MobileTocFrame } from "@/components/mobile-toc-frame";

export function MobileDocsPanelFrame({ children }: { children: ReactNode }) {
  return (
    <MobileTocFrame className="[grid-area:toc-popover] self-start md:hidden">
      {children}
    </MobileTocFrame>
  );
}
