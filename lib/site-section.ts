import { i18n } from "@/lib/i18n";

export type SiteSection = "home" | "docs" | "blog";
export type SiteSectionTransition = "to-home" | "to-docs" | "to-blog";

const locales = new Set<string>(i18n.languages);

export function getSiteSection(pathname: string): SiteSection {
  const segments = pathname.split("/").filter(Boolean);
  const root = locales.has(segments[0] ?? "") ? segments[1] : segments[0];
  return root === "docs" || root === "blog" ? root : "home";
}

export function getSiteLocale(pathname: string) {
  const segments = pathname.split("/").filter(Boolean);
  return segments[0] && locales.has(segments[0]) ? segments[0] : i18n.defaultLanguage;
}

export function normalizeSitePathname(pathname: string) {
  const normalized = pathname.replace(/\/+$/, "");
  return normalized || "/";
}

export function getSiteSectionTransition(section: SiteSection): SiteSectionTransition {
  return section === "docs" ? "to-docs" : section === "blog" ? "to-blog" : "to-home";
}
