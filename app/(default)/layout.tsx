import type { ReactNode } from "react";
import { LocaleShell } from "@/components/locale-shell";
import { getContentConfig } from "@/lib/content-config";
import { inter } from "@/lib/fonts";
import { getRootMetadata } from "@/lib/seo";
import "../global.css";

export const metadata = getRootMetadata("zh");

export default function RootLayout({ children }: { children: ReactNode }) {
  const { site } = getContentConfig();

  return (
    <html
      lang="zh"
      className={inter.className}
      data-dev-theme={site.theme}
      data-brand-theme={site.brandTheme}
      suppressHydrationWarning
    >
      <LocaleShell lang="zh">{children}</LocaleShell>
    </html>
  );
}
