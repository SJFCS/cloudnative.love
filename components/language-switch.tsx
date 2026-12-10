"use client";

import { useI18n } from "fumadocs-ui/contexts/i18n";
import {
  LanguageSelect,
  type LanguageSelectProps,
  type LanguageSelectTextProps,
} from "fumadocs-ui/layouts/shared/slots/language-select";
import type { ComponentProps, MouseEvent } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { i18n } from "@/lib/i18n";

export const LANGUAGE_DROPDOWN_THRESHOLD = 2;

export function LanguageSwitchIcon({ className, ...props }: ComponentProps<"span">) {
  const { locale } = useI18n();
  const languageLabel = (locale ?? i18n.defaultLanguage).toUpperCase();

  return (
    <span
      aria-hidden="true"
      {...props}
      className={cn(
        "inline-flex size-4.5 shrink-0 items-center justify-center rounded-[3px] border border-fd-foreground/25 text-[0.5rem] leading-none tracking-[-0.02em]",
        className,
        "font-bold text-fd-foreground",
      )}
    >
      {languageLabel}
    </span>
  );
}

export function LanguageSwitchRoot({
  className,
  variant = "ghost",
  children: _children,
  onClick,
  ...props
}: LanguageSelectProps) {
  const { locales = [], locale, onChange } = useI18n();

  if (locales.length > LANGUAGE_DROPDOWN_THRESHOLD) {
    return (
      <LanguageSelect {...props} className={cn("cursor-pointer", className)} variant={variant}>
        <LanguageSwitchIcon />
      </LanguageSelect>
    );
  }

  const currentIndex = locales.findIndex((item) => item.locale === locale);
  const nextLocale = locales[(currentIndex + 1) % locales.length];
  const label =
    locale === "zh"
      ? `切换至 ${nextLocale?.name ?? "其他语言"}`
      : `Switch to ${nextLocale?.name ?? "another language"}`;

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    onClick?.(event);
    if (event.defaultPrevented || !nextLocale || nextLocale.locale === locale) return;
    onChange?.(nextLocale.locale);
  }

  return (
    <button
      type="button"
      {...props}
      aria-label={props["aria-label"] ?? label}
      title={props.title ?? label}
      className={cn(buttonVariants({ variant }), "cursor-pointer p-1.5", className)}
      onClick={handleClick}
    >
      <LanguageSwitchIcon />
    </button>
  );
}

export function LanguageSwitchText({ className, ...props }: LanguageSelectTextProps) {
  const { locales = [], locale } = useI18n();
  const text = locales.find((item) => item.locale === locale)?.name;

  return (
    <span lang={locale} className={className} {...props}>
      {text}
    </span>
  );
}
