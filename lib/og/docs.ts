import { generateOGImage } from "fumadocs-ui/og";
import { notFound } from "next/navigation";
import { getContentConfig } from "@/lib/content-config";
import { source } from "@/lib/source";

export async function generateDocsOgImage(lang: string, slug: string[]) {
  const page = source.getPage(slug.slice(0, -1), lang);
  if (!page) notFound();

  return generateOGImage({
    title: page.data.title,
    description: page.data.description,
    site: getContentConfig().site.title,
  });
}
