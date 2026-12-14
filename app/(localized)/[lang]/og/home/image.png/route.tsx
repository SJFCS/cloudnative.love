import { localizedLanguages } from "@/lib/i18n-routes";
import { generateHomeOgImage } from "@/lib/og/home";

export const dynamic = "force-static";
export const revalidate = false;

export async function GET(_request: Request, { params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return generateHomeOgImage(lang);
}

export function generateStaticParams() {
  return localizedLanguages.map((lang) => ({ lang }));
}
