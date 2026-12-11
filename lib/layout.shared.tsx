import { zhCN } from "@fumadocs/language/zh-cn";
import { uiTranslations } from "fumadocs-ui/i18n";
import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { SiteControls } from "@/components/site-controls";
import { SiteLogo } from "@/components/site-logo";
import { FullSearchTrigger, MobileSearchTrigger } from "@/layouts/shared/slots/search-trigger";
import { i18n } from "@/lib/i18n";

export const translations = i18n.translations().extend(uiTranslations()).preset("zh", zhCN());

export function baseOptions(locale: string = i18n.defaultLanguage): BaseLayoutProps {
  return {
    nav: {
      title: <SiteLogo />,
      url: locale === i18n.defaultLanguage ? "/" : `/${locale}`,
    },
    slots: {
      themeSwitch: SiteControls,
      languageSelect: false,
      searchTrigger: {
        sm: MobileSearchTrigger,
        full: FullSearchTrigger,
      },
    },
  };
}
