import { i18nProvider } from "fumadocs-ui/i18n";
import type { ReactNode } from "react";
import { InlineScript } from "@/components/inline-script";
import { AppRootProvider } from "@/components/root-provider";
import { SmoothScroll } from "@/components/smooth-scroll";
import { getBlogAuthorRegistry } from "@/lib/authors-config";
import { getPosts, getTags } from "@/lib/blog";
import { createBlogLayoutScript } from "@/lib/blog-layout";
import { getContentConfig } from "@/lib/content-config";
import type { SiteMenuLinkConfig } from "@/lib/content-config-schema";
import { createGiscusBootstrapScript } from "@/lib/giscus";
import { getGitHubRepository } from "@/lib/github";
import { loadIconifySvg } from "@/lib/iconify";
import { translations } from "@/lib/layout.shared";
import { resolveLocalizedText } from "@/lib/localized-text";
import { isExternalHref, isPrefetchableHref, type SiteMenuLink } from "@/lib/site-menu";
import { blogSource } from "@/lib/source";
import type { ThemeMode } from "@/lib/theme-mode";

function createThemeChoiceScript(defaultTheme: ThemeMode) {
  const defaultChoice = JSON.stringify(defaultTheme);
  return `
try {
  const theme = localStorage.getItem("theme");
  document.documentElement.dataset.themeChoice =
    theme === "light" || theme === "dark" || theme === "system" ? theme : ${defaultChoice};
} catch {
  document.documentElement.dataset.themeChoice = ${defaultChoice};
}
`;
}

async function resolveMenuLink(
  link: SiteMenuLinkConfig,
  lang: string,
  inheritedPrefetch: boolean,
  depth = 0,
  path = "0",
): Promise<SiteMenuLink> {
  const href = link.href ? resolveLocalizedText(link.href, lang) : undefined;
  const inherited = link.prefetch ?? inheritedPrefetch;
  const children = await Promise.all(
    (link.children ?? []).map((child, index) =>
      resolveMenuLink(child, lang, inherited, depth + 1, `${path}-${index}`),
    ),
  );

  return {
    id: path,
    label: resolveLocalizedText(link.label, lang),
    href,
    external: href ? isExternalHref(href) : false,
    prefetch: href ? inherited && isPrefetchableHref(href) : false,
    icon: await loadIconifySvg(link.icon),
    children,
    ...(depth === 0 && link.collapse ? { collapse: link.collapse } : {}),
  };
}

export async function LocaleShell({ lang, children }: { lang: string; children: ReactNode }) {
  const { site, components, smoothScroll, blog } = getContentConfig();
  const DevThemePanel =
    process.env.NODE_ENV === "development"
      ? (await import("@/components/dev-theme-panel")).DevThemePanel
      : null;
  const moreMenuLinks = await Promise.all(
    site.moreMenu.links.map((link, index) =>
      resolveMenuLink(link, lang, site.moreMenu.prefetch, 0, `${index}`),
    ),
  );
  const blogTags = getTags(getPosts(blogSource.getPages(lang), getBlogAuthorRegistry()))
    .map(({ name, count }) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <body className="flex h-dvh flex-col overflow-hidden">
      <InlineScript html={createThemeChoiceScript(site.defaultTheme)} />
      <InlineScript html={createBlogLayoutScript(blog.defaultLayout)} />
      <InlineScript html={createGiscusBootstrapScript()} />
      <AppRootProvider
        i18n={i18nProvider(translations, lang)}
        theme={{ defaultTheme: site.defaultTheme }}
        blogTags={blogTags}
        site={{
          title: site.title,
          githubUrl: getGitHubRepository().url,
          moreMenuLinks,
          terminal: components.terminal,
          blogLayout: blog.defaultLayout,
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
