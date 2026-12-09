import { i18nProvider } from "fumadocs-ui/i18n";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { InlineScript } from "@/components/inline-script";
import { AppRootProvider } from "@/components/root-provider";
import { SmoothScroll } from "@/components/smooth-scroll";
import { translations } from "@/lib/layout.shared";
import { siteUrl } from "@/lib/shared";
import "../global.css";

const inter = Inter({
  subsets: ["latin"],
});

const themeChoiceScript = `
try {
  const theme = localStorage.getItem("theme");
  document.documentElement.dataset.themeChoice =
    theme === "light" || theme === "dark" || theme === "system" ? theme : "system";
} catch {
  document.documentElement.dataset.themeChoice = "system";
}
`;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
};

export default async function Layout({ params, children }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  const DevThemePanel =
    process.env.NODE_ENV === "development"
      ? (await import("@/components/dev-theme-panel")).DevThemePanel
      : null;

  return (
    <html lang={lang} className={inter.className} suppressHydrationWarning>
      <body className="flex flex-col min-h-screen">
        <InlineScript html={themeChoiceScript} />
        <AppRootProvider i18n={i18nProvider(translations, lang)}>
          <SmoothScroll />
          {children}
          {DevThemePanel && <DevThemePanel />}
        </AppRootProvider>
      </body>
    </html>
  );
}
