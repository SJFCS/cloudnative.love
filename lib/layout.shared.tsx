import { zhTW } from "@fumadocs/language/zh-tw";
import { uiTranslations } from "fumadocs-ui/i18n";
import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { i18n } from "@/lib/i18n";
import { appName, gitConfig } from "./shared";

export const translations = i18n.translations().extend(uiTranslations()).preset("cn", zhTW());

export function baseOptions(locale: string = i18n.defaultLanguage): BaseLayoutProps {
  return {
    nav: {
      // JSX supported
      title: appName,
      url: locale === i18n.defaultLanguage ? "/" : `/${locale}`,
    },
    githubUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
  };
}
