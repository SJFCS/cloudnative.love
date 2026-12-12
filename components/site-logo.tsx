"use client";

import { createContext, type ReactNode, use, useSyncExternalStore } from "react";
import { SITE_DESKTOP_MEDIA_QUERY } from "@/lib/site-breakpoints";
import { BrandMark } from "./brand-mark";
import { useSiteConfig } from "./site-config-provider";
import { SiteViewTransition } from "./site-view-transition";

type SiteLogoPlacement = "default" | "sidebar" | "mobile-header";

const SiteLogoPlacementContext = createContext<SiteLogoPlacement>("default");
const SiteLogoDesktopContext = createContext(true);

function subscribeToDesktop(callback: () => void) {
  const media = window.matchMedia(SITE_DESKTOP_MEDIA_QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

export function SiteLogoMediaProvider({ children }: { children: ReactNode }) {
  const desktop = useSyncExternalStore(
    subscribeToDesktop,
    () => window.matchMedia(SITE_DESKTOP_MEDIA_QUERY).matches,
    () => true,
  );

  return <SiteLogoDesktopContext value={desktop}>{children}</SiteLogoDesktopContext>;
}

export function SiteLogoProvider({
  placement,
  children,
}: {
  placement: SiteLogoPlacement;
  children: ReactNode;
}) {
  return <SiteLogoPlacementContext value={placement}>{children}</SiteLogoPlacementContext>;
}

export function SiteLogo() {
  const { name } = useSiteConfig();
  const placement = use(SiteLogoPlacementContext);
  const desktop = use(SiteLogoDesktopContext);
  const participates = placement === "default" || (placement === "sidebar" ? desktop : !desktop);
  const logo = (
    <span className="site-logo inline-flex items-center gap-2.5 whitespace-nowrap text-fd-foreground">
      <BrandMark className="size-8 shrink-0" />
      <span className="brand-wordmark">{name}</span>
    </span>
  );

  if (!participates) return logo;

  return (
    <SiteViewTransition name="site-logo" share="morph" default="none">
      {logo}
    </SiteViewTransition>
  );
}
