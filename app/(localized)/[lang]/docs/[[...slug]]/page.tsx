import type { Metadata } from "next";
import { getLocalizedDocsParams } from "@/lib/i18n-routes";
import { DocsPageView, getDocsMetadata } from "@/lib/pages/docs-page";

export function generateStaticParams() {
  return getLocalizedDocsParams();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; slug?: string[] }>;
}): Promise<Metadata> {
  const { lang, slug } = await params;
  return getDocsMetadata(lang, slug);
}

export default async function Page({
  params,
}: {
  params: Promise<{ lang: string; slug?: string[] }>;
}) {
  const { lang, slug } = await params;
  return <DocsPageView lang={lang} slug={slug} />;
}
