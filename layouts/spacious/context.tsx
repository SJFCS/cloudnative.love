"use client";

import type { AIChatOptions, LayoutTab, LinkItemType } from "fumadocs-ui/layouts/shared";
import { type ComponentProps, createContext, type FC, use } from "react";
import type { BaseSlots, BaseSlotsProps } from "../shared/client";
import type { SidebarProps, SidebarProviderProps } from "./slots/sidebar";

export interface DocsSlots extends BaseSlots {
  header: FC<ComponentProps<"header">>;
  /**
   * The actions at the top right of page panel
   */
  actions: FC<ComponentProps<"div">>;
  sidebar: {
    provider: FC<SidebarProviderProps>;
    main: FC<SidebarProps>;
    drawer: FC;
  };
}

export interface SpaciousLayoutContextValue {
  props: BaseSlotsProps & {
    tabs: LayoutTab[];
    aiChat?: AIChatOptions;
  };
  navItems: LinkItemType[];
  menuItems: LinkItemType[];
  slots: DocsSlots;
}

export const LayoutContext = createContext<SpaciousLayoutContextValue | null>(null);

export function useSpaciousLayout() {
  const context = use(LayoutContext);
  if (!context)
    throw new Error(
      "Please use Spacious layout components under <DocsLayout /> (`fumadocs-ui/layouts/spacious`).",
    );
  return context;
}
