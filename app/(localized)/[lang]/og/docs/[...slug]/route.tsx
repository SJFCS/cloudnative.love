import { getLocalizedDocsOgParams } from "@/lib/i18n-routes";
import { generateDocsOgImage } from "@/lib/og/docs";

export const dynamic = "force-static";
export const revalidate = false;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ lang: string; slug: string[] }> },
) {
  const { lang, slug } = await params;
  return generateDocsOgImage(lang, slug);
}

export async function generateStaticParams() {
  return getLocalizedDocsOgParams();
}
