"use client";

import type Lenis from "lenis";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { scheduleAfterLoadIdle } from "@/lib/deferred-load";
import {
  resolveScrollConfig,
  type ScrollSettings,
  subscribeScrollSettings,
} from "@/lib/smooth-scroll-settings";

export function SmoothScroll({ mode, value }: ScrollSettings) {
  const pathname = usePathname();
  const lenisConstructorRef = useRef<typeof Lenis | null>(null);

  useEffect(() => {
    let active = true;
    let loading = false;
    let lenisConstructor: typeof Lenis | null = null;
    let lenis: Lenis | null = null;
    let cancelScheduledLoad: (() => void) | undefined;
    let currentSettings: ScrollSettings = { mode, value };

    function canEnableSmoothScroll() {
      return (
        window.matchMedia("(any-hover: hover)").matches &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      );
    }

    function stopInertia(event: Event) {
      lenis?.reset();
      if (!lenisConstructor) return;

      for (const node of event.composedPath()) {
        if (node instanceof Element) lenisConstructor.get(node)?.reset();
      }
    }

    function applySettings(nextSettings: ScrollSettings) {
      currentSettings = nextSettings;
      lenis?.destroy();
      lenis = null;

      const config = resolveScrollConfig(nextSettings.mode, nextSettings.value);
      if (!config || !lenisConstructor) return;

      lenis = new lenisConstructor({
        autoRaf: true,
        gestureOrientation: "vertical",
        orientation: "vertical",
        smoothWheel: true,
        allowNestedScroll: "smooth",
        stopInertiaOnNavigate: true,
        ...config,
      });
    }

    async function loadLenis() {
      if (!active || loading || lenisConstructor) return;
      if (currentSettings.mode === "off" || !canEnableSmoothScroll()) return;

      loading = true;
      try {
        const [{ default: LoadedLenis }] = await Promise.all([
          import("lenis"),
          import("lenis/dist/lenis.css"),
        ]);
        if (!active) return;
        lenisConstructor = LoadedLenis;
        lenisConstructorRef.current = LoadedLenis;
        applySettings(currentSettings);
      } finally {
        loading = false;
      }
    }

    function scheduleLoad() {
      if (!active || loading || lenisConstructor || cancelScheduledLoad) return;
      if (currentSettings.mode === "off" || !canEnableSmoothScroll()) return;

      cancelScheduledLoad = scheduleAfterLoadIdle(() => {
        cancelScheduledLoad = undefined;
        void loadLenis();
      });
    }

    function handleSettings(nextSettings: ScrollSettings) {
      currentSettings = nextSettings;
      if (nextSettings.mode === "off") {
        cancelScheduledLoad?.();
        cancelScheduledLoad = undefined;
        applySettings(nextSettings);
        return;
      }

      if (lenisConstructor) applySettings(nextSettings);
      else scheduleLoad();
    }

    window.addEventListener("pointerdown", stopInertia, { capture: true, passive: true });
    window.addEventListener("click", stopInertia, { capture: true });
    const unsubscribe = subscribeScrollSettings(handleSettings);
    scheduleLoad();

    return () => {
      active = false;
      cancelScheduledLoad?.();
      window.removeEventListener("pointerdown", stopInertia, { capture: true });
      window.removeEventListener("click", stopInertia, { capture: true });
      unsubscribe();
      lenis?.destroy();
      if (lenisConstructorRef.current === lenisConstructor) {
        lenisConstructorRef.current = null;
      }
    };
  }, [mode, value]);

  useLayoutEffect(() => {
    const scrollContent = pathname ? document.querySelector("[data-site-scroll-content]") : null;
    const scrollContainer = scrollContent?.closest("[data-site-scroll]");
    if (!scrollContent || !(scrollContainer instanceof HTMLElement)) return;

    const refreshScrollLimit = () => {
      lenisConstructorRef.current?.get(scrollContainer)?.resize();
    };
    refreshScrollLimit();

    const observer = new ResizeObserver(refreshScrollLimit);
    observer.observe(scrollContent);

    return () => observer.disconnect();
  }, [pathname]);

  return null;
}
