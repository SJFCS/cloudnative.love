import { generateOGImage } from "fumadocs-ui/og";
import { notFound } from "next/navigation";
import { getContentConfig } from "@/lib/content-config";
import { i18n } from "@/lib/i18n";
import { getPageImageUrl } from "@/lib/shared";
import { source } from "@/lib/source";

export const revalidate = false;

export async function GET(_req: Request, { params }: RouteContext<"/[lang]/og/docs/[...slug]">) {
  const { lang, slug } = await params;
  const page = source.getPage(slug.slice(0, -1), lang);
  if (!page) notFound();

  return generateOGImage({
    title: page.data.title,
    description: page.data.description,
    site: getContentConfig().site.name,
  });
}

export function generateStaticParams() {
  return source.getPages().map((page) => ({
    lang: page.locale ?? i18n.defaultLanguage,
    slug: getPageImageUrl(page).segments,
  }));
}
