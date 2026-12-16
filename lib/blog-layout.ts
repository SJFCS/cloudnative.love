export const blogLayouts = ["flat", "cards"] as const;

export type BlogLayout = (typeof blogLayouts)[number];

export const defaultBlogLayout: BlogLayout = "flat";
export const BLOG_LAYOUT_STORAGE_KEY = "cloudnative-love:blog-layout:v1";
export const BLOG_LAYOUT_CHANGE_EVENT = "cloudnative-love:blog-layout-change";

export function isBlogLayout(value: unknown): value is BlogLayout {
  return value === "flat" || value === "cards";
}

export function createBlogLayoutScript(defaultLayout: BlogLayout) {
  const storageKey = JSON.stringify(BLOG_LAYOUT_STORAGE_KEY);
  const fallback = JSON.stringify(defaultLayout);

  return `try {
  const stored = window.localStorage.getItem(${storageKey});
  document.documentElement.dataset.blogLayout =
    stored === "flat" || stored === "cards" ? stored : ${fallback};
} catch {
  document.documentElement.dataset.blogLayout = ${fallback};
}
try {
  if (
    "IntersectionObserver" in window &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    document.documentElement.dataset.blogMotion = "on";
  }
} catch {
  delete document.documentElement.dataset.blogMotion;
}`;
}
