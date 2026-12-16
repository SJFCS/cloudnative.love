import { getDefaultBlogOgParams } from "@/lib/i18n-routes";
import { generateBlogOgImage } from "@/lib/og/blog";

export const dynamic = "force-static";
export const revalidate = false;

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  return generateBlogOgImage("zh", slug);
}

export async function generateStaticParams() {
  return getDefaultBlogOgParams();
}
