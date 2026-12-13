import { i18nProvider } from "fumadocs-ui/i18n";
import type { ReactNode } from "react";
import { InlineScript } from "@/components/inline-script";
import { AppRootProvider } from "@/components/root-provider";
import { SmoothScroll } from "@/components/smooth-scroll";
import { getBlogAuthorRegistry } from "@/lib/authors-config";
import { getPosts, getTags } from "@/lib/blog";
import { getContentConfig } from "@/lib/content-config";
import { createGiscusBootstrapScript } from "@/lib/giscus";
import { getGitHubRepository } from "@/lib/github";
import { loadIconifySvg } from "@/lib/iconify";
import { translations } from "@/lib/layout.shared";
import { blogSource } from "@/lib/source";

const themeChoiceScript = `
try {
  const theme = localStorage.getItem("theme");
  document.documentElement.dataset.themeChoice =
    theme === "light" || theme === "dark" || theme === "system" ? theme : "system";
} catch {
  document.documentElement.dataset.themeChoice = "system";
}
`;

export async function LocaleShell({ lang, children }: { lang: string; children: ReactNode }) {
  const { site, components, smoothScroll } = getContentConfig();
  const DevThemePanel =
    process.env.NODE_ENV === "development"
      ? (await import("@/components/dev-theme-panel")).DevThemePanel
      : null;
  const moreMenuLinks = await Promise.all(
    site.moreMenu.links.map(async ({ href, icon, ...link }) => ({
      ...link,
      href: typeof href === "string" ? href : href[lang === "zh" ? "zh" : "en"],
      icon: await loadIconifySvg(icon),
    })),
  );
  const blogTags = getTags(getPosts(blogSource.getPages(lang), getBlogAuthorRegistry()))
    .map(({ name, count }) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <body className="flex flex-col min-h-screen">
      <InlineScript html={themeChoiceScript} />
      <InlineScript html={createGiscusBootstrapScript()} />
      <AppRootProvider
        i18n={i18nProvider(translations, lang)}
        blogTags={blogTags}
        site={{
          title: site.title,
          githubUrl: getGitHubRepository().url,
          moreMenuLinks,
          terminal: components.terminal,
        }}
      >
        <SmoothScroll mode={smoothScroll.mode} value={smoothScroll.value} />
        {children}
        {DevThemePanel && (
          <DevThemePanel
            initialTheme={site.theme}
            initialBrandTheme={site.brandTheme}
            initialScrollMode={smoothScroll.mode}
            initialScrollValue={smoothScroll.value}
            initialGiscusEnabled={site.giscus.enabled}
            initialGiscusRepo={site.giscus.repo}
            initialGiscusRepoId={site.giscus.repoId}
            initialGiscusCategoryId={site.giscus.categoryId}
          />
        )}
      </AppRootProvider>
    </body>
  );
}
