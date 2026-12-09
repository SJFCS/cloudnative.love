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
        allowNestedScroll: true,
        stopInertiaOnNavigate: true,
        ...config,
      });
    }

    applyMode();
    const unsubscribe = subscribeScrollMode(applyMode);

    return () => {
      unsubscribe();
      lenis?.destroy();
    };
  }, []);

  return null;
}
