"use client";

import type Lenis from "lenis";
import { useEffect } from "react";
import { scheduleAfterLoadIdle } from "@/lib/deferred-load";
import {
  resolveScrollConfig,
  type ScrollSettings,
  subscribeScrollSettings,
} from "@/lib/smooth-scroll-settings";

export function SmoothScroll({ mode, value }: ScrollSettings) {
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
    };
  }, [mode, value]);

  return null;
}
