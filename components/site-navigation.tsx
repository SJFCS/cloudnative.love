"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { setSiteViewTransitionsSuspended } from "@/components/site-view-transition";
import { SITE_MOBILE_MEDIA_QUERY } from "@/lib/site-breakpoints";
import { scrollSiteTo } from "@/lib/site-scroll";
import {
  getSiteLocale,
  getSiteSection,
  getSiteSectionTransition,
  normalizeSitePathname,
  type SiteSection,
} from "@/lib/site-section";
import {
  clearPendingSectionRestore,
  getCurrentSectionLocation,
  readSectionLocation,
  type SiteSectionLocation,
  writePendingSectionRestore,
  writeSectionLocation,
} from "@/lib/site-section-storage";

export interface SiteSectionChange {
  id: number;
  from: SiteSection;
  to: SiteSection;
  toPath: string;
}

interface SiteNavigateOptions {
  scroll?: boolean;
  restore?: SiteSectionLocation;
}

let nextChangeId = 0;
let currentChange: SiteSectionChange | null = null;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function announceSectionChange(from: SiteSection, to: SiteSection, toPath: string) {
  currentChange = { id: ++nextChangeId, from, to, toPath };
  emitChange();
  return currentChange;
}

export function getSiteSectionChange() {
  return currentChange;
}

export function clearSiteSectionChange(id?: number) {
  if (!currentChange || (id !== undefined && currentChange.id !== id)) return;
  currentChange = null;
  emitChange();
}

export function useSiteSectionChange() {
  return useSyncExternalStore(
    subscribe,
    () => currentChange,
    () => null,
  );
}

export function useSiteNavigate() {
  const router = useRouter();

  return useCallback(
    (href: string, { scroll = true, restore }: SiteNavigateOptions = {}) => {
      const target = new URL(href, window.location.href);
      const from = getSiteSection(window.location.pathname);
      const to = getSiteSection(target.pathname);
      const crossSection = from !== to;
      const mobile = window.matchMedia(SITE_MOBILE_MEDIA_QUERY).matches;
      const instant = crossSection && mobile;
      const suppressDocumentTransition = !crossSection || instant;

      if (crossSection) {
        writeSectionLocation(
          getSiteLocale(window.location.pathname),
          from,
          getCurrentSectionLocation(),
        );
        const remembered =
          to === "home" && !target.hash
            ? readSectionLocation("home", getSiteLocale(target.pathname))
            : null;
        const change = announceSectionChange(from, to, normalizeSitePathname(target.pathname));
        const restoreTarget = restore ?? remembered;
        if (restoreTarget) writePendingSectionRestore(restoreTarget, change.id);
      } else {
        clearSiteSectionChange();
      }

      flushSync(() => setSiteViewTransitionsSuspended(suppressDocumentTransition));
      router.push(`${target.pathname}${target.search}${target.hash}`, {
        scroll,
        ...(crossSection && !instant ? { transitionTypes: [getSiteSectionTransition(to)] } : {}),
      });
    },
    [router],
  );
}

export function SiteNavigationGuard() {
  const pathname = usePathname();
  const router = useRouter();
  const navigate = useSiteNavigate();
  const currentPathnameRef = useRef(pathname);
  currentPathnameRef.current = pathname;

  useEffect(() => {
    setSiteViewTransitionsSuspended(false);

    const change = getSiteSectionChange();
    if (!change) return;
    if (normalizeSitePathname(pathname) !== change.toPath) {
      clearSiteSectionChange(change.id);
      return;
    }

    const frame = window.requestAnimationFrame(() => clearSiteSectionChange(change.id));
    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);

  useEffect(() => {
    const section = getSiteSection(pathname);
    if (section === "home") return;

    writeSectionLocation(getSiteLocale(pathname), section, getCurrentSectionLocation());
  }, [pathname]);

  useEffect(() => {
    function handlePopState(event: PopStateEvent) {
      if (event.state?.__NA !== true) return;

      const sourcePath = currentPathnameRef.current;
      const targetPath = window.location.pathname;
      const from = getSiteSection(sourcePath);
      const to = getSiteSection(targetPath);
      if (from === to) return;
      if (window.matchMedia(SITE_MOBILE_MEDIA_QUERY).matches) return;

      event.stopImmediatePropagation();

      const destination = `${targetPath}${window.location.search}${window.location.hash}`;
      const transition = getSiteSectionTransition(to);
      clearPendingSectionRestore();
      clearSiteSectionChange();
      flushSync(() => {
        setSiteViewTransitionsSuspended(false);
        announceSectionChange(from, to, normalizeSitePathname(targetPath));
      });

      try {
        router.replace(destination, {
          scroll: false,
          transitionTypes: [transition],
        });
      } catch {
        clearSiteSectionChange();
        setSiteViewTransitionsSuspended(false);
        router.replace(destination, { scroll: false });
      }
    }

    window.addEventListener("popstate", handlePopState, true);
    return () => window.removeEventListener("popstate", handlePopState, true);
  }, [router]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const anchor = event
        .composedPath()
        .find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement);
      if (
        !anchor?.href ||
        anchor.hasAttribute("data-site-managed") ||
        anchor.hasAttribute("download") ||
        (anchor.target && anchor.target !== "_self")
      ) {
        return;
      }

      const target = new URL(anchor.href);
      const current = new URL(window.location.href);
      if (target.origin !== current.origin) return;

      const from = getSiteSection(current.pathname);
      const to = getSiteSection(target.pathname);
      if (
        from === "home" &&
        to === "home" &&
        normalizeSitePathname(target.pathname) === normalizeSitePathname(current.pathname) &&
        !target.hash
      ) {
        event.preventDefault();
        clearSiteSectionChange();
        scrollSiteTo(0, "smooth");
        return;
      }

      if (target.pathname === current.pathname && target.search === current.search) return;

      if (from === to) {
        clearSiteSectionChange();
        return;
      }

      event.preventDefault();
      navigate(`${target.pathname}${target.search}${target.hash}`);
    }

    window.addEventListener("click", onClick, { capture: true });
    return () => window.removeEventListener("click", onClick, { capture: true });
  }, [navigate]);

  return null;
}
