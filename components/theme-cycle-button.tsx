"use client";

import { useTranslations } from "@fuma-translate/react";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";

const themes = [
  ["light", SunIcon],
  ["dark", MoonIcon],
  ["system", MonitorIcon],
] as const;

const subscribe = () => () => {};

export function ThemeCycleButton({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const t = useTranslations({ note: "theme switcher" });
  const labels = {
    light: t("Light", { note: "aria-label" }),
    dark: t("Dark", { note: "aria-label" }),
    system: t("System", { note: "aria-label" }),
  };

  const found = mounted ? themes.findIndex(([key]) => key === theme) : -1;
  const index = found === -1 ? 2 : found;
  const [currentTheme] = themes[index];
  const themeOrderHint = themes.map(([key]) => labels[key]).join(" → ");

  useEffect(() => {
    if (!mounted) return;

    document.documentElement.dataset.themeChoice = currentTheme;
  }, [currentTheme, mounted]);

  function applyTheme(nextTheme: (typeof themes)[number][0]) {
    document.documentElement.dataset.themeChoice = nextTheme;

    if (document.startViewTransition) {
      document.startViewTransition(() => flushSync(() => setTheme(nextTheme)));
      return;
    }

    setTheme(nextTheme);
  }

  return (
    <button
      type="button"
      aria-label={
        mounted
          ? `${t("Toggle Theme", { note: "aria-label" })} (${labels[currentTheme]})`
          : t("Toggle Theme", { note: "aria-label" })
      }
      title={themeOrderHint}
      className={cn(
        buttonVariants({ variant: "ghost", size: "icon-sm" }),
        "text-fd-muted-foreground",
        className,
      )}
      onClick={() => {
        const nextTheme = themes[(index + 1) % themes.length][0];
        applyTheme(nextTheme);
      }}
    >
      {themes.map(([key, ThemeIcon]) => (
        <span key={key} className={`theme-cycle-icon theme-cycle-icon-${key}`}>
          <ThemeIcon />
        </span>
      ))}
    </button>
  );
}

export function HomeThemeCycleButton() {
  return <ThemeCycleButton className="text-fd-foreground" />;
}
