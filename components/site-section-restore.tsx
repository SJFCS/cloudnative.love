"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";
import { getSiteSectionChange } from "@/components/site-navigation";
import { normalizeSitePathname } from "@/lib/site-section";
import { clearPendingSectionRestore, readPendingSectionRestore } from "@/lib/site-section-storage";

export function SiteSectionRestoreGuard() {
  const pathname = usePathname();

  useLayoutEffect(() => {
    const pending = readPendingSectionRestore();
    if (!pending) return;

    const change = getSiteSectionChange();
    const target = new URL(pending.href, window.location.origin);
    if (
      !change ||
      change.id !== pending.navigationId ||
      target.origin !== window.location.origin ||
      normalizeSitePathname(target.pathname) !== normalizeSitePathname(pathname) ||
      target.search !== window.location.search
    ) {
      clearPendingSectionRestore();
      return;
    }

    const pendingRestore = pending;
    let cancelled = false;
    let frame = 0;
    let observer: ResizeObserver | undefined;

    function removeInputListeners() {
      window.removeEventListener("wheel", cancelRestore);
      window.removeEventListener("touchstart", cancelRestore);
      window.removeEventListener("keydown", cancelRestore);
      window.removeEventListener("pointerdown", cancelRestore);
    }

    function stopWaiting() {
      observer?.disconnect();
      window.cancelAnimationFrame(frame);
      removeInputListeners();
    }

    function cancelRestore() {
      if (cancelled) return;
      stopWaiting();
      clearPendingSectionRestore();
    }

    function restoreWhenReady() {
      if (cancelled) return;

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (maxScroll < pendingRestore.scrollY) return;

      window.scrollTo(0, Math.min(pendingRestore.scrollY, maxScroll));
      clearPendingSectionRestore();
      stopWaiting();
    }

    observer = new ResizeObserver(restoreWhenReady);
    observer.observe(document.documentElement);
    window.addEventListener("wheel", cancelRestore, { passive: true });
    window.addEventListener("touchstart", cancelRestore, { passive: true });
    window.addEventListener("keydown", cancelRestore);
    window.addEventListener("pointerdown", cancelRestore);
    frame = window.requestAnimationFrame(restoreWhenReady);
    restoreWhenReady();

    return () => {
      cancelled = true;
      stopWaiting();
    };
  }, [pathname]);

  return null;
}
