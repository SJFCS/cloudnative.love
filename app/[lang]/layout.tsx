import { i18nProvider } from "fumadocs-ui/i18n";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { InlineScript } from "@/components/inline-script";
import { AppRootProvider } from "@/components/root-provider";
import { SmoothScroll } from "@/components/smooth-scroll";
import { tagSlug } from "@/lib/blog";
import { getContentConfig } from "@/lib/content-config";
import { getGitHubRepository } from "@/lib/github";
import { translations } from "@/lib/layout.shared";
import { siteUrl } from "@/lib/shared";
import { blogSource } from "@/lib/source";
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
  const { site, smoothScroll, terminal, giscus } = getContentConfig();
  const DevThemePanel =
    process.env.NODE_ENV === "development"
      ? (await import("@/components/dev-theme-panel")).DevThemePanel
      : null;
  const blogTags = Array.from(
    blogSource
      .getPages(lang)
      .flatMap((page) => page.data.tags ?? [])
      .reduce((tags, name) => tags.set(tagSlug(name), name), new Map<string, string>()),
    ([slug, name]) => ({ name, slug }),
  ).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <html
      lang={lang}
      className={inter.className}
      data-dev-theme={site.theme}
      data-brand-theme={site.brandTheme}
      suppressHydrationWarning
    >
      <body className="flex flex-col min-h-screen">
        <InlineScript html={themeChoiceScript} />
        <AppRootProvider
          i18n={i18nProvider(translations, lang)}
          blogTags={blogTags}
          site={{ name: site.name, githubUrl: getGitHubRepository().url, terminal }}
        >
          <SmoothScroll mode={smoothScroll.mode} value={smoothScroll.value} />
          {children}
          {DevThemePanel && (
            <DevThemePanel
              initialTheme={site.theme}
              initialBrandTheme={site.brandTheme}
              initialScrollMode={smoothScroll.mode}
              initialScrollValue={smoothScroll.value}
              initialGiscusEnabled={giscus.enabled}
            />
          )}
        </AppRootProvider>
      </body>
    </html>
  );
}
