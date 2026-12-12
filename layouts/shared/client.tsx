"use client";
import { useTranslations } from "@fuma-translate/react";
import { usePathname } from "fumadocs-core/framework";
import Link from "fumadocs-core/link";
import { useI18n } from "fumadocs-ui/contexts/i18n";
import {
  type AIChatOptions,
  type BaseLayoutProps,
  isLinkItemActive,
  type LinkItemType,
} from "fumadocs-ui/layouts/shared";
import { MessageCircleIcon } from "lucide-react";
import { type ComponentProps, createContext, type FC, type ReactNode, use, useState } from "react";
import { buttonVariants } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import {
  LanguageSelect,
  type LanguageSelectProps,
  LanguageSelectText,
  type LanguageSelectTextProps,
} from "./slots/language-select";
import {
  FullSearchTrigger,
  type FullSearchTriggerProps,
  SearchTrigger,
  type SearchTriggerProps,
} from "./slots/search-trigger";
import { ThemeSwitch, type ThemeSwitchProps } from "./slots/theme-switch";

export function LinkItem({
  ref,
  item,
  ...props
}: Omit<ComponentProps<"a">, "href"> & { item: Extract<LinkItemType, { url: string }> }) {
  const pathname = usePathname();
  const active = isLinkItemActive(item, pathname);

  return (
    <Link ref={ref} href={item.url} external={item.external} {...props} data-active={active}>
      {props.children}
    </Link>
  );
}

/**
 * The place of AI chat, docked by the layout on wide viewports, and floating on smaller ones.
 */
export function AIChatPanel({
  open,
  className,
  children,
}: {
  open: boolean;
  className?: string;
  children: ReactNode;
}) {
  // mount the chat once opened
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  return (
    <aside
      className={cn(
        "z-40 overflow-clip bg-fd-card text-fd-card-foreground layout:[--fd-ai-chat-width:min(--spacing(100),100vw---spacing(4))] transition-[width,margin,translate] duration-300 ease-in-out motion-reduce:transition-none max-xl:fixed max-xl:inset-y-2 max-xl:end-2 max-xl:w-(--fd-ai-chat-width) max-xl:rounded-2xl max-xl:border max-xl:shadow-xl",
        open
          ? "w-(--fd-ai-chat-width)"
          : // visible at once when opened, so it can take focus; hidden only after closing
            "invisible w-0 transition-[width,margin,translate,visibility] max-xl:translate-x-[calc(100%+--spacing(2))] rtl:max-xl:-translate-x-[calc(100%+--spacing(2))]",
        className,
      )}
    >
      {/* fixed width while resizing */}
      <div className="flex flex-col size-full xl:w-(--fd-ai-chat-width)">{mounted && children}</div>
    </aside>
  );
}

/** a floating button toggling the chat, for layouts without one of their own */
export function AIChatTrigger({ open, onOpenChange }: AIChatOptions) {
  const t = useTranslations({ note: "AI chat button" });

  return (
    <button
      type="button"
      aria-expanded={open}
      className={cn(
        buttonVariants({ variant: "secondary" }),
        "fixed inset-e-[calc(--spacing(4)+var(--removed-body-scroll-bar-size,0px))] bottom-4 z-20 gap-2 rounded-2xl text-fd-muted-foreground shadow-lg transition-[translate,opacity] motion-reduce:transition-none",
        open && "translate-y-10 opacity-0",
      )}
      inert={open}
      onClick={() => onOpenChange(!open)}
    >
      <MessageCircleIcon aria-hidden className="size-4.5" />
      {t("Ask AI")}
    </button>
  );
}

export interface BaseSlots {
  navTitle: FC<ComponentProps<"a">>;
  themeSwitch: FC<ThemeSwitchProps> | false;
  searchTrigger:
    | {
        sm: FC<SearchTriggerProps>;
        full: FC<FullSearchTriggerProps>;
      }
    | false;
  languageSelect:
    | {
        root: FC<LanguageSelectProps>;
        text: FC<LanguageSelectTextProps>;
      }
    | false;
}

export interface BaseSlotsProps<P extends BaseLayoutProps = BaseLayoutProps>
  extends Pick<P, "nav"> {
  themeSwitch: Omit<NonNullable<P["themeSwitch"]>, "enabled">;
  searchToggle: Omit<NonNullable<P["searchToggle"]>, "enabled">;
}

const BaseSlotsPropsContext = createContext<BaseSlotsProps | null>(null);

export function BaseSlotsPropsProvider({
  value,
  children,
}: {
  value: BaseSlotsProps;
  children: ReactNode;
}) {
  return <BaseSlotsPropsContext value={value}>{children}</BaseSlotsPropsContext>;
}

function useBaseSlotsProps(): BaseSlotsProps {
  const props = use(BaseSlotsPropsContext);
  if (!props) throw new Error("Missing BaseSlotsPropsContext.");
  return props;
}

export function InlineThemeSwitch(props: ThemeSwitchProps) {
  const { themeSwitch } = useBaseSlotsProps();
  if (themeSwitch.component) return themeSwitch.component;
  return <ThemeSwitch {...props} {...themeSwitch} />;
}

export function InlineSearchTrigger(props: SearchTriggerProps) {
  const { searchToggle } = useBaseSlotsProps();
  if (searchToggle.components?.sm) return searchToggle.components.sm;
  return <SearchTrigger {...props} {...searchToggle.sm} />;
}

export function InlineSearchTriggerFull(props: FullSearchTriggerProps) {
  const { searchToggle } = useBaseSlotsProps();
  if (searchToggle.components?.lg) return searchToggle.components.lg;
  return <FullSearchTrigger {...props} {...searchToggle.full} />;
}

export function InlineNavTitle({ href: defaultUrl = "/", ...props }: ComponentProps<"a">) {
  const { url = defaultUrl, title } = useBaseSlotsProps().nav ?? {};

  if (typeof title === "function") return title({ href: url, ...props });
  return (
    <Link href={url} {...props}>
      {title}
    </Link>
  );
}

export function useBaseSlots(options: BaseLayoutProps): {
  baseSlots: BaseSlots;
  baseProps: BaseSlotsProps;
} {
  const { locales = [] } = useI18n();
  const {
    nav,
    slots = {},
    i18n = locales.length > 1,
    searchToggle: { enabled: searchToggleEnabled = true, ...searchToggle } = {},
    themeSwitch: { enabled: themeSwitchEnabled = true, ...themeSwitch } = {},
  } = options;

  return {
    baseSlots: {
      navTitle: slots.navTitle ?? InlineNavTitle,
      themeSwitch: themeSwitchEnabled && (slots.themeSwitch ?? InlineThemeSwitch),
      languageSelect: i18n
        ? (slots.languageSelect ?? {
            root: LanguageSelect,
            text: LanguageSelectText,
          })
        : false,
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

export function SkipToContent() {
  const t = useTranslations({ note: "skip link" });

  return (
    <a
      href="#nd-page"
      className={cn(
        buttonVariants({ variant: "secondary" }),
        "fixed top-2 start-2 z-50 rounded-lg px-3 shadow-lg not-focus-visible:sr-only",
      )}
    >
      {t("Skip to Content")}
    </a>
  );
}
