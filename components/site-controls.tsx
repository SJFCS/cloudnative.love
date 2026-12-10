"use client";

import { usePathname } from "fumadocs-core/framework";
import Link from "fumadocs-core/link";
import { useI18n } from "fumadocs-ui/contexts/i18n";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { i18n } from "@/lib/i18n";
import { ThemeCycleButton } from "./theme-cycle-button";

let lastActiveSection: "docs" | "blog" | null = null;

function SiteSectionSwitch() {
  const pathname = usePathname();
  const { locale } = useI18n();
  const localePrefix = locale === i18n.defaultLanguage ? "" : `/${locale}`;
  const docsUrl = `${localePrefix}/docs`;
  const blogUrl = `${localePrefix}/blog`;
  const docsActive = pathname === docsUrl || pathname.startsWith(`${docsUrl}/`);
  const blogActive = pathname === blogUrl || pathname.startsWith(`${blogUrl}/`);
  const hasSelection = docsActive || blogActive;
  const activeSection = docsActive ? "docs" : blogActive ? "blog" : null;
  const [flowFrom] = useState<"docs" | "blog" | null>(() =>
    activeSection && lastActiveSection && lastActiveSection !== activeSection
      ? lastActiveSection
      : null,
  );
  const copy =
    locale === "zh"
      ? { docs: "文档", blog: "博客", label: "切换文档与博客" }
      : { docs: "Docs", blog: "Blog", label: "Switch between docs and blog" };
  const flow =
    activeSection === "docs" && flowFrom === "blog"
      ? "from-blog"
      : activeSection === "blog" && flowFrom === "docs"
        ? "from-docs"
        : undefined;

  useEffect(() => {
    if (activeSection) lastActiveSection = activeSection;
  }, [activeSection]);

  return (
    <nav
      aria-label={copy.label}
      className="relative inline-grid h-8 w-[5.75rem] shrink-0 grid-cols-2 items-center overflow-hidden rounded-full border bg-fd-secondary/60 p-0.5 text-[0.6875rem] font-semibold tracking-wide text-fd-muted-foreground shadow-inner"
    >
      {hasSelection && (
        <span
          aria-hidden
          data-flow={flow}
          className={cn(
            "site-switch-indicator pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-0.125rem)] -skew-x-6 overflow-hidden rounded-full bg-linear-to-r from-fd-primary to-fd-primary/75 shadow-[0_0_12px_var(--color-fd-primary)] transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            blogActive && "translate-x-full",
          )}
        />
      )}
      {!hasSelection && (
        <span
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-px -translate-x-1/2 -translate-y-1/2 -skew-x-6 bg-fd-border"
        />
      )}
      <Link
        href={docsUrl}
        aria-current={docsActive ? "page" : undefined}
        className={cn(
          "relative z-10 flex h-full items-center justify-center transition-colors duration-200 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring",
          docsActive ? "text-fd-primary-foreground" : "hover:text-fd-accent-foreground",
        )}
      >
        {copy.docs}
      </Link>
      <Link
        href={blogUrl}
        aria-current={blogActive ? "page" : undefined}
        className={cn(
          "relative z-10 flex h-full items-center justify-center transition-colors duration-200 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring",
          blogActive ? "text-fd-primary-foreground" : "hover:text-fd-accent-foreground",
        )}
      >
        {copy.blog}
      </Link>
    </nav>
  );
}

export function SiteControls({ className }: { className?: string }) {
  return (
    <div className={cn("inline-flex items-center gap-1", className)}>
      <SiteSectionSwitch />
      <ThemeCycleButton />
    </div>
  );
}
