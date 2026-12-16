export const blogLayouts = ["flat", "cards"] as const;

export type BlogLayout = (typeof blogLayouts)[number];

export const defaultBlogLayout: BlogLayout = "flat";

export function createBlogMotionScript() {
  return `try {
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
