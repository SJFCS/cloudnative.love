import type { ReactNode } from "react";
import { LocaleShell } from "@/components/locale-shell";
import { getContentConfig } from "@/lib/content-config";
import { getRootMetadata } from "@/lib/seo";
import "../global.css";

export const metadata = getRootMetadata("zh");

export default function RootLayout({ children }: { children: ReactNode }) {
  const { site, blog } = getContentConfig();

  return (
    <html
      lang="zh"
      data-blog-layout={blog.defaultLayout}
      data-dev-theme={site.theme}
      data-brand-theme={site.brandTheme === false ? undefined : site.brandTheme}
      suppressHydrationWarning
    >
      <LocaleShell lang="zh">{children}</LocaleShell>
    </html>
  );
}
