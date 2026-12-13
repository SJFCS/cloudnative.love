import { notFound } from "next/navigation";
import { getContentConfig } from "@/lib/content-config";
import { generateOgImage } from "@/lib/og/render";
import { blogSource } from "@/lib/source";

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
