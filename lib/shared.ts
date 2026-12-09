import { createGetUrl } from "fumadocs-core/source";
import { i18n } from "./i18n";

export const appName = "My App";
export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://cloudnative.love";
export const docsRoute = "/docs";
export const docsImageRoute = "/og/docs";

// fill this with your actual GitHub info, for example:
export const gitConfig = {
  user: "fuma-nama",
  repo: "fumadocs",
  branch: "main",
};

const getImageUrl = createGetUrl(docsImageRoute, i18n);

export function getPageImageUrl(page: { slugs: string[]; locale?: string }) {
  const segments = [...page.slugs, "image.png"];

  return { segments, url: getImageUrl(segments, page.locale) };
}
