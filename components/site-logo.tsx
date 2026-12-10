"use client";

import { createContext, type ReactNode, use, useSyncExternalStore, ViewTransition } from "react";
import { BrandMark } from "./brand-mark";
import { useSiteConfig } from "./site-config-provider";

type SiteLogoPlacement = "default" | "sidebar" | "mobile-header";

const SiteLogoPlacementContext = createContext<SiteLogoPlacement>("default");
const desktopQuery = "(min-width: 768px)";

function subscribeToDesktop(callback: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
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
  const desktop = useSyncExternalStore(
    subscribeToDesktop,
    () => window.matchMedia(desktopQuery).matches,
    () => true,
  );
  const participates = placement === "default" || (placement === "sidebar" ? desktop : !desktop);
  const logo = (
    <span className="site-logo inline-flex items-center gap-2.5 whitespace-nowrap text-fd-foreground">
      <BrandMark className="size-8 shrink-0" />
      <span className="brand-wordmark">{name}</span>
    </span>
  );

  if (!participates) return logo;

  return (
    <ViewTransition name="site-logo" share="morph" default="none">
      {logo}
    </ViewTransition>
  );
}
