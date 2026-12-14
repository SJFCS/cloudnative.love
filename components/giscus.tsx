"use client";

import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import type { ContentConfig } from "@/lib/content-config-schema";
import {
  giscusPlaceholderHeight,
  giscusReservedHeightVariable,
  readGiscusReservedHeight,
  saveGiscusFrameSize,
} from "@/lib/giscus";
import { createGiscusThemeUrl } from "@/lib/giscus-theme";

const GISCUS_ORIGIN = "https://giscus.app";
const GISCUS_SCRIPT = `${GISCUS_ORIGIN}/client.js`;

type GiscusConfig = ContentConfig["site"]["giscus"];

export function GiscusComments({
  config,
  locale = "en",
  discussionKey,
  className,
}: {
  config: GiscusConfig;
  locale?: string;
  discussionKey: string;
  className?: string;
}) {
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [inView, setInView] = useState(config.loading !== "lazy");
  const themeReady = resolvedTheme === "light" || resolvedTheme === "dark";
  const adaptiveTheme = useAdaptiveGiscusTheme();
  const theme = adaptiveTheme?.url ?? "";
  const label = locale === "zh" ? "评论" : "Comments";
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted || inView) return;

    const section = sectionRef.current;
    if (!section) return;

    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setInView(true);
        observer.disconnect();
      },
      { rootMargin: "200px 0px" },
    );
    observer.observe(section);

    return () => observer.disconnect();
  }, [inView, mounted]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const height = readGiscusReservedHeight(pathname);
    if (height === null) {
      root.style.removeProperty(giscusReservedHeightVariable);
      return;
    }

    root.style.setProperty(giscusReservedHeightVariable, `${height}px`);
  }, [pathname]);

  useEffect(() => {
    if (!mounted) return;

    const section = sectionRef.current;
    if (!section) return;

    const targetSection = section;
    let frame: number | undefined;

    function saveSize() {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = undefined;
        const rect = targetSection.getBoundingClientRect();
        if (rect.height < giscusPlaceholderHeight) return;

        saveGiscusFrameSize(pathname, {
          width: window.innerWidth,
          height: Math.round(rect.height),
        });
      });
    }

    const observer = new ResizeObserver(saveSize);
    observer.observe(targetSection);
    saveSize();

    return () => {
      observer.disconnect();
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, [mounted, pathname]);

  return (
    <section
      ref={sectionRef}
      aria-label={label}
      className={cn("not-prose mt-10 border-t pt-8", className)}
      data-giscus=""
      style={{
        minHeight: `var(${giscusReservedHeightVariable}, ${giscusPlaceholderHeight}px)`,
        overflowAnchor: "none",
      }}
    >
      {mounted && inView && themeReady && adaptiveTheme ? (
        <GiscusThread
          key={discussionKey}
          config={config}
          locale={locale}
          discussionKey={discussionKey}
          theme={theme}
        />
      ) : (
        <div className="min-h-24" />
      )}
    </section>
  );
}

function useAdaptiveGiscusTheme() {
  const [theme, setTheme] = useState<{ key: string; url: string } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    let frame: number | undefined;

    function update() {
      frame = undefined;
      const key = `${root.classList.contains("dark") ? "dark" : "light"}:${root.dataset.devTheme ?? ""}`;
      const url = createGiscusThemeUrl(root);
      setTheme((current) => (current?.key === key ? current : { key, url }));
    }

    function scheduleUpdate() {
      if (frame !== undefined) return;
      frame = window.requestAnimationFrame(update);
    }

    update();
    const observer = new MutationObserver(scheduleUpdate);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["class", "data-dev-theme"],
    });

    return () => {
      observer.disconnect();
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, []);

  return theme;
}

function GiscusThread({
  config,
  locale,
  discussionKey,
  theme,
}: {
  config: GiscusConfig;
  locale: string;
  discussionKey: string;
  theme: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const initialTheme = useRef(theme);
  const [ready, setReady] = useState(false);
  const lang = locale === "zh" ? "zh-CN" : "en";

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.origin !== GISCUS_ORIGIN) return;
      if ((event.data as { giscus?: unknown } | null)?.giscus) setReady(true);
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setReady(false);
    let cancelled = false;

    const timer = window.setTimeout(() => {
      if (cancelled) return;

      container.replaceChildren();

      const script = document.createElement("script");
      script.src = GISCUS_SCRIPT;
      script.async = true;
      script.crossOrigin = "anonymous";
      script.setAttribute("data-repo", config.repo);
      script.setAttribute("data-repo-id", config.repoId);
      script.setAttribute("data-category", config.category);
      script.setAttribute("data-category-id", config.categoryId);
      script.setAttribute("data-mapping", config.mapping);
      if (config.mapping === "specific") {
        script.setAttribute("data-term", discussionKey);
      }
      script.setAttribute("data-strict", config.strict ? "1" : "0");
      script.setAttribute("data-reactions-enabled", config.reactionsEnabled ? "1" : "0");
      script.setAttribute("data-emit-metadata", config.emitMetadata ? "1" : "0");
      script.setAttribute("data-input-position", config.inputPosition);
      script.setAttribute("data-theme", initialTheme.current);
      script.setAttribute("data-lang", lang);
      script.setAttribute("data-loading", config.loading);
      container.appendChild(script);
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      container.replaceChildren();
    };
  }, [
    config.repo,
    config.repoId,
    config.category,
    config.categoryId,
    config.mapping,
    config.strict,
    config.reactionsEnabled,
    config.emitMetadata,
    config.inputPosition,
    config.loading,
    discussionKey,
    lang,
  ]);

  useEffect(() => {
    if (!ready) return;

    const iframe = containerRef.current?.querySelector<HTMLIFrameElement>("iframe.giscus-frame");
    iframe?.contentWindow?.postMessage({ giscus: { setConfig: { theme } } }, GISCUS_ORIGIN);
  }, [ready, theme]);

  return <div ref={containerRef} />;
}
