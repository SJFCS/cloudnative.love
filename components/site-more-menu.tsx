"use client";

import { Menu } from "@base-ui/react/menu";
import Link from "fumadocs-core/link";
import { useI18n } from "fumadocs-ui/contexts/i18n";
import { EllipsisIcon, ExternalLinkIcon } from "lucide-react";
import { useSiteConfig } from "@/components/site-config-provider";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";

const menuPopupClass =
  "flex w-56 flex-col gap-0.5 rounded-xl border bg-fd-popover p-1 text-sm text-fd-popover-foreground shadow-lg outline-hidden origin-(--transform-origin) transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-97 data-ending-style:duration-100 motion-reduce:transition-none";

const menuItemClass =
  "flex min-h-9 w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-start outline-hidden transition-colors duration-100 data-highlighted:bg-fd-accent data-highlighted:text-fd-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0";

function isExternalHref(href: string) {
  return /^(?:(?:https?|mailto|tel):|\/\/)/i.test(href);
}

export function SiteMoreMenu() {
  const { locale } = useI18n();
  const { moreMenuLinks } = useSiteConfig();
  const copy =
    locale === "zh"
      ? { label: "更多入口", empty: "更多自定义入口将在这里出现" }
      : { label: "More links", empty: "Custom links will appear here" };

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={copy.label}
        title={copy.label}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon-sm" }),
          "text-fd-muted-foreground data-popup-open:bg-fd-accent data-popup-open:text-fd-accent-foreground",
        )}
      >
        <EllipsisIcon />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={8} positionMethod="fixed" className="z-50">
          <Menu.Popup className={menuPopupClass}>
            {moreMenuLinks.length > 0 ? (
              moreMenuLinks.map((item) => {
                const external = item.external ?? isExternalHref(item.href);

                return (
                  <Menu.LinkItem
                    key={item.href}
                    closeOnClick
                    render={<Link href={item.href} external={external} />}
                    className={menuItemClass}
                  >
                    {item.icon && (
                      <span className="grid size-4 shrink-0 place-items-center" aria-hidden="true">
                        <svg
                          className={`iconify iconify--${item.icon.prefix}`}
                          viewBox={item.icon.viewBox}
                          // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG is fetched from the trusted Iconify API
                          dangerouslySetInnerHTML={{ __html: item.icon.body }}
                        />
                      </span>
                    )}
                    <span className="flex-1">
                      {typeof item.label === "string"
                        ? item.label
                        : item.label[locale === "zh" ? "zh" : "en"]}
                    </span>
                    {external && <ExternalLinkIcon className="text-fd-muted-foreground" />}
                  </Menu.LinkItem>
                );
              })
            ) : (
              <p className="px-2.5 py-3 text-fd-muted-foreground">{copy.empty}</p>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
