import { zhCN } from "@fumadocs/language/zh-cn";
import { uiTranslations } from "fumadocs-ui/i18n";
import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { BrandMark } from "@/components/brand-mark";
import { ThemeCycleButton } from "@/components/theme-cycle-button";
import { i18n } from "@/lib/i18n";
import { appName, docsRoute, gitConfig } from "./shared";

export const translations = i18n.translations().extend(uiTranslations()).preset("zh", zhCN());

export function baseOptions(locale: string = i18n.defaultLanguage): BaseLayoutProps {
  const localePrefix = locale === i18n.defaultLanguage ? "" : `/${locale}`;

  return {
    nav: {
      title: (
        <span className="inline-flex items-center gap-2.5 whitespace-nowrap text-fd-foreground">
          <BrandMark className="size-8 shrink-0" />
          <span className="brand-wordmark">{appName}</span>
        </span>
      ),
      url: locale === i18n.defaultLanguage ? "/" : `/${locale}`,
    },
    links: [
      {
        text: locale === "zh" ? "文档" : "Docs",
        url: `${localePrefix}${docsRoute}`,
      },
      {
        text: locale === "zh" ? "博客" : "Blog",
        url: `${localePrefix}/blog`,
      },
    ],
    githubUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
    slots: {
      themeSwitch: ThemeCycleButton,
    },
  };
}
