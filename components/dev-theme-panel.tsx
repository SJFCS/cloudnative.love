"use client";

import {
  CheckIcon,
  ChevronDownIcon,
  PaletteIcon,
  SaveIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { type BrandThemeId, brandThemes, isBrandThemeId } from "@/lib/brand-themes";
import { cn } from "@/lib/cn";
import { type DevThemeId, devThemes, isDevThemeId } from "@/lib/dev-themes";
import {
  defaultScrollMode,
  readScrollMode,
  type ScrollModeId,
  scrollModes,
  writeScrollMode,
} from "@/lib/smooth-scroll-settings";

type SaveState = "idle" | "saving" | "saved" | "error";

const saveButtonClassName =
  "flex w-full items-center justify-center gap-1.5 rounded-lg bg-fd-primary px-2 py-2 text-xs text-fd-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-60";

function applyThemeToDocument(theme: DevThemeId) {
  document.documentElement.dataset.devTheme = theme;
}

function applyBrandThemeToDocument(theme: BrandThemeId) {
  document.documentElement.dataset.brandTheme = theme;
}

export function DevThemePanel({
  initialTheme,
  initialBrandTheme,
}: {
  initialTheme: DevThemeId;
  initialBrandTheme: BrandThemeId;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<DevThemeId>(initialTheme);
  const [savedTheme, setSavedTheme] = useState<DevThemeId>(initialTheme);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [brandPreset, setBrandPreset] = useState<BrandThemeId>(initialBrandTheme);
  const [savedBrandTheme, setSavedBrandTheme] = useState<BrandThemeId>(initialBrandTheme);
  const [brandSaveState, setBrandSaveState] = useState<SaveState>("idle");
  const [scrollMode, setScrollMode] = useState<ScrollModeId>(defaultScrollMode);
  const [showBrandHint, setShowBrandHint] = useState(false);
  const [showCustomHint, setShowCustomHint] = useState(false);
  const configVersion = useRef<string | null>(null);

  useEffect(() => {
    setScrollMode(readScrollMode());
  }, []);

  useEffect(() => {
    setPreset(initialTheme);
    setSavedTheme(initialTheme);
    setSaveState("idle");
    applyThemeToDocument(initialTheme);
    setBrandPreset(initialBrandTheme);
    setSavedBrandTheme(initialBrandTheme);
    setBrandSaveState("idle");
    applyBrandThemeToDocument(initialBrandTheme);
  }, [initialTheme, initialBrandTheme]);

  useEffect(() => {
    let cancelled = false;

    async function checkConfig() {
      try {
        const response = await fetch("/api/dev-theme", { cache: "no-store" });
        if (!response.ok) return;

        const data: unknown = await response.json();
        if (
          !data ||
          typeof data !== "object" ||
          !("theme" in data) ||
          !("brandTheme" in data) ||
          !("version" in data) ||
          typeof data.theme !== "string" ||
          !isDevThemeId(data.theme) ||
          typeof data.brandTheme !== "string" ||
          !isBrandThemeId(data.brandTheme) ||
          typeof data.version !== "string" ||
          cancelled
        ) {
          return;
        }

        if (configVersion.current === null) {
          configVersion.current = data.version;
          if (data.theme !== initialTheme || data.brandTheme !== initialBrandTheme) {
            applyThemeToDocument(data.theme);
            applyBrandThemeToDocument(data.brandTheme);
            setPreset(data.theme);
            setSavedTheme(data.theme);
            setBrandPreset(data.brandTheme);
            setSavedBrandTheme(data.brandTheme);
            router.refresh();
          }
          return;
        }

        if (configVersion.current === data.version) return;

        configVersion.current = data.version;
        applyThemeToDocument(data.theme);
        applyBrandThemeToDocument(data.brandTheme);
        setPreset(data.theme);
        setSavedTheme(data.theme);
        setSaveState("idle");
        setBrandPreset(data.brandTheme);
        setSavedBrandTheme(data.brandTheme);
        setBrandSaveState("idle");
        router.refresh();
      } catch {
        // Ignore transient errors while the config file is being written.
      }
    }

    void checkConfig();
    const timer = window.setInterval(checkConfig, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [initialBrandTheme, initialTheme, router]);

  function applyPreset(nextPreset: DevThemeId) {
    applyThemeToDocument(nextPreset);

    setPreset(nextPreset);
    setSaveState("idle");
    setShowCustomHint(false);
  }

  async function saveTheme() {
    setSaveState("saving");
    const themeToSave = preset;

    try {
      const response = await fetch(`/api/dev-theme/${encodeURIComponent(themeToSave)}`, {
        cache: "no-store",
        method: "POST",
      });

      if (!response.ok) throw new Error("Failed to save theme");
      const data: unknown = await response.json();

      setSavedTheme(themeToSave);
      setSaveState("saved");
      if (
        data &&
        typeof data === "object" &&
        "version" in data &&
        typeof data.version === "string"
      ) {
        configVersion.current = data.version;
      }
    } catch {
      setSaveState("error");
    }
  }

  function applyBrandPreset(nextPreset: BrandThemeId) {
    applyBrandThemeToDocument(nextPreset);
    setBrandPreset(nextPreset);
    setBrandSaveState("idle");
    setShowBrandHint(false);
  }

  async function saveBrandTheme() {
    setBrandSaveState("saving");
    const themeToSave = brandPreset;

    try {
      const response = await fetch(`/api/dev-brand-theme/${encodeURIComponent(themeToSave)}`, {
        cache: "no-store",
        method: "POST",
      });

      if (!response.ok) throw new Error("Failed to save brand theme");
      const data: unknown = await response.json();

      setSavedBrandTheme(themeToSave);
      setBrandSaveState("saved");
      if (
        data &&
        typeof data === "object" &&
        "version" in data &&
        typeof data.version === "string"
      ) {
        configVersion.current = data.version;
      }
    } catch {
      setBrandSaveState("error");
    }
  }

  return (
    <div className="fixed end-4 bottom-4 z-[100] print:hidden">
      {open ? (
        <div
          data-lenis-prevent
          className="max-h-[calc(100dvh-2rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-2xl border bg-fd-popover/95 p-4 text-fd-popover-foreground shadow-2xl backdrop-blur-xl"
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                开发调试
                <span className="rounded-full bg-fd-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-fd-primary">
                  DEV
                </span>
              </div>
              <p className="mt-1 text-xs text-fd-muted-foreground">
                切换滚动模式、站点主题、标题渐变，或查看自定义主题写法。
              </p>
            </div>
            <button
              type="button"
              aria-label="关闭开发调试面板"
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
            >
              <XIcon className="size-4" />
            </button>
          </div>

          <div className="mb-4 border-b pb-4">
            <div className="mb-1 text-xs font-medium">滚动模式</div>
            <p className="mb-2 text-xs text-fd-muted-foreground">切换后立即应用，并记住选择。</p>
            <div className="grid grid-cols-3 gap-1.5">
              {scrollModes.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    setScrollMode(mode.id);
                    writeScrollMode(mode.id);
                  }}
                  className={cn(
                    "rounded-md border px-2 py-1.5 font-mono text-[11px] transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
                    scrollMode === mode.id
                      ? "border-fd-primary/40 bg-fd-primary/10 text-fd-primary"
                      : "text-fd-muted-foreground",
                  )}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-4 border-b pb-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-medium">标题渐变</span>
              <span className="font-mono text-[10px] text-fd-muted-foreground">{brandPreset}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {brandThemes.map((brandTheme) => (
                <button
                  key={brandTheme.id}
                  type="button"
                  aria-pressed={brandPreset === brandTheme.id}
                  onClick={() => applyBrandPreset(brandTheme.id)}
                  className={cn(
                    "flex min-w-0 items-center gap-2 rounded-lg border px-2 py-2 text-start transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
                    brandPreset === brandTheme.id
                      ? "border-fd-primary/40 bg-fd-primary/10 text-fd-primary"
                      : "text-fd-muted-foreground",
                  )}
                >
                  <span
                    className="size-5 shrink-0 rounded-full border border-black/10"
                    style={{
                      backgroundImage: `linear-gradient(135deg, ${brandTheme.swatches.join(", ")})`,
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">{brandTheme.name}</span>
                    <span className="block truncate font-mono text-[10px] text-fd-muted-foreground">
                      {brandTheme.id}
                    </span>
                  </span>
                  {brandPreset === brandTheme.id && <CheckIcon className="size-3.5 shrink-0" />}
                </button>
              ))}
              <button
                type="button"
                aria-expanded={showBrandHint}
                aria-controls="dev-brand-theme-hint"
                onClick={() => setShowBrandHint((visible) => !visible)}
                className={cn(
                  "flex min-w-0 items-center gap-2 rounded-lg border px-2 py-2 text-start transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
                  showBrandHint
                    ? "bg-fd-accent text-fd-accent-foreground"
                    : "text-fd-muted-foreground",
                )}
              >
                <span className="grid size-5 shrink-0 place-items-center rounded-full border bg-fd-muted">
                  <PaletteIcon className="size-3" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium">自定义</span>
                  <span className="block truncate font-mono text-[10px] text-fd-muted-foreground">
                    how to
                  </span>
                </span>
                <ChevronDownIcon
                  className={cn(
                    "size-3.5 shrink-0 transition-transform",
                    showBrandHint && "rotate-180",
                  )}
                />
              </button>
            </div>
            {showBrandHint && (
              <div
                id="dev-brand-theme-hint"
                className="mt-3 rounded-lg border bg-fd-muted/40 p-3 text-[11px] leading-relaxed text-fd-muted-foreground"
              >
                <div className="mb-1.5 font-medium text-fd-foreground">如何添加标题渐变</div>
                <ol className="list-decimal space-y-1.5 ps-4">
                  <li>
                    在 <code className="font-mono text-fd-foreground">lib/brand-themes.ts</code>的{" "}
                    <code className="font-mono text-fd-foreground">brandThemes</code> 添加
                    id、名称和预览色。
                  </li>
                  <li>
                    在 <code className="font-mono text-fd-foreground">app/brand-themes.css</code>{" "}
                    添加 <code className="font-mono text-fd-foreground">--brand-gradient</code>
                    的浅色和 <code className="font-mono text-fd-foreground">.dark</code> 版本。
                  </li>
                  <li>
                    选择新渐变后点“保存标题主题”，写入{" "}
                    <code className="font-mono text-fd-foreground">site.brandTheme</code>。
                  </li>
                </ol>
              </div>
            )}
            <button
              type="button"
              onClick={saveBrandTheme}
              disabled={brandSaveState === "saving"}
              className={cn(saveButtonClassName, "mt-2")}
            >
              {brandSaveState === "saved" && brandPreset === savedBrandTheme ? (
                <CheckIcon className="size-3.5" />
              ) : (
                <SaveIcon className="size-3.5" />
              )}
              {brandSaveState === "saving"
                ? "保存中…"
                : brandSaveState === "saved" && brandPreset === savedBrandTheme
                  ? "已保存标题主题"
                  : brandSaveState === "error"
                    ? "保存失败，重试"
                    : "保存标题主题"}
            </button>
          </div>

          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-medium">主题</span>
            <span className="font-mono text-[10px] text-fd-muted-foreground">{preset}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {devThemes.map((theme) => (
              <button
                key={theme.id}
                type="button"
                aria-pressed={preset === theme.id}
                onClick={() => applyPreset(theme.id)}
                className={cn(
                  "flex min-w-0 items-center gap-2 rounded-lg border px-2 py-2 text-start transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
                  preset === theme.id
                    ? "border-fd-primary/40 bg-fd-primary/10 text-fd-primary"
                    : "text-fd-muted-foreground",
                )}
              >
                <span className="flex shrink-0 -space-x-1">
                  <span
                    className="size-5 rounded-full border border-black/10"
                    style={{ backgroundColor: theme.primary.light }}
                  />
                  <span
                    className="size-5 rounded-full border border-white/20"
                    style={{ backgroundColor: theme.primary.dark }}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium">{theme.name}</span>
                  <span className="block truncate font-mono text-[10px] text-fd-muted-foreground">
                    {theme.id}
                  </span>
                </span>
                {preset === theme.id && <CheckIcon className="size-3.5 shrink-0" />}
              </button>
            ))}
            <button
              type="button"
              aria-expanded={showCustomHint}
              aria-controls="dev-custom-theme-hint"
              onClick={() => setShowCustomHint((visible) => !visible)}
              className={cn(
                "flex min-w-0 items-center gap-2 rounded-lg border px-2 py-2 text-start transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
                showCustomHint
                  ? "bg-fd-accent text-fd-accent-foreground"
                  : "text-fd-muted-foreground",
              )}
            >
              <span className="grid size-5 shrink-0 place-items-center rounded-full border bg-fd-muted">
                <PaletteIcon className="size-3" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium">自定义</span>
                <span className="block truncate font-mono text-[10px] text-fd-muted-foreground">
                  how to
                </span>
              </span>
              <ChevronDownIcon
                className={cn(
                  "size-3.5 shrink-0 transition-transform",
                  showCustomHint && "rotate-180",
                )}
              />
            </button>
          </div>
          {showCustomHint && (
            <div
              id="dev-custom-theme-hint"
              className="mt-3 rounded-lg border bg-fd-muted/40 p-3 text-[11px] leading-relaxed text-fd-muted-foreground"
            >
              <div className="mb-1.5 font-medium text-fd-foreground">如何添加自定义主题</div>
              <ol className="list-decimal space-y-1.5 ps-4">
                <li>
                  颜色变量写到{" "}
                  <code className="font-mono text-fd-foreground">app/dev-themes.css</code>：
                  <code className="font-mono text-fd-foreground">
                    :root[data-dev-theme=&quot;my-theme&quot;]
                  </code>
                  和{" "}
                  <code className="font-mono text-fd-foreground">
                    :root[data-dev-theme=&quot;my-theme&quot;].dark
                  </code>
                  。
                </li>
                <li>
                  主题卡片写到{" "}
                  <code className="font-mono text-fd-foreground">lib/dev-themes.ts</code>的{" "}
                  <code className="font-mono text-fd-foreground">devThemes</code>，id 要与 CSS
                  选择器一致。
                </li>
                <li>
                  选择新主题后点“保存到配置”，写入{" "}
                  <code className="font-mono text-fd-foreground">site.theme</code>。
                </li>
              </ol>
            </div>
          )}
          <p className="mt-3 text-[11px] leading-relaxed text-fd-muted-foreground">
            使用 16.20.0 的完整颜色 token。`shadcn` 依赖项目自身的 shadcn 变量，未作为独立色板列出。
          </p>
          <button
            type="button"
            onClick={saveTheme}
            disabled={saveState === "saving"}
            className={cn(saveButtonClassName, "mt-3")}
          >
            {saveState === "saved" && preset === savedTheme ? (
              <CheckIcon className="size-3.5" />
            ) : (
              <SaveIcon className="size-3.5" />
            )}
            {saveState === "saving"
              ? "保存中…"
              : saveState === "saved" && preset === savedTheme
                ? "已保存到配置"
                : saveState === "error"
                  ? "保存失败，重试"
                  : "保存到配置"}
          </button>
          <p className="mt-2 text-[11px] leading-relaxed text-fd-muted-foreground">
            未保存的选择会在刷新后恢复为 `content/config.yaml` 中的主题；直接修改配置也会自动刷新。
          </p>
        </div>
      ) : (
        <button
          type="button"
          aria-label="打开开发调试面板"
          onClick={() => setOpen(true)}
          className="grid size-10 place-items-center rounded-full border bg-fd-card text-fd-card-foreground shadow-lg transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
        >
          <SlidersHorizontalIcon className="size-4" />
        </button>
      )}
    </div>
  );
}
