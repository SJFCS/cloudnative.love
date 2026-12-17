import { zhCN } from "@fumadocs/language/zh-cn";
import { uiTranslations } from "fumadocs-ui/i18n";
import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { SiteControls } from "@/components/site-controls";
import { SiteNavTitle } from "@/components/site-nav-title";
import { FullSearchTrigger, MobileSearchTrigger } from "@/layouts/shared/slots/search-trigger";
import { i18n } from "@/lib/i18n";

export const translations = i18n.translations().extend(uiTranslations()).preset("zh", zhCN());

export function baseOptions(_locale: string = i18n.defaultLanguage): BaseLayoutProps {
  return {
    slots: {
      navTitle: SiteNavTitle,
      themeSwitch: SiteControls,
      languageSelect: false,
      searchTrigger: {
        sm: MobileSearchTrigger,
        full: FullSearchTrigger,
      },
    },
  };
}
