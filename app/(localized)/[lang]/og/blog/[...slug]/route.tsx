import { getLocalizedBlogOgParams } from "@/lib/i18n-routes";
import { generateBlogOgImage } from "@/lib/og/blog";

export const dynamic = "force-static";
export const revalidate = false;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ lang: string; slug: string[] }> },
) {
  const { lang, slug } = await params;
  return generateBlogOgImage(lang, slug);
}

export async function generateStaticParams() {
  return getLocalizedBlogOgParams();
}
