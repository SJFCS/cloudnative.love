import { zhCN } from "@fumadocs/language/zh-cn";
import { uiTranslations } from "fumadocs-ui/i18n";
import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { ThemeCycleButton } from "@/components/theme-cycle-button";
import { i18n } from "@/lib/i18n";
import { appName, gitConfig } from "./shared";

export const translations = i18n.translations().extend(uiTranslations()).preset("zh", zhCN());

export function baseOptions(locale: string = i18n.defaultLanguage): BaseLayoutProps {
  return {
    nav: {
      // JSX supported
      title: appName,
      url: locale === i18n.defaultLanguage ? "/" : `/${locale}`,
    },
    githubUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
    slots: {
      themeSwitch: ThemeCycleButton,
    },
  };
}
