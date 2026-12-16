import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { LocaleShell } from "@/components/locale-shell";
import { getContentConfig } from "@/lib/content-config";
import { isLocalizedLanguage, localizedLanguages } from "@/lib/i18n-routes";
import { getRootMetadata } from "@/lib/seo";
import "../../global.css";

export const dynamicParams = false;

export function generateStaticParams() {
  return localizedLanguages.map((lang) => ({ lang }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocalizedLanguage(lang)) notFound();
  return getRootMetadata(lang);
}

export default async function RootLayout({
  params,
  children,
}: {
  params: Promise<{ lang: string }>;
  children: ReactNode;
}) {
  const { lang } = await params;
  if (!isLocalizedLanguage(lang)) notFound();

  const { site, blog } = getContentConfig();

  return (
    <html
      lang={lang}
      data-blog-layout={blog.defaultLayout}
      data-dev-theme={site.theme}
      data-brand-theme={site.brandTheme === false ? undefined : site.brandTheme}
      suppressHydrationWarning
    >
      <LocaleShell lang={lang}>{children}</LocaleShell>
    </html>
  );
}
