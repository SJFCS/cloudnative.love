import type { Metadata } from "next";
import { getDefaultDocsParams } from "@/lib/i18n-routes";
import { DocsPageView, getDocsMetadata } from "@/lib/pages/docs-page";

export function generateStaticParams() {
  return getDefaultDocsParams();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return getDocsMetadata("zh", slug);
}

export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug } = await params;
  return <DocsPageView lang="zh" slug={slug} />;
}
