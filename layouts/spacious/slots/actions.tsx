"use client";
import { Menu } from "@base-ui/react/menu";
import { useTranslations } from "@fuma-translate/react";
import Link from "fumadocs-core/link";
import { useI18n } from "fumadocs-ui/contexts/i18n";
import { LinkItem } from "fumadocs-ui/layouts/shared";
import {
  ArrowUpRightIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  EllipsisIcon,
  MessageCircleIcon,
} from "lucide-react";
import type { ComponentProps } from "react";
import {
  LANGUAGE_DROPDOWN_THRESHOLD,
  LanguageSwitchIcon,
} from "../../../components/language-switch";
import { buttonVariants } from "../../../components/ui/button";
import { cn } from "../../../lib/cn";
import { useSpaciousLayout } from "../context";

const popupClass =
  "flex flex-col max-h-(--available-height) overflow-y-auto rounded-xl border bg-fd-popover text-sm text-fd-popover-foreground shadow-lg outline-hidden origin-(--transform-origin) transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-97 data-ending-style:duration-100 motion-reduce:transition-none";

const itemClass =
  "flex w-full min-h-9 items-center gap-3 rounded-lg px-2.5 py-1.5 text-start outline-hidden transition-colors duration-100 data-highlighted:bg-fd-accent data-highlighted:text-fd-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0";

function IconLinks({ className }: { className?: string }) {
  const { menuItems } = useSpaciousLayout();

  return menuItems.map(
    (item) =>
      item.type === "icon" && (
        <LinkItem
          key={item.url}
          item={item}
          aria-label={item.label}
          className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), className)}
        >
          {item.icon}
        </LinkItem>
      ),
  );
}

/** AI chat, language switcher and icon links move into the options menu on smaller viewports */
export function HeaderActions({ className, ...props }: ComponentProps<"div">) {
  const {
    slots,
    props: { aiChat },
  } = useSpaciousLayout();
  const t = useTranslations({ note: "AI chat button" });

  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 items-center gap-0.5 rounded-lg bg-fd-background",
        className,
      )}
      {...props}
    >
      {aiChat && !aiChat.open && (
        <button
          type="button"
          className={cn(
            buttonVariants({ variant: "ghost" }),
            "h-7.5 gap-1.5 px-2 text-fd-muted-foreground max-lg:hidden",
          )}
          onClick={() => aiChat.onOpenChange(true)}
        >
          <MessageCircleIcon className="size-4" />
          {t("Ask AI")}
        </button>
      )}
      {slots.themeSwitch && <slots.themeSwitch className="min-w-0 flex-1" />}
      {slots.languageSelect && (
        <slots.languageSelect.root className="size-7.5 p-1.5 text-fd-muted-foreground max-lg:hidden" />
      )}
      <IconLinks className="text-fd-muted-foreground max-lg:hidden" />
      <OptionsMenu />
    </div>
  );
}
function OptionsMenu() {
  const {
    props: { aiChat },
    slots,
    menuItems,
  } = useSpaciousLayout();
  const t = useTranslations();
  const iconLinks = menuItems.filter((item) => item.type === "icon");
  if (!aiChat && !slots.languageSelect && iconLinks.length === 0) return;

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={t("Options", { note: "aria-label" })}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon-sm" }),
          "text-fd-muted-foreground data-popup-open:bg-fd-accent data-popup-open:text-fd-accent-foreground",
          "lg:hidden",
        )}
      >
        <EllipsisIcon />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={8} positionMethod="fixed" className="z-50">
          <Menu.Popup className={cn(popupClass, "w-64 *:not-first:border-t")}>
            {aiChat && (
              <div className="flex flex-col p-1">
                <Menu.Item
                  className={cn(itemClass, "lg:hidden")}
                  onClick={() => aiChat.onOpenChange(!aiChat.open)}
                >
                  <MessageCircleIcon className="text-fd-muted-foreground" />
                  {t("Ask AI", { note: "AI chat button" })}
                </Menu.Item>
              </div>
            )}
            {slots.languageSelect && <Languages className="lg:hidden" />}
            {iconLinks.length > 0 && (
              <div className="flex flex-col p-1 lg:hidden">
                {iconLinks.map((item) => (
                  <Menu.LinkItem
                    key={item.url}
                    closeOnClick
                    render={<Link href={item.url} external={item.external} />}
                    className={itemClass}
                  >
                    <span className="flex items-center justify-center size-4">{item.icon}</span>
                    <span className="flex-1">{item.text}</span>
                    {item.external && <ArrowUpRightIcon className="text-fd-muted-foreground" />}
                  </Menu.LinkItem>
                ))}
              </div>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function Languages({ className }: { className?: string }) {
  const { locale, locales = [], onChange } = useI18n();
  const t = useTranslations({ note: "language switcher" });

  if (locales.length <= LANGUAGE_DROPDOWN_THRESHOLD) {
    const currentIndex = locales.findIndex((item) => item.locale === locale);
    const nextLocale = locales[(currentIndex + 1) % locales.length];
    const label =
      locale === "zh"
        ? `切换至 ${nextLocale?.name ?? "其他语言"}`
        : `Switch to ${nextLocale?.name ?? "another language"}`;

    return (
      <div className={cn("p-1", className)}>
        <Menu.Item
          closeOnClick
          aria-label={label}
          className={itemClass}
          onClick={() => {
            if (nextLocale && nextLocale.locale !== locale) onChange?.(nextLocale.locale);
          }}
        >
          <LanguageSwitchIcon className="text-fd-muted-foreground" />
          <span className="flex-1 whitespace-nowrap">{t("Language")}</span>
          <span className="truncate text-fd-muted-foreground">{nextLocale?.name}</span>
        </Menu.Item>
      </div>
    );
  }

  return (
    <div className={cn("p-1", className)}>
      <Menu.SubmenuRoot>
        <Menu.SubmenuTrigger className={cn(itemClass, "data-popup-open:bg-fd-accent")}>
          <LanguageSwitchIcon className="text-fd-muted-foreground" />
          <span className="flex-1 whitespace-nowrap">{t("Language")}</span>
          <span className="truncate text-fd-muted-foreground">
            {locales.find((item) => item.locale === locale)?.name}
          </span>
          <ChevronsUpDownIcon className="size-3.5! text-fd-muted-foreground" />
        </Menu.SubmenuTrigger>
        <Menu.Portal>
          <Menu.Positioner sideOffset={8} alignOffset={-4} positionMethod="fixed" className="z-50">
            <Menu.Popup className={cn(popupClass, "min-w-44 p-1")}>
              <Menu.RadioGroup value={locale} onValueChange={(value) => onChange?.(value)}>
                {locales.map((item) => (
                  <Menu.RadioItem
                    key={item.locale}
                    value={item.locale}
                    closeOnClick
                    className={itemClass}
                  >
                    <span className="flex-1">{item.name}</span>
                    <Menu.RadioItemIndicator>
                      <CheckIcon className="text-fd-primary" />
                    </Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.SubmenuRoot>
    </div>
  );
}
