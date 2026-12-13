export const siteMenuCollapseValues = ["always", "mobile", "auto"] as const;

export type SiteMenuCollapse = (typeof siteMenuCollapseValues)[number];

export interface SiteMenuIcon {
  body: string;
  prefix: string;
  viewBox: string;
}

export interface SiteMenuLink {
  id: string;
  label: string;
  href?: string;
  external: boolean;
  prefetch: boolean;
  icon: SiteMenuIcon | null;
  children: SiteMenuLink[];
  collapse?: SiteMenuCollapse;
}

export function isExternalHref(href: string) {
  return /^(?:(?:https?|mailto|tel):|\/\/)/i.test(href);
}

const nonHtmlFilePattern =
  /\.(?:xml|json|txt|md|pdf|zip|gz|tar|tgz|png|jpe?g|gif|webp|avif|svg|ico|mp4|webm|mp3|wav|woff2?|ttf|otf)$/i;

export function isPrefetchableHref(href: string) {
  if (isExternalHref(href)) return false;

  const path = href.split(/[?#]/, 1)[0] ?? href;
  return !nonHtmlFilePattern.test(path);
}
