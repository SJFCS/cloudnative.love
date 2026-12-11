"use client";

import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import type { ContentConfig } from "@/lib/content-config-schema";
import { createGiscusThemeUrl } from "@/lib/giscus-theme";

const GISCUS_ORIGIN = "https://giscus.app";
const GISCUS_SCRIPT = `${GISCUS_ORIGIN}/client.js`;

type GiscusConfig = ContentConfig["giscus"];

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
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const themeReady = resolvedTheme === "light" || resolvedTheme === "dark";
  const adaptive = config.theme === "auto";
  const adaptiveTheme = useAdaptiveGiscusTheme(adaptive);
  const theme =
    config.theme === "auto"
      ? (adaptiveTheme?.url ?? "")
      : resolvedTheme === "dark"
        ? config.theme.dark
        : config.theme.light;
  const label = locale === "zh" ? "评论" : "Comments";

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <section
      aria-label={label}
      className={cn("not-prose mt-10 border-t pt-8", className)}
      data-giscus=""
    >
      {mounted && themeReady && (!adaptive || adaptiveTheme) ? (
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

function useAdaptiveGiscusTheme(enabled: boolean) {
  const [theme, setTheme] = useState<{ key: string; url: string } | null>(null);

  useEffect(() => {
    if (!enabled) return;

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
  }, [enabled]);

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
  const lang = config.lang || (locale === "zh" ? "zh-CN" : "en");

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
