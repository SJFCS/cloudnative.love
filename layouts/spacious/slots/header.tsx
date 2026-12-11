"use client";
import { SidebarIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { SidebarTrigger } from "../../../components/docs-sidebar/base";
import { SiteLogoProvider } from "../../../components/site-logo";
import { buttonVariants } from "../../../components/ui/button";
import { cn } from "../../../lib/cn";
import { useSpaciousLayout } from "./..";

/** the mobile navbar */
export function Header({ className, ...props }: ComponentProps<"header">) {
  const { slots } = useSpaciousLayout();

  return (
    <header
      id="nd-subnav"
      className={cn(
        "sticky top-(--fd-banner-height,0px) z-30 [grid-area:header] flex items-center h-(--fd-header-height) ps-4 pe-2.5 bg-fd-card md:hidden",
        className,
      )}
      {...props}
    >
      <SiteLogoProvider placement="mobile-header">
        <slots.navTitle className="inline-flex items-center gap-2.5 me-auto font-semibold" />
      </SiteLogoProvider>
      {slots.searchTrigger && <slots.searchTrigger.sm hideIfDisabled className="p-2" />}
      <SidebarTrigger
        data-mobile-menu=""
        className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "p-1.5")}
      >
        <SidebarIcon />
      </SidebarTrigger>
    </header>
  );
}
