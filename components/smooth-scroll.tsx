"use client";

import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { useEffect } from "react";
import {
  defaultScrollMode,
  readScrollMode,
  resolveScrollConfig,
  subscribeScrollMode,
} from "@/lib/smooth-scroll-settings";

export function SmoothScroll() {
  useEffect(() => {
    let lenis: Lenis | null = null;

    function stopInertia(event: Event) {
      lenis?.reset();
      for (const node of event.composedPath()) {
        if (node instanceof Element) Lenis.get(node)?.reset();
      }
    }

    function applyMode() {
      lenis?.destroy();
      lenis = null;

      const mode = process.env.NODE_ENV === "development" ? readScrollMode() : defaultScrollMode;
      const config = resolveScrollConfig(mode);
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
    applyMode();
    const unsubscribe = subscribeScrollMode(applyMode);

    return () => {
      window.removeEventListener("pointerdown", stopInertia, { capture: true });
      window.removeEventListener("click", stopInertia, { capture: true });
      unsubscribe();
      lenis?.destroy();
    };
  }, []);

  return null;
}
