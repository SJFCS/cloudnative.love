import type { Metadata } from "next";
import { localizedLanguages } from "@/lib/i18n-routes";
import { BlogListPage, getBlogListMetadata } from "@/lib/pages/blog-pages";

export function generateStaticParams() {
  return localizedLanguages.map((lang) => ({ lang }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang } = await params;
  return getBlogListMetadata(lang);
}

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <BlogListPage lang={lang} />;
}
