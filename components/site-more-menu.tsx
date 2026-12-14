"use client";

import { Menu } from "@base-ui/react/menu";
import Link from "fumadocs-core/link";
import { useI18n } from "fumadocs-ui/contexts/i18n";
import { ChevronDownIcon, EllipsisIcon, ExternalLinkIcon } from "lucide-react";
import { useState } from "react";
import { useSiteConfig } from "@/components/site-config-provider";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { SiteMenuIcon, SiteMenuLink } from "@/lib/site-menu";

const menuPopupClass =
  "flex max-h-(--available-height) w-64 flex-col gap-0.5 overflow-y-auto rounded-xl border bg-fd-popover p-1 text-sm text-fd-popover-foreground shadow-lg outline-hidden origin-(--transform-origin) transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-97 data-ending-style:duration-100 motion-reduce:transition-none";

const menuItemClass =
  "flex min-h-9 w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-start outline-hidden transition-colors duration-100 data-highlighted:bg-fd-accent data-highlighted:text-fd-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0";

const navItemClass =
  "inline-flex h-7.5 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm text-fd-muted-foreground outline-hidden transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:ring-2 focus-visible:ring-fd-ring [&_svg]:size-4 [&_svg]:shrink-0";

function MenuIcon({ icon }: { icon: SiteMenuIcon }) {
  return (
    <span className="grid size-4 shrink-0 place-items-center" aria-hidden="true">
      <svg
        className={`iconify iconify--${icon.prefix}`}
        viewBox={icon.viewBox}
        // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG is fetched from the trusted Iconify API
        dangerouslySetInnerHTML={{ __html: icon.body }}
      />
    </span>
  );
}

function MenuLabel({ item }: { item: SiteMenuLink }) {
  return (
    <>
      {item.icon && <MenuIcon icon={item.icon} />}
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.external && <ExternalLinkIcon className="text-fd-muted-foreground" />}
    </>
  );
}

function SiteMenuNode({
  item,
  depth,
  expandLabel,
  collapseLabel,
}: {
  item: SiteMenuLink;
  depth: number;
  expandLabel: string;
  collapseLabel: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasChildren = item.children.length > 0;
  const indent = depth > 0 ? { paddingInlineStart: `${depth * 12}px` } : undefined;
  const toggleLabel = expanded ? collapseLabel : expandLabel;
  const chevron = (
    <ChevronDownIcon
      className={cn(
        "text-fd-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
        expanded && "rotate-180",
      )}
    />
  );

  if (!hasChildren) {
    if (!item.href) return null;

    return (
      <div style={indent}>
        <Menu.LinkItem
          closeOnClick
          render={<Link href={item.href} external={item.external} prefetch={item.prefetch} />}
          className={menuItemClass}
        >
          <MenuLabel item={item} />
        </Menu.LinkItem>
      </div>
    );
  }

  if (!item.href) {
    return (
      <div style={indent}>
        <Menu.Item
          closeOnClick={false}
          aria-expanded={expanded}
          aria-label={toggleLabel}
          onClick={() => setExpanded((value) => !value)}
          className={menuItemClass}
        >
          <MenuLabel item={item} />
          {chevron}
        </Menu.Item>
        {expanded && (
          <SiteMenuTree
            links={item.children}
            depth={depth + 1}
            expandLabel={expandLabel}
            collapseLabel={collapseLabel}
          />
        )}
      </div>
    );
  }

  return (
    <div style={indent}>
      <div className="flex items-center gap-0.5">
        <Menu.LinkItem
          closeOnClick
          render={<Link href={item.href} external={item.external} prefetch={item.prefetch} />}
          className={cn(menuItemClass, "flex-1")}
        >
          <MenuLabel item={item} />
        </Menu.LinkItem>
        <Menu.Item
          closeOnClick={false}
          aria-expanded={expanded}
          aria-label={toggleLabel}
          title={toggleLabel}
          onClick={() => setExpanded((value) => !value)}
          className={cn(menuItemClass, "w-8 min-w-8 justify-center px-0")}
        >
          {chevron}
        </Menu.Item>
      </div>
      {expanded && (
        <SiteMenuTree
          links={item.children}
          depth={depth + 1}
          expandLabel={expandLabel}
          collapseLabel={collapseLabel}
        />
      )}
    </div>
  );
}

export function SiteMenuTree({
  links,
  depth = 0,
  expandLabel,
  collapseLabel,
}: {
  links: SiteMenuLink[];
  depth?: number;
  expandLabel: string;
  collapseLabel: string;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      {links.map((item) => (
        <SiteMenuNode
          key={item.id}
          item={item}
          depth={depth}
          expandLabel={expandLabel}
          collapseLabel={collapseLabel}
        />
      ))}
    </div>
  );
}

export function SiteNavItem({ item, measure = false }: { item: SiteMenuLink; measure?: boolean }) {
  const { locale } = useI18n();
  const copy =
    locale === "zh"
      ? { expand: "展开子项", collapse: "收起子项" }
      : { expand: "Expand children", collapse: "Collapse children" };
  const linkProps = {
    href: item.href ?? "#",
    external: item.external,
    prefetch: measure ? false : item.prefetch,
  };
  const content = (
    <>
      {item.icon && <MenuIcon icon={item.icon} />}
      <span className="max-w-44 truncate">{item.label}</span>
      {item.external && !measure && <ExternalLinkIcon className="text-fd-muted-foreground" />}
    </>
  );

  if (item.children.length === 0) {
    return (
      <Link {...linkProps} className={navItemClass}>
        {content}
      </Link>
    );
  }

  return (
    <Menu.Root>
      <div className="inline-flex shrink-0 items-center">
        {item.href ? (
          <Link {...linkProps} className={cn(navItemClass, "rounded-e-none pe-1")}>
            {content}
          </Link>
        ) : (
          <Menu.Trigger className={navItemClass}>
            {content}
            <ChevronDownIcon className="text-fd-muted-foreground" />
          </Menu.Trigger>
        )}
        {item.href && (
          <Menu.Trigger
            aria-label={copy.expand}
            title={copy.expand}
            className={cn(
              buttonVariants({ variant: "ghost", size: "icon-sm" }),
              "size-7.5 rounded-s-none p-1.5 text-fd-muted-foreground",
            )}
          >
            <ChevronDownIcon />
          </Menu.Trigger>
        )}
      </div>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={8} positionMethod="fixed" className="z-50">
          <Menu.Popup className={menuPopupClass}>
            <SiteMenuTree
              links={item.children}
              expandLabel={copy.expand}
              collapseLabel={copy.collapse}
            />
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function SiteMoreMenu({
  links,
  triggerClassName,
}: {
  links?: SiteMenuLink[];
  triggerClassName?: string;
}) {
  const { locale } = useI18n();
  const { moreMenuLinks } = useSiteConfig();
  const items = links ?? moreMenuLinks;
  const copy =
    locale === "zh"
      ? {
          label: "更多入口",
          empty: "更多自定义入口将在这里出现",
          expand: "展开子项",
          collapse: "收起子项",
        }
      : {
          label: "More links",
          empty: "Custom links will appear here",
          expand: "Expand children",
          collapse: "Collapse children",
        };

  if (items.length === 0) return null;

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={copy.label}
        title={copy.label}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon-sm" }),
          "text-fd-muted-foreground data-popup-open:bg-fd-accent data-popup-open:text-fd-accent-foreground",
          triggerClassName,
        )}
      >
        <EllipsisIcon />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={8} positionMethod="fixed" className="z-50">
          <Menu.Popup className={menuPopupClass}>
            {items.length > 0 ? (
              <SiteMenuTree links={items} expandLabel={copy.expand} collapseLabel={copy.collapse} />
            ) : (
              <p className="px-2.5 py-3 text-fd-muted-foreground">{copy.empty}</p>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
