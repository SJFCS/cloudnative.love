"use client";

import { createContext, type ReactNode, use } from "react";
import type { ContentConfig } from "@/lib/content-config-schema";

export interface SiteConfigValue {
  name: string;
  githubUrl: string;
  terminal: ContentConfig["terminal"];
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
