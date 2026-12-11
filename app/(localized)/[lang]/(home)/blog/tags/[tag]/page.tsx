import type { Metadata } from "next";
import { getLocalizedBlogTagParams } from "@/lib/i18n-routes";
import { BlogTagPage, getBlogTagMetadata } from "@/lib/pages/blog-pages";

export function generateStaticParams() {
  return getLocalizedBlogTagParams();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; tag: string }>;
}): Promise<Metadata> {
  const { lang, tag } = await params;
  return getBlogTagMetadata(lang, tag);
}

export default async function Page({ params }: { params: Promise<{ lang: string; tag: string }> }) {
  const { lang, tag } = await params;
  return <BlogTagPage lang={lang} tag={tag} />;
}
