"use client";

import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { useEffect } from "react";
import {
  resolveScrollConfig,
  type ScrollSettings,
  subscribeScrollSettings,
} from "@/lib/smooth-scroll-settings";

export function SmoothScroll({ mode, value }: ScrollSettings) {
  useEffect(() => {
    let lenis: Lenis | null = null;

    function stopInertia(event: Event) {
      lenis?.reset();
      for (const node of event.composedPath()) {
        if (node instanceof Element) Lenis.get(node)?.reset();
      }
    }

    function applySettings({ mode: nextMode, value: nextValue }: ScrollSettings) {
      lenis?.destroy();
      lenis = null;

      const config = resolveScrollConfig(nextMode, nextValue);
      if (!config) return;

      lenis = new Lenis({
        autoRaf: true,
        gestureOrientation: "vertical",
        orientation: "vertical",
        smoothWheel: true,
        allowNestedScroll: "smooth",
        stopInertiaOnNavigate: true,
        ...config,
      });
    }

    window.addEventListener("pointerdown", stopInertia, { capture: true, passive: true });
    window.addEventListener("click", stopInertia, { capture: true });
    applySettings({ mode, value });
    const unsubscribe = subscribeScrollSettings(applySettings);

    return () => {
      window.removeEventListener("pointerdown", stopInertia, { capture: true });
      window.removeEventListener("click", stopInertia, { capture: true });
      unsubscribe();
      lenis?.destroy();
    };
  }, [mode, value]);

  return null;
}
