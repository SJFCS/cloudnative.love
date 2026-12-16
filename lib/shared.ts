import { createGetUrl } from "fumadocs-core/source";
import { i18n } from "./i18n";

export const docsRoute = "/docs";
export const docsImageRoute = "/og/docs";
export const blogImageRoute = "/og/blog";
export const homeImageRoute = "/og/home";

const getImageUrl = createGetUrl(docsImageRoute, i18n);
const getBlogImageUrl = createGetUrl(blogImageRoute, i18n);
const getHomeImageUrlBase = createGetUrl(homeImageRoute, i18n);

export function getHomeImageUrl(locale?: string) {
  const segments = ["image.png"];

  return { segments, url: getHomeImageUrlBase(segments, locale) };
}

export function getPageImageUrl(page: { slugs: string[]; locale?: string }) {
  const segments = [...page.slugs, "image.png"];

  return { segments, url: getImageUrl(segments, page.locale) };
}

export function getBlogPostImageUrl(page: { slugs: string[]; locale?: string }) {
  const segments = [...page.slugs, "image.png"];

  return { segments, url: getBlogImageUrl(segments, page.locale) };
}

export function getBlogRootImageUrl(locale?: string) {
  const segments = ["image.png"];

  return { segments, url: getBlogImageUrl(segments, locale) };
}
