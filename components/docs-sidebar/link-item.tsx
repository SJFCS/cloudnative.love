"use client";
import { usePathname } from "fumadocs-core/framework";
import { isLinkItemActive, type LinkItemType } from "fumadocs-ui/layouts/shared";
import type { HTMLAttributes } from "react";
import type * as Base from "./base";

export type InternalComponents = Pick<
  typeof Base,
  | "SidebarFolder"
  | "SidebarFolderLink"
  | "SidebarFolderContent"
  | "SidebarFolderTrigger"
  | "SidebarItem"
>;

const generatedKeys = new WeakMap<object, string>();
let nextGeneratedKey = 0;

export function getLinkItemKey(item: LinkItemType): string {
  if ("url" in item && item.url) return item.url;

  let key = generatedKeys.get(item);
  if (!key) {
    key = `link-item-${++nextGeneratedKey}`;
    generatedKeys.set(item, key);
  }
  return key;
}

/**
 * Render sidebar items from page tree
 */
export function SidebarLinkItem({
  item,
  components,
  ...props
}: HTMLAttributes<HTMLElement> & {
  item: Exclude<LinkItemType, { type: "icon" }>;
  components: InternalComponents;
}) {
  const pathname = usePathname();
  const active = isLinkItemActive(item, pathname);
  const {
    SidebarFolder,
    SidebarFolderContent,
    SidebarFolderLink,
    SidebarFolderTrigger,
    SidebarItem,
  } = components;

  if (item.type === "custom") return <div {...props}>{item.children}</div>;

  if (item.type === "menu")
    return (
      <SidebarFolder {...props}>
        {item.url ? (
          <SidebarFolderLink href={item.url} active={active} external={item.external}>
            {item.icon}
            {item.text}
          </SidebarFolderLink>
        ) : (
          <SidebarFolderTrigger>
            {item.icon}
            {item.text}
          </SidebarFolderTrigger>
        )}
        <SidebarFolderContent>
          {item.items.map((child) => (
            <SidebarLinkItem key={getLinkItemKey(child)} components={components} item={child} />
          ))}
        </SidebarFolderContent>
      </SidebarFolder>
    );

  return (
    <SidebarItem
      href={item.url}
      icon={item.icon}
      external={item.external}
      active={active}
      {...props}
    >
      {item.text}
    </SidebarItem>
  );
}
