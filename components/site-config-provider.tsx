"use client";

import { createContext, type ReactNode, use } from "react";
import type { ContentConfig } from "@/lib/content-config-schema";
import type { SiteMenuLink } from "@/lib/site-menu";

export interface SiteConfigValue {
  title: string;
  githubUrl: string;
  moreMenuLinks: SiteMenuLink[];
  terminal: ContentConfig["components"]["terminal"];
  blogLayout: ContentConfig["blog"]["defaultLayout"];
}

const SiteConfigContext = createContext<SiteConfigValue | null>(null);

export function SiteConfigProvider({
  value,
  children,
}: {
  value: SiteConfigValue;
  children: ReactNode;
}) {
  return <SiteConfigContext value={value}>{children}</SiteConfigContext>;
}

export function useSiteConfig() {
  const value = use(SiteConfigContext);
  if (!value) throw new Error("Missing `<SiteConfigProvider />`");

  return value;
}
