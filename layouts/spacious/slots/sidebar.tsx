"use client";
import { Menu } from "@base-ui/react/menu";
import { ScrollArea } from "@base-ui/react/scroll-area";
import { useTranslations } from "@fuma-translate/react";
import { cva } from "class-variance-authority";
import { usePathname } from "fumadocs-core/framework";
import Link from "fumadocs-core/link";
import { type TabsGroup, useTabsGroups, useTreePath } from "fumadocs-ui/contexts/tree";
import { isLayoutTabActive, type LayoutTab, LinkItem } from "fumadocs-ui/layouts/shared";
import { CheckIcon, ChevronsUpDownIcon, MessageCircleIcon, SidebarIcon } from "lucide-react";
import type { ComponentProps } from "react";
import * as Base from "../../../components/docs-sidebar/base";
import { getLinkItemKey, SidebarLinkItem } from "../../../components/docs-sidebar/link-item";
import { SidebarPageTree } from "../../../components/docs-sidebar/page-tree";
import { SiteLogoProvider } from "../../../components/site-logo";
import { buttonVariants } from "../../../components/ui/button";
import { cn } from "../../../lib/cn";
import { mergeRefs } from "../../../lib/merge-refs";
import { useSpaciousLayout } from "./..";

export type SidebarProviderProps = Omit<Base.SidebarProviderProps, "collapsible">;
export type SidebarProps = ComponentProps<"aside">;

/** the hover background comes from the gliding block, so items only transition text color */
const itemVariants = cva(
  "relative flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-start wrap-anywhere outline-hidden transition-[color] focus-visible:ring-2 focus-visible:ring-fd-ring [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      active: {
        true: "bg-fd-primary/10 text-fd-primary",
        false: "text-fd-muted-foreground hover:text-fd-accent-foreground",
      },
    },
    defaultVariants: { active: false },
  },
);

const activeLine = <span className="absolute -start-1 inset-y-2 w-px bg-fd-primary" />;

function tabsGroupKey(group: TabsGroup) {
  return group.active?.$id ?? group.active?.$ref?.folder ?? group.options[0]?.url ?? "tabs";
}

export function SidebarProvider(props: SidebarProviderProps) {
  return <Base.SidebarProvider {...props} />;
}

export function Sidebar({
  className,
  ref,
  onPointerEnter,
  onPointerLeave,
  ...props
}: SidebarProps) {
  const { mode } = Base.useSidebar();
  const { slots } = useSpaciousLayout();
  // the drawer is used instead
  if (mode === "drawer") return;

  return (
    <Base.SidebarContent>
      {({ collapsed, hovered, ref: asideRef, ...pointerHandlers }) => {
        return (
          <div
            data-sidebar-placeholder=""
            className={cn(
              "sticky top-(--fd-banner-height,0px) z-20 h-(--fd-layout-height) [grid-area:sidebar] pointer-events-none *:pointer-events-auto max-md:hidden md:layout:[--fd-sidebar-width:268px]",
              // keep a gutter in place of the collapsed sidebar
              collapsed && "md:layout:[--fd-sidebar-col:--spacing(2)]",
            )}
          >
            {collapsed && (
              <div
                aria-hidden
                className="absolute inset-y-0 start-0 z-20 w-4"
                {...pointerHandlers}
              />
            )}
            <aside
              id="nd-sidebar"
              ref={mergeRefs(asideRef, ref)}
              data-collapsed={collapsed}
              data-hovered={collapsed && hovered}
              inert={collapsed && !hovered}
              className={cn(
                "absolute inset-y-0 start-0 z-20 flex w-(--fd-sidebar-width) flex-col overflow-clip text-sm transition-[translate,inset-block,border-radius,box-shadow,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                collapsed
                  ? [
                      "inset-y-2 rounded-2xl border bg-fd-card shadow-lg",
                      hovered
                        ? "translate-x-2 rtl:-translate-x-2"
                        : "-translate-x-full rtl:translate-x-full",
                    ]
                  : undefined,
                className,
              )}
              {...props}
              onPointerEnter={(event) => {
                onPointerEnter?.(event);
                pointerHandlers.onPointerEnter(event);
              }}
              onPointerLeave={(event) => {
                onPointerLeave?.(event);
                pointerHandlers.onPointerLeave(event);
              }}
            >
              <div className="flex min-h-0 w-(--fd-sidebar-width) flex-1 flex-col">
                <div className="flex items-center gap-2 h-(--fd-header-height) my-2 ps-5.5 pe-3">
                  <SiteLogoProvider placement="sidebar">
                    <slots.navTitle className="inline-flex items-center gap-2 min-w-0 me-auto text-[0.9375rem] font-semibold" />
                  </SiteLogoProvider>
                  <Base.SidebarCollapseTrigger
                    className={cn(
                      buttonVariants({ variant: "ghost", size: "icon-sm" }),
                      "size-8 text-fd-muted-foreground",
                    )}
                  >
                    <SidebarIcon />
                  </Base.SidebarCollapseTrigger>
                </div>
                <div className="flex flex-col gap-2 px-3 empty:hidden">
                  {slots.searchTrigger && (
                    <slots.searchTrigger.full
                      hideIfDisabled
                      className="h-10 gap-3 rounded-xl ps-[calc(--spacing(2.5)-1px)] pe-2 [&_svg]:shrink-0"
                    />
                  )}
                </div>
                <SidebarViewport />
              </div>
            </aside>
          </div>
        );
      }}
    </Base.SidebarContent>
  );
}

export function SidebarDrawer() {
  const { setOpen } = Base.useSidebar();
  const {
    slots,
    menuItems,
    props: { aiChat },
  } = useSpaciousLayout();
  const t = useTranslations({ note: "AI chat button" });

  return (
    <>
      <Base.SidebarDrawerOverlay className="fixed z-40 inset-0 backdrop-blur-xs data-[state=open]:animate-fd-fade-in data-[state=closed]:animate-fd-fade-out" />
      <Base.SidebarDrawerContent className="fixed z-40 inset-e-0 inset-y-0 flex flex-col w-[85%] max-w-95 text-[0.9375rem] bg-fd-background border-s shadow-lg data-[state=open]:animate-fd-sidebar-in data-[state=closed]:animate-fd-sidebar-out">
        <div className="flex items-center gap-1.5 h-(--fd-header-height) ps-3.5 pe-2.5 text-fd-muted-foreground">
          <div className="flex flex-1">
            {menuItems.map(
              (item) =>
                item.type === "icon" && (
                  <LinkItem
                    key={item.url}
                    item={item}
                    aria-label={item.label}
                    className={buttonVariants({
                      variant: "ghost",
                      size: "icon-sm",
                      className: "p-2",
                    })}
                  >
                    {item.icon}
                  </LinkItem>
                ),
            )}
          </div>
          {slots.languageSelect && (
            <slots.languageSelect.root className="text-fd-muted-foreground" />
          )}
          {slots.themeSwitch && <slots.themeSwitch className="p-0" />}
          <Base.SidebarTrigger
            className={buttonVariants({ variant: "ghost", size: "icon-sm", className: "p-2" })}
          >
            <SidebarIcon />
          </Base.SidebarTrigger>
        </div>
        <div className="flex flex-col gap-2 px-3 empty:hidden">
          {aiChat && (
            <button
              type="button"
              className={cn(itemVariants(), "hover:bg-fd-accent/60")}
              onClick={() => {
                setOpen(false);
                aiChat.onOpenChange(true);
              }}
            >
              <MessageCircleIcon />
              {t("Ask AI")}
            </button>
          )}
        </div>
        <SidebarViewport />
      </Base.SidebarDrawerContent>
    </>
  );
}

/** the sections, then the root folders of a type within them (`root: 'version'`), as one control */
function TabsMenus() {
  const {
    props: { tabs },
  } = useSpaciousLayout();
  const groups = useTabsGroups(tabs);
  const start = Math.max(
    0,
    groups.findLastIndex((group) => typeof group.active?.root !== "string"),
  );
  if (start >= groups.length) return;

  return (
    <div className="mb-3 flex flex-col rounded-xl border bg-fd-secondary/50 overflow-clip">
      {groups.map((group, i) =>
        i >= start ? (
          <TabsMenu
            key={tabsGroupKey(group)}
            options={group.options}
            className={i > start ? "border-t" : undefined}
          />
        ) : null,
      )}
    </div>
  );
}

function TabsMenu({ options, className }: { options: LayoutTab[]; className?: string }) {
  const t = useTranslations();
  const pathname = usePathname();
  const path = useTreePath();
  const selected = options.findLast((tab) => isLayoutTabActive(tab, path, pathname));

  return (
    <Menu.Root>
      <Menu.Trigger
        className={cn(
          "flex w-full h-10 items-center gap-3 ps-[calc(--spacing(2.5)-1px)] pe-2.5 text-start font-medium outline-hidden transition-colors hover:bg-fd-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring data-popup-open:bg-fd-accent [&_svg]:size-4 [&_svg]:shrink-0",
          className,
        )}
      >
        {selected && <TabIcon tab={selected} />}
        <span className={cn("flex-1 truncate", !selected && "text-fd-muted-foreground")}>
          {selected ? selected.title : t("Layout Tab", { note: "layout tab trigger" })}
        </span>
        <ChevronsUpDownIcon className="size-3.5! text-fd-muted-foreground" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          align="start"
          sideOffset={8}
          alignOffset={-4}
          positionMethod="fixed"
          className="z-50"
        >
          <Menu.Popup className="flex flex-col w-[calc(var(--anchor-width)+--spacing(2))] max-h-(--available-height) overflow-y-auto p-1 rounded-xl border bg-fd-popover text-sm text-fd-popover-foreground shadow-lg outline-hidden origin-(--transform-origin) transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-97 data-ending-style:duration-100 motion-reduce:transition-none">
            {options.map((tab) => {
              if (tab.unlisted && tab !== selected) return null;

              return (
                <Menu.LinkItem
                  key={tab.url}
                  closeOnClick
                  render={<Link href={tab.url} {...tab.props} />}
                  className={cn(
                    "flex w-full min-h-9 items-start gap-3 rounded-lg px-[calc(--spacing(2.5)-1px)] py-2 text-start outline-hidden transition-colors duration-100 data-highlighted:bg-fd-accent data-highlighted:text-fd-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0",
                    tab.props?.className,
                  )}
                >
                  <TabIcon tab={tab} className="mt-0.5" />
                  <span className="flex flex-col flex-1 min-w-0">
                    <span className="truncate font-medium">{tab.title}</span>
                    {tab.description && (
                      <span className="truncate text-xs text-fd-muted-foreground">
                        {tab.description}
                      </span>
                    )}
                  </span>
                  {tab === selected && <CheckIcon className="mt-0.5 text-fd-primary" />}
                </Menu.LinkItem>
              );
            })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function TabIcon({ tab, className }: { tab: LayoutTab; className?: string }) {
  return (
    <span
      className={cn(
        "flex items-center justify-center shrink-0 size-4 font-medium",
        !tab.icon && "rounded bg-fd-muted text-[10px] text-fd-muted-foreground",
        className,
      )}
    >
      {tab.icon ?? (typeof tab.title === "string" ? tab.title.charAt(0) : null)}
    </span>
  );
}

function SidebarViewport() {
  const { menuItems } = useSpaciousLayout();
  const links = menuItems.filter((item) => item.type !== "icon");

  return (
    <ScrollArea.Root className="min-h-0 flex-1 mt-2">
      <ScrollArea.Viewport className="size-full overscroll-contain px-3 pt-4 pb-8 mask-t-from-[calc(100%-16px)] mask-b-from-[calc(100%-32px)]">
        <ScrollArea.Content ref={follow} className="relative flex flex-col">
          {/* inset to keep apart from the background of active item */}
          <div
            aria-hidden
            className="absolute top-0 left-0 py-0.5 rounded-lg bg-fd-accent/60 bg-clip-content opacity-0 pointer-events-none transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:transition-[translate,width,height,opacity]"
          />
          {links.map((item, i) => (
            <SidebarLinkItem
              key={getLinkItemKey(item)}
              components={sidebarLinkItemComponents}
              item={item}
              className={cn(i === links.length - 1 && "mb-6")}
            />
          ))}
          <TabsMenus />
          <div className="flex flex-col">
            <SidebarPageTree components={sidebarPageTreeComponents} />
          </div>
        </ScrollArea.Content>
      </ScrollArea.Viewport>
      <ScrollArea.Scrollbar
        className={(s) =>
          cn("flex w-1.5 py-2 select-none transition-opacity", !s.hovering && "opacity-0")
        }
      >
        <ScrollArea.Thumb className="flex-1 rounded-full bg-fd-border" />
      </ScrollArea.Scrollbar>
    </ScrollArea.Root>
  );
}

/** a soft block glides to the item under the mouse or keyboard focus */
function follow(area: HTMLDivElement | null) {
  const block = area?.firstElementChild;
  if (!area || !(block instanceof HTMLElement)) return;
  let current: Element | null = null;

  const hideFill = () => {
    block.style.transitionProperty = "none";
    block.style.opacity = "0";
  };

  const show = (item: Element | null) => {
    if (item === current) return;
    const active = item?.matches("[data-active=true]") ?? false;
    // glide between items, appear in place when coming from outside
    // the active item has its own background, so hide the hover fill without fading it over
    block.style.transitionProperty = active ? "none" : current ? "" : "opacity";
    current = item;
    if (!item) {
      block.style.opacity = "0";
      return;
    }

    const rect = item.getBoundingClientRect();
    const origin = area.getBoundingClientRect();
    block.style.translate = `${rect.left - origin.left}px ${rect.top - origin.top}px`;
    block.style.width = `${rect.width}px`;
    block.style.height = `${rect.height}px`;
    block.style.opacity = active ? "0" : "1";
  };
  const itemOf = (target: EventTarget | null) =>
    target instanceof Element ? target.closest("a[href], button") : null;

  const controller = new AbortController();
  const { signal } = controller;
  area.addEventListener(
    "pointerover",
    (e) => {
      const item = itemOf(e.target);
      // hold the position over separators and gaps
      if (item && e.pointerType === "mouse") show(item);
    },
    { signal },
  );
  area.addEventListener("pointerleave", () => show(null), { signal });
  area.addEventListener(
    "focusin",
    (e) => {
      if (e.target instanceof Element && e.target.matches(":focus-visible")) show(itemOf(e.target));
    },
    { signal },
  );
  area.addEventListener(
    "focusout",
    () => {
      if (!area.matches(":hover")) show(null);
    },
    { signal },
  );
  const activeObserver = new MutationObserver(() => {
    if (current?.matches("[data-active=true]")) hideFill();
  });
  activeObserver.observe(area, {
    attributes: true,
    attributeFilter: ["data-active"],
    subtree: true,
  });

  return () => {
    activeObserver.disconnect();
    controller.abort();
  };
}

function SidebarSeparator({ className, ...props }: ComponentProps<"p">) {
  const depth = Base.useFolderDepth();

  return (
    <Base.SidebarSeparator
      className={cn(
        "mb-1.5 px-2.5 text-xs font-medium text-fd-muted-foreground [&_svg]:size-3.5 [&_svg]:shrink-0",
        depth > 0 && "mt-4 first:mt-1",
        className,
      )}
      {...props}
    />
  );
}

function SidebarItem({
  active,
  className,
  children,
  ...props
}: ComponentProps<typeof Base.SidebarItem>) {
  const depth = Base.useFolderDepth();

  return (
    <Base.SidebarItem
      active={active}
      className={cn(itemVariants({ active }), className)}
      {...props}
    >
      {active && depth > 0 && activeLine}
      {children}
    </Base.SidebarItem>
  );
}

function SidebarFolderTrigger(props: ComponentProps<typeof Base.SidebarFolderTrigger>) {
  return (
    <Base.SidebarFolderTrigger
      {...props}
      className={cn(itemVariants(), "[&>[data-icon]]:size-3.5")}
    />
  );
}

function SidebarFolderLink({
  active,
  className,
  children,
  ...props
}: ComponentProps<typeof Base.SidebarFolderLink>) {
  const depth = Base.useFolderDepth();

  return (
    <Base.SidebarFolderLink
      active={active}
      className={cn(itemVariants({ active }), "[&>[data-icon]]:size-3.5", className)}
      {...props}
    >
      {active && depth > 1 && activeLine}
      {children}
    </Base.SidebarFolderLink>
  );
}

function SidebarFolderContent({
  children,
  ...props
}: ComponentProps<typeof Base.SidebarFolderContent>) {
  return (
    <Base.SidebarFolderContent {...props} className="relative flex flex-col ms-3 ps-1">
      <span className="absolute start-0 inset-y-1 w-px bg-fd-border" />
      {children}
    </Base.SidebarFolderContent>
  );
}

const sidebarPageTreeComponents = {
  SidebarFolder: Base.SidebarFolder,
  SidebarFolderContent,
  SidebarFolderLink,
  SidebarFolderTrigger,
  SidebarItem,
  SidebarSeparator,
};

const sidebarLinkItemComponents = {
  SidebarFolder: Base.SidebarFolder,
  SidebarFolderContent,
  SidebarFolderLink,
  SidebarFolderTrigger,
  SidebarItem,
};
