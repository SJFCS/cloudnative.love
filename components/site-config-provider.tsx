"use client";

import { createContext, type ReactNode, use } from "react";
import type { ContentConfig } from "@/lib/content-config-schema";

export interface SiteMenuIcon {
  body: string;
  prefix: string;
  viewBox: string;
}

export interface SiteMenuLink {
  label: string | { zh: string; en: string };
  href: string;
  external?: boolean;
  icon?: SiteMenuIcon | null;
}

export interface SiteConfigValue {
  title: string;
  githubUrl: string;
  moreMenuLinks: SiteMenuLink[];
  terminal: ContentConfig["components"]["terminal"];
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
