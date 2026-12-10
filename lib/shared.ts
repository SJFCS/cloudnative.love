import { createGetUrl } from "fumadocs-core/source";
import { i18n } from "./i18n";

export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://cloudnative.love";
export const docsRoute = "/docs";
export const docsImageRoute = "/og/docs";

const getImageUrl = createGetUrl(docsImageRoute, i18n);

export function getPageImageUrl(page: { slugs: string[]; locale?: string }) {
  const segments = [...page.slugs, "image.png"];

  return { segments, url: getImageUrl(segments, page.locale) };
}
