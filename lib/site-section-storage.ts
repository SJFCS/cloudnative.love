import { getSiteScrollTop } from "@/lib/site-scroll";
import type { SiteSection } from "@/lib/site-section";

export interface SiteSectionLocation {
  href: string;
  scrollY: number;
}

export interface PendingSiteSectionRestore extends SiteSectionLocation {
  navigationId: number;
}

const sectionMemoryKey = "cloudnative-love:section-memory:v2";
const sectionRestoreKey = "cloudnative-love:section-restore:v2";
const sectionMemoryEvent = "cloudnative-love:section-memory-change";

function isSiteSectionLocation(value: unknown): value is SiteSectionLocation {
  if (typeof value !== "object" || value === null) return false;

  const location = value as Partial<SiteSectionLocation>;
  return (
    typeof location.href === "string" &&
    location.href.startsWith("/") &&
    typeof location.scrollY === "number" &&
    Number.isFinite(location.scrollY)
  );
}

function normalizeLocation(location: SiteSectionLocation): SiteSectionLocation {
  return {
    href: location.href,
    scrollY: Math.max(0, location.scrollY),
  };
}

function readSectionMemory(): Record<string, SiteSectionLocation> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(sectionMemoryKey) ?? "{}");
    if (typeof value !== "object" || value === null) return {};

    return Object.fromEntries(
      Object.entries(value).filter((entry): entry is [string, SiteSectionLocation] =>
        isSiteSectionLocation(entry[1]),
      ),
    );
  } catch {
    return {};
  }
}

export function readSectionLocation(
  section: SiteSection,
  locale: string,
): SiteSectionLocation | null {
  const location = readSectionMemory()[`${locale}:${section}`];
  return location ? normalizeLocation(location) : null;
}

export function writeSectionLocation(
  locale: string,
  section: SiteSection,
  location: SiteSectionLocation,
) {
  if (!isSiteSectionLocation(location)) return;

  try {
    sessionStorage.setItem(
      sectionMemoryKey,
      JSON.stringify({
        ...readSectionMemory(),
        [`${locale}:${section}`]: normalizeLocation(location),
      }),
    );
    window.dispatchEvent(new Event(sectionMemoryEvent));
  } catch {
    // Navigation still works when storage is unavailable.
  }
}

export function getCurrentSectionLocation(): SiteSectionLocation {
  return {
    href: `${window.location.pathname}${window.location.search}${window.location.hash}`,
    scrollY: getSiteScrollTop(),
  };
}

export function subscribeSectionMemory(listener: () => void) {
  window.addEventListener(sectionMemoryEvent, listener);
  return () => window.removeEventListener(sectionMemoryEvent, listener);
}

export function readPendingSectionRestore(): PendingSiteSectionRestore | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(sectionRestoreKey) ?? "null");
    if (!isSiteSectionLocation(value)) return null;

    const pending = value as Partial<PendingSiteSectionRestore>;
    if (!Number.isSafeInteger(pending.navigationId) || (pending.navigationId ?? 0) <= 0) {
      return null;
    }

    return {
      ...normalizeLocation(value),
      navigationId: pending.navigationId as number,
    };
  } catch {
    return null;
  }
}

export function writePendingSectionRestore(location: SiteSectionLocation, navigationId: number) {
  if (!isSiteSectionLocation(location) || !Number.isSafeInteger(navigationId)) return;

  try {
    sessionStorage.setItem(
      sectionRestoreKey,
      JSON.stringify({
        ...normalizeLocation(location),
        navigationId,
      } satisfies PendingSiteSectionRestore),
    );
  } catch {
    // Navigation still works when storage is unavailable.
  }
}

export function clearPendingSectionRestore() {
  try {
    sessionStorage.removeItem(sectionRestoreKey);
  } catch {
    // Ignore unavailable storage.
  }
}
