import { getDefaultDocsOgParams } from "@/lib/i18n-routes";
import { generateDocsOgImage } from "@/lib/og/docs";

export const dynamic = "force-static";
export const revalidate = false;

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  return generateDocsOgImage("zh", slug);
}

export async function generateStaticParams() {
  return getDefaultDocsOgParams();
}
