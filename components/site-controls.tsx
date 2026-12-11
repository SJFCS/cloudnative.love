"use client";

import { Menu } from "@base-ui/react/menu";
import { usePathname } from "fumadocs-core/framework";
import Link from "fumadocs-core/link";
import { useI18n } from "fumadocs-ui/contexts/i18n";
import { EllipsisIcon, ExternalLinkIcon } from "lucide-react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { type ComponentProps, type MouseEvent, useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { i18n } from "@/lib/i18n";
import { LanguageSwitchRoot } from "./language-switch";
import { useSiteConfig } from "./site-config-provider";
import { ThemeCycleButton } from "./theme-cycle-button";

let lastActiveSection: "docs" | "blog" | null = null;

type SiteSection = "docs" | "blog";

interface SectionLocation {
  href: string;
  scrollY: number;
}

const sectionMemoryKey = "cloudnative-love:section-memory";
const sectionRestoreKey = "cloudnative-love:section-restore";

function sectionKey(section: SiteSection) {
  return section;
}

function localizeHref(href: string, locale: string) {
  const url = new URL(href, "http://localhost");
  let pathname = url.pathname;

  for (const language of i18n.languages) {
    if (language === i18n.defaultLanguage) continue;

    const prefix = `/${language}`;
    if (pathname === prefix) {
      pathname = "/";
      break;
    }
    if (pathname.startsWith(`${prefix}/`)) {
      pathname = pathname.slice(prefix.length);
      break;
    }
  }

  const localizedPathname =
    locale === i18n.defaultLanguage
      ? pathname
      : pathname === "/"
        ? `/${locale}`
        : `/${locale}${pathname}`;

  return `${localizedPathname}${url.search}${url.hash}`;
}

function readSectionMemory(): Record<string, SectionLocation> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(sectionMemoryKey) ?? "{}");
    return typeof value === "object" && value !== null
      ? (value as Record<string, SectionLocation>)
      : {};
  } catch {
    return {};
  }
}

function readSectionLocation(section: SiteSection, locale: string): SectionLocation | null {
  const location = readSectionMemory()[sectionKey(section)];
  if (
    typeof location?.href !== "string" ||
    typeof location.scrollY !== "number" ||
    !Number.isFinite(location.scrollY)
  ) {
    return null;
  }

  return {
    href: localizeHref(location.href, locale),
    scrollY: Math.max(0, location.scrollY),
  };
}

function writeSectionLocation(section: SiteSection, location: SectionLocation) {
  try {
    sessionStorage.setItem(
      sectionMemoryKey,
      JSON.stringify({
        ...readSectionMemory(),
        [sectionKey(section)]: location,
      }),
    );
  } catch {
    // Navigation still works when storage is unavailable.
  }
}

function currentLocation(): SectionLocation {
  return {
    href: `${window.location.pathname}${window.location.search}${window.location.hash}`,
    scrollY: window.scrollY,
  };
}

function readPendingRestore(): SectionLocation | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(sectionRestoreKey) ?? "null");
    if (typeof value !== "object" || value === null) return null;

    const location = value as Partial<SectionLocation>;
    if (
      typeof location.href !== "string" ||
      typeof location.scrollY !== "number" ||
      !Number.isFinite(location.scrollY)
    ) {
      return null;
    }

    return {
      href: location.href,
      scrollY: Math.max(0, location.scrollY),
    };
  } catch {
    return null;
  }
}

function writePendingRestore(location: SectionLocation) {
  try {
    sessionStorage.setItem(sectionRestoreKey, JSON.stringify(location));
  } catch {
    // Navigation still works when storage is unavailable.
  }
}

function clearPendingRestore() {
  try {
    sessionStorage.removeItem(sectionRestoreKey);
  } catch {
    // Ignore unavailable storage.
  }
}

export interface SiteMenuLink {
  label: string | { zh: string; en: string };
  href: string;
  external?: boolean;
}

export const siteMenuLinks: SiteMenuLink[] = [];

const menuPopupClass =
  "flex w-56 flex-col gap-0.5 rounded-xl border bg-fd-popover p-1 text-sm text-fd-popover-foreground shadow-lg outline-hidden origin-(--transform-origin) transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-97 data-ending-style:duration-100 motion-reduce:transition-none";

const menuItemClass =
  "flex min-h-9 w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-start outline-hidden transition-colors duration-100 data-highlighted:bg-fd-accent data-highlighted:text-fd-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0";

export function SiteSectionSwitch({ className }: { className?: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale } = useI18n();
  const currentLocale = locale ?? i18n.defaultLanguage;
  const localePrefix = currentLocale === i18n.defaultLanguage ? "" : `/${currentLocale}`;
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
  const [sectionHrefs, setSectionHrefs] = useState({ docs: docsUrl, blog: blogUrl });
  const copy =
    currentLocale === "zh"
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

  useEffect(() => {
    setSectionHrefs({
      docs: readSectionLocation("docs", currentLocale)?.href ?? docsUrl,
      blog: readSectionLocation("blog", currentLocale)?.href ?? blogUrl,
    });
  }, [currentLocale, docsUrl, blogUrl]);

  useEffect(() => {
    const pending = readPendingRestore();
    if (!pending) return;
    const pendingLocation = pending;

    const target = new URL(pendingLocation.href, window.location.origin);
    if (
      target.origin !== window.location.origin ||
      target.pathname !== pathname ||
      target.search !== window.location.search
    ) {
      return;
    }

    let frame = 0;
    let attempts = 0;
    let cancelled = false;

    function restore() {
      if (cancelled) return;

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (maxScroll < pendingLocation.scrollY && attempts < 120) {
        attempts += 1;
        frame = requestAnimationFrame(restore);
        return;
      }

      window.scrollTo(0, Math.min(pendingLocation.scrollY, maxScroll));
      clearPendingRestore();
    }

    frame = requestAnimationFrame(restore);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [pathname]);

  function goToSectionRoot(event: MouseEvent<HTMLAnchorElement>, section: SiteSection) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    event.preventDefault();
    const href = section === "docs" ? docsUrl : blogUrl;
    const target = { href, scrollY: 0 };

    writeSectionLocation(section, target);
    writePendingRestore(target);

    if (pathname === href && !window.location.search && !window.location.hash) {
      window.scrollTo(0, 0);
      clearPendingRestore();
      return;
    }

    router.push(href, {
      scroll: false,
      transitionTypes: [section === "docs" ? "to-docs" : "to-blog"],
    });
  }

  function switchSection(event: MouseEvent<HTMLAnchorElement>, section: SiteSection) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    event.preventDefault();
    if (activeSection) {
      writeSectionLocation(activeSection, currentLocation());
    }

    const remembered = readSectionLocation(section, currentLocale);
    const target = remembered ?? {
      href: section === "docs" ? docsUrl : blogUrl,
      scrollY: 0,
    };

    writePendingRestore(target);
    router.push(target.href, {
      scroll: false,
      transitionTypes: [section === "docs" ? "to-docs" : "to-blog"],
    });
  }

  return (
    <nav
      aria-label={copy.label}
      className={cn(
        "relative inline-grid h-8 w-[5.75rem] shrink-0 grid-cols-2 items-center overflow-hidden rounded-full border bg-fd-secondary/60 p-0.5 text-[0.6875rem] font-semibold tracking-wide text-fd-muted-foreground shadow-inner",
        className,
      )}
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
      <NextLink
        href={docsActive ? docsUrl : sectionHrefs.docs}
        scroll={false}
        transitionTypes={["to-docs"]}
        aria-current={docsActive ? "page" : undefined}
        onClick={
          docsActive
            ? (event) => {
                goToSectionRoot(event, "docs");
              }
            : (event) => {
                switchSection(event, "docs");
              }
        }
        className={cn(
          "relative z-10 flex h-full items-center justify-center transition-colors duration-200 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring",
          docsActive ? "text-fd-primary-foreground" : "hover:text-fd-accent-foreground",
        )}
      >
        {copy.docs}
      </NextLink>
      <NextLink
        href={blogActive ? blogUrl : sectionHrefs.blog}
        scroll={false}
        transitionTypes={["to-blog"]}
        aria-current={blogActive ? "page" : undefined}
        onClick={
          blogActive
            ? (event) => {
                goToSectionRoot(event, "blog");
              }
            : (event) => {
                switchSection(event, "blog");
              }
        }
        className={cn(
          "relative z-10 flex h-full items-center justify-center transition-colors duration-200 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring",
          blogActive ? "text-fd-primary-foreground" : "hover:text-fd-accent-foreground",
        )}
      >
        {copy.blog}
      </NextLink>
    </nav>
  );
}

function GitHubIcon(props: ComponentProps<"svg">) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

function GitHubLink() {
  const { locale } = useI18n();
  const { githubUrl } = useSiteConfig();
  const label = locale === "zh" ? "GitHub 仓库" : "GitHub repository";

  return (
    <Link
      href={githubUrl}
      external
      aria-label={label}
      title={label}
      className={cn(
        buttonVariants({ variant: "ghost", size: "icon-sm" }),
        "text-fd-muted-foreground",
      )}
    >
      <GitHubIcon />
    </Link>
  );
}

function SiteMoreMenu() {
  const { locale } = useI18n();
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
            {siteMenuLinks.length > 0 ? (
              siteMenuLinks.map((item) => (
                <Menu.LinkItem
                  key={item.href}
                  closeOnClick
                  render={<Link href={item.href} external={item.external} />}
                  className={menuItemClass}
                >
                  <span className="flex-1">
                    {typeof item.label === "string"
                      ? item.label
                      : item.label[locale === "zh" ? "zh" : "en"]}
                  </span>
                  {item.external && <ExternalLinkIcon className="text-fd-muted-foreground" />}
                </Menu.LinkItem>
              ))
            ) : (
              <p className="px-2.5 py-3 text-fd-muted-foreground">{copy.empty}</p>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function SiteControls({ className }: { className?: string }) {
  return (
    <div data-site-actions="" className={cn("inline-flex items-center gap-1", className)}>
      <SiteSectionSwitch className="max-md:hidden" />
      <ThemeCycleButton />
      <LanguageSwitchRoot className="size-7.5 p-1.5 text-fd-muted-foreground" />
      <GitHubLink />
      <SiteMoreMenu />
    </div>
  );
}
