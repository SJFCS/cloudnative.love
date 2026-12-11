import type { Metadata } from "next";
import { getLocalizedBlogPostParams } from "@/lib/i18n-routes";
import { BlogPostPage, getBlogPostMetadata } from "@/lib/pages/blog-pages";

export function generateStaticParams() {
  return getLocalizedBlogPostParams();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; slug: string }>;
}): Promise<Metadata> {
  const { lang, slug } = await params;
  return getBlogPostMetadata(lang, slug);
}

export default async function Page({
  params,
}: {
  params: Promise<{ lang: string; slug: string }>;
}) {
  const { lang, slug } = await params;
  return <BlogPostPage lang={lang} slug={slug} />;
}
