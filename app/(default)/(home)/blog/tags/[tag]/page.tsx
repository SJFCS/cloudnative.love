import type { Metadata } from "next";
import { getDefaultBlogTagParams } from "@/lib/i18n-routes";
import { BlogTagPage, getBlogTagMetadata } from "@/lib/pages/blog-pages";

export function generateStaticParams() {
  return getDefaultBlogTagParams();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tag: string }>;
}): Promise<Metadata> {
  const { tag } = await params;
  return getBlogTagMetadata("zh", tag);
}

export default async function Page({ params }: { params: Promise<{ tag: string }> }) {
  const { tag } = await params;
  return <BlogTagPage lang="zh" tag={tag} />;
}
