import type * as PageTree from "fumadocs-core/page-tree";
import {
  type AIChatOptions,
  type BaseLayoutProps,
  type GetLayoutTabsOptions,
  getLayoutTabs,
  type LayoutTab,
  type LinkItemType,
  resolveLinkItems,
} from "fumadocs-ui/layouts/shared";
import {
  type BaseSlots,
  type BaseSlotsProps,
  InlineNavTitle,
  InlineSearchTrigger,
  InlineSearchTriggerFull,
  InlineThemeSwitch,
} from "../shared/client";
import { LanguageSelect, LanguageSelectText } from "../shared/slots/language-select";
import { DocsLayoutClient } from "./client";
import type { DocsSlots } from "./context";
import type { SidebarProviderProps } from "./slots/sidebar";

export interface DocsLayoutProps extends BaseLayoutProps {
  tree: PageTree.Root;
  tabs?: LayoutTab[] | GetLayoutTabsOptions | false;
  aiChat?: AIChatOptions;
  sidebar?: Omit<SidebarProviderProps, "children">;
  slots?: Partial<DocsSlots>;
}

function splitLinkItems(items: LinkItemType[]) {
  const navItems: LinkItemType[] = [];
  const menuItems: LinkItemType[] = [];

  for (const item of items) {
    switch (item.on) {
      case "menu":
        menuItems.push(item);
        break;
      case "nav":
        navItems.push(item);
        break;
      default:
        navItems.push(item);
        menuItems.push(item);
    }
  }

  return { navItems, menuItems };
}

function resolveBaseSlots({
  nav,
  slots = {},
  i18n,
  searchToggle: { enabled: searchToggleEnabled = true, ...searchToggle } = {},
  themeSwitch: { enabled: themeSwitchEnabled = true, ...themeSwitch } = {},
}: BaseLayoutProps): {
  baseSlots: BaseSlots;
  baseProps: BaseSlotsProps;
} {
  return {
    baseSlots: {
      navTitle: slots.navTitle ?? InlineNavTitle,
      themeSwitch: themeSwitchEnabled && (slots.themeSwitch ?? InlineThemeSwitch),
      languageSelect:
        slots.languageSelect ?? (i18n ? { root: LanguageSelect, text: LanguageSelectText } : false),
      searchTrigger:
        searchToggleEnabled &&
        (slots.searchTrigger ?? {
          sm: InlineSearchTrigger,
          full: InlineSearchTriggerFull,
        }),
    },
    baseProps: {
      nav,
      searchToggle,
      themeSwitch,
    },
  };
}

export function DocsLayout({
  tree,
  tabs: tabsOptions,
  aiChat,
  sidebar,
  slots,
  children,
  ...props
}: DocsLayoutProps) {
  const tabs = Array.isArray(tabsOptions)
    ? tabsOptions
    : tabsOptions === false
      ? []
      : getLayoutTabs(tree, { transform: (option) => option, ...tabsOptions });
  const linkItems = resolveLinkItems({ links: props.links, githubUrl: props.githubUrl });
  const { navItems, menuItems } = splitLinkItems(linkItems);
  const { baseSlots, baseProps } = resolveBaseSlots({ ...props, slots });

  return (
    <DocsLayoutClient
      tree={tree}
      tabs={tabs}
      aiChat={aiChat}
      sidebar={sidebar}
      slots={slots}
      baseSlots={baseSlots}
      baseProps={baseProps}
      navItems={navItems}
      menuItems={menuItems}
    >
      {children}
    </DocsLayoutClient>
  );
}

export type { DocsSlots } from "./context";
