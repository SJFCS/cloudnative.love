"use client";

import type * as PageTree from "fumadocs-core/page-tree";
import { TreeContextProvider } from "fumadocs-ui/contexts/tree";
import type { AIChatOptions, LayoutTab, LinkItemType } from "fumadocs-ui/layouts/shared";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import {
  AIChatPanel,
  type BaseSlots,
  type BaseSlotsProps,
  BaseSlotsPropsProvider,
  SkipToContent,
} from "../shared/client";
import { type DocsSlots, LayoutContext } from "./context";
import { HeaderActions } from "./slots/actions";
import { Header } from "./slots/header";
import {
  Sidebar,
  SidebarDrawer,
  SidebarProvider,
  type SidebarProviderProps,
} from "./slots/sidebar";

export interface DocsLayoutClientProps {
  tree: PageTree.Root;
  tabs: LayoutTab[];
  aiChat?: AIChatOptions;
  sidebar?: Omit<SidebarProviderProps, "children">;
  slots?: Partial<DocsSlots>;
  baseSlots: BaseSlots;
  baseProps: BaseSlotsProps;
  navItems: LinkItemType[];
  menuItems: LinkItemType[];
  children: ReactNode;
}

export function DocsLayoutClient({
  tree,
  tabs,
  aiChat,
  sidebar,
  slots: customSlots = {},
  baseSlots,
  baseProps,
  navItems,
  menuItems,
  children,
}: DocsLayoutClientProps) {
  const slots: DocsSlots = {
    ...baseSlots,
    header: customSlots.header ?? Header,
    actions: customSlots.actions ?? HeaderActions,
    sidebar: customSlots.sidebar ?? {
      provider: SidebarProvider,
      main: Sidebar,
      drawer: SidebarDrawer,
    },
  };

  return (
    <BaseSlotsPropsProvider value={baseProps}>
      <LayoutContext value={{ props: { tabs, aiChat, ...baseProps }, navItems, menuItems, slots }}>
        <TreeContextProvider tree={tree}>
          <slots.sidebar.provider {...sidebar}>
            <div
              id="fd-spacious-layout"
              // the shell stays in the viewport; only the page panel scrolls its content
              className="relative grid h-(--fd-layout-height) min-h-0 overflow-hidden bg-fd-card transition-[grid-template-columns] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none [--fd-layout-height:calc(100dvh-var(--fd-banner-height,0px))] [--fd-header-height:--spacing(14)] [--fd-page-width:var(--site-docs-page-width)] [--fd-sidebar-width:0px] [--fd-sidebar-col:var(--fd-sidebar-width)] [--fd-toc-width:0px] max-md:[--fd-docs-row-3:calc(var(--fd-banner-height,0px)+var(--fd-header-height)+var(--fd-toc-popover-height,0px))] md:[--fd-docs-row-3:calc(var(--fd-banner-height,0px)+--spacing(2)+1px+var(--fd-header-height))] md:[--fd-docs-height:calc(100dvh---spacing(2)-1px)]"
              style={{
                gridTemplate: `"sidebar header right" auto
"sidebar toc-popover right" var(--fd-toc-popover-height, 0px)
"sidebar main right" 1fr / var(--fd-sidebar-col) minmax(0, 1fr) auto`,
              }}
            >
              <SkipToContent />
              <slots.sidebar.main />
              <slots.header />
              <slots.sidebar.drawer />
              {children}
              {aiChat?.panel && (
                <AIChatPanel
                  open={aiChat.open}
                  className={cn(
                    "[grid-area:right] xl:sticky xl:top-[calc(var(--fd-banner-height,0px)+--spacing(2))] xl:h-[calc(var(--fd-layout-height)---spacing(4))] xl:rounded-2xl xl:border xl:bg-fd-background xl:shadow-sm",
                    aiChat.open && "xl:me-2",
                  )}
                >
                  {aiChat.panel}
                </AIChatPanel>
              )}
            </div>
          </slots.sidebar.provider>
        </TreeContextProvider>
      </LayoutContext>
    </BaseSlotsPropsProvider>
  );
}
