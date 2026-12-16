import { notFound } from "next/navigation";
import { getBlogUrl } from "@/lib/blog";
import { getContentConfig } from "@/lib/content-config";
import { resolveLocalizedText } from "@/lib/localized-text";
import { generateOgImage } from "@/lib/og/render";
import { blogSource } from "@/lib/source";

export function generateBlogRootOgImage(lang: string) {
  const { site, blog } = getContentConfig();

  return generateOgImage({
    seed: getBlogUrl([], lang),
    title: resolveLocalizedText(blog.seo.title, lang),
    description: resolveLocalizedText(blog.seo.description, lang),
    site: site.title,
  });
}

export async function generateBlogOgImage(lang: string, slug: string[]) {
  const page = blogSource.getPage(slug.slice(0, -1), lang);
  if (!page) notFound();

  return generateOgImage({
    seed: page.url,
    title: page.data.title,
    description: page.data.description,
    site: getContentConfig().site.title,
  });
}
