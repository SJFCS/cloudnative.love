import type { Metadata } from "next";
import { getDefaultBlogPostParams } from "@/lib/i18n-routes";
import { BlogPostPage, getBlogPostMetadata } from "@/lib/pages/blog-pages";

export function generateStaticParams() {
  return getDefaultBlogPostParams();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return getBlogPostMetadata("zh", slug);
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <BlogPostPage lang="zh" slug={slug} />;
}
