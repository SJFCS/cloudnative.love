import { renderBlogFeed } from "@/lib/blog-feed-render";
import { localizedLanguages } from "@/lib/i18n-routes";

export const dynamic = "force-static";
export const dynamicParams = false;
export const revalidate = false;

export function generateStaticParams() {
  return localizedLanguages.map((lang) => ({ lang }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return new Response(await renderBlogFeed("atom", lang), {
    headers: { "Content-Type": "application/atom+xml; charset=utf-8" },
  });
}
