"use client";

import {
  CheckIcon,
  ChevronDownIcon,
  PaletteIcon,
  RotateCcwIcon,
  SaveIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { type BrandThemeId, brandThemes, isBrandThemeId } from "@/lib/brand-themes";
import { cn } from "@/lib/cn";
import { type DevThemeId, devThemes, isDevThemeId } from "@/lib/dev-themes";
import {
  applyScrollSettings,
  clampScrollValue,
  isScrollModeId,
  isScrollValueMode,
  isScrollValueValid,
  type ScrollModeId,
  scrollModes,
  scrollValueRanges,
} from "@/lib/smooth-scroll-settings";

type SaveState = "idle" | "saving" | "saved" | "error";

type DevConfigSettings = {
  theme: DevThemeId;
  brandTheme: BrandThemeId;
  scrollMode: ScrollModeId;
  scrollValue: number;
  giscusEnabled: boolean;
};

type DevConfigSnapshot = DevConfigSettings;

type DevConfigPatch = Partial<DevConfigSettings>;

function applyThemeToDocument(theme: DevThemeId) {
  document.documentElement.dataset.devTheme = theme;
}

function applyBrandThemeToDocument(theme: BrandThemeId) {
  document.documentElement.dataset.brandTheme = theme;
}

function parseDevConfigSnapshot(value: unknown): DevConfigSnapshot | null {
  if (!value || typeof value !== "object") return null;
  if (
    !("theme" in value) ||
    !("brandTheme" in value) ||
    !("scrollMode" in value) ||
    !("scrollValue" in value) ||
    !("giscusEnabled" in value) ||
    typeof value.theme !== "string" ||
    !isDevThemeId(value.theme) ||
    typeof value.brandTheme !== "string" ||
    !isBrandThemeId(value.brandTheme) ||
    typeof value.scrollMode !== "string" ||
    !isScrollModeId(value.scrollMode) ||
    typeof value.scrollValue !== "number" ||
    !isScrollValueValid(value.scrollMode, value.scrollValue) ||
    typeof value.giscusEnabled !== "boolean"
  ) {
    return null;
  }

  return {
    theme: value.theme,
    brandTheme: value.brandTheme,
    scrollMode: value.scrollMode,
    scrollValue: value.scrollValue,
    giscusEnabled: value.giscusEnabled,
  };
}

export function DevThemePanel({
  initialTheme,
  initialBrandTheme,
  initialScrollMode,
  initialScrollValue,
  initialGiscusEnabled,
}: {
  initialTheme: DevThemeId;
  initialBrandTheme: BrandThemeId;
  initialScrollMode: ScrollModeId;
  initialScrollValue: number;
  initialGiscusEnabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<DevThemeId>(initialTheme);
  const [savedTheme, setSavedTheme] = useState<DevThemeId>(initialTheme);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [brandPreset, setBrandPreset] = useState<BrandThemeId>(initialBrandTheme);
  const [savedBrandTheme, setSavedBrandTheme] = useState<BrandThemeId>(initialBrandTheme);
  const [scrollMode, setScrollMode] = useState<ScrollModeId>(initialScrollMode);
  const [scrollValue, setScrollValue] = useState(initialScrollValue);
  const [savedScrollMode, setSavedScrollMode] = useState<ScrollModeId>(initialScrollMode);
  const [savedScrollValue, setSavedScrollValue] = useState(initialScrollValue);
  const [giscusEnabled, setGiscusEnabled] = useState(initialGiscusEnabled);
  const [savedGiscusEnabled, setSavedGiscusEnabled] = useState(initialGiscusEnabled);
  const [showBrandHint, setShowBrandHint] = useState(false);
  const [showCustomHint, setShowCustomHint] = useState(false);

  useEffect(() => {
    setPreset(initialTheme);
    setSavedTheme(initialTheme);
    setSaveState("idle");
    applyThemeToDocument(initialTheme);
    setBrandPreset(initialBrandTheme);
    setSavedBrandTheme(initialBrandTheme);
    applyBrandThemeToDocument(initialBrandTheme);
    setScrollMode(initialScrollMode);
    setScrollValue(initialScrollValue);
    setSavedScrollMode(initialScrollMode);
    setSavedScrollValue(initialScrollValue);
    setGiscusEnabled(initialGiscusEnabled);
    setSavedGiscusEnabled(initialGiscusEnabled);
  }, [
    initialBrandTheme,
    initialGiscusEnabled,
    initialScrollMode,
    initialScrollValue,
    initialTheme,
  ]);

  function applyPreset(nextPreset: DevThemeId) {
    applyThemeToDocument(nextPreset);

    setPreset(nextPreset);
    setSaveState("idle");
    setShowCustomHint(false);
  }

  async function saveDevConfig(patch: DevConfigPatch) {
    const response = await fetch("/api/dev-config", {
      cache: "no-store",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });

    if (!response.ok) throw new Error("Failed to save dev config");
    const snapshot = parseDevConfigSnapshot(await response.json());
    if (!snapshot) throw new Error("Invalid dev config response");

    return snapshot;
  }

  function applyBrandPreset(nextPreset: BrandThemeId) {
    applyBrandThemeToDocument(nextPreset);
    setBrandPreset(nextPreset);
    setSaveState("idle");
    setShowBrandHint(false);
  }

  function applyScrollPreview(nextMode: ScrollModeId, nextValue: number) {
    setScrollMode(nextMode);
    setScrollValue(nextValue);
    setSaveState("idle");
    applyScrollSettings({ mode: nextMode, value: nextValue });
  }

  function selectScrollMode(nextMode: ScrollModeId) {
    const nextValue =
      isScrollValueMode(nextMode) && !isScrollValueValid(nextMode, scrollValue)
        ? scrollValueRanges[nextMode].defaultValue
        : scrollValue;

    applyScrollPreview(nextMode, nextValue);
  }

  function updateScrollValue(nextValue: number) {
    applyScrollPreview(scrollMode, clampScrollValue(scrollMode, nextValue));
  }

  const themeDirty = preset !== savedTheme;
  const brandDirty = brandPreset !== savedBrandTheme;
  const scrollDirty = scrollMode !== savedScrollMode || scrollValue !== savedScrollValue;
  const giscusDirty = giscusEnabled !== savedGiscusEnabled;
  const hasChanges = themeDirty || brandDirty || scrollDirty || giscusDirty;

  async function saveChanges() {
    if (!hasChanges || saveState === "saving") return;

    setSaveState("saving");
    const patch: DevConfigPatch = {};
    if (themeDirty) patch.theme = preset;
    if (brandDirty) patch.brandTheme = brandPreset;
    if (scrollDirty) {
      patch.scrollMode = scrollMode;
      patch.scrollValue = scrollValue;
    }
    if (giscusDirty) patch.giscusEnabled = giscusEnabled;

    try {
      const snapshot = await saveDevConfig(patch);
      setSavedTheme(snapshot.theme);
      setSavedBrandTheme(snapshot.brandTheme);
      setSavedScrollMode(snapshot.scrollMode);
      setSavedScrollValue(snapshot.scrollValue);
      setSavedGiscusEnabled(snapshot.giscusEnabled);
      if (giscusDirty) {
        window.location.reload();
        return;
      }
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }

  function resetChanges() {
    setPreset(savedTheme);
    applyThemeToDocument(savedTheme);
    setBrandPreset(savedBrandTheme);
    applyBrandThemeToDocument(savedBrandTheme);
    setScrollMode(savedScrollMode);
    setScrollValue(savedScrollValue);
    applyScrollSettings({ mode: savedScrollMode, value: savedScrollValue });
    setGiscusEnabled(savedGiscusEnabled);
    setSaveState("idle");
  }

  const scrollValueRange = isScrollValueMode(scrollMode) ? scrollValueRanges[scrollMode] : null;
  const scrollValueText =
    scrollMode === "duration" ? `${scrollValue.toFixed(1)}s` : scrollValue.toFixed(2);
  const saveLabel =
    saveState === "saving"
      ? "保存中…"
      : saveState === "error"
        ? "保存失败，重试"
        : hasChanges
          ? "保存改动"
          : "已保存";

  return (
    <div className="fixed end-4 bottom-4 z-[100] print:hidden">
      {open ? (
        <div className="flex max-h-[calc(100dvh-2rem)] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border bg-fd-popover/95 text-fd-popover-foreground shadow-2xl backdrop-blur-xl">
          <div className="flex shrink-0 items-start justify-between gap-3 border-b px-4 py-3">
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
              className="-me-1 shrink-0 rounded-md p-1 text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
            >
              <XIcon className="size-4" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
            <div className="mb-4 border-b pb-4">
              <div className="mb-1 text-xs font-medium">滚动模式</div>
              <p className="mb-2 text-xs text-fd-muted-foreground">
                {saveState === "saving"
                  ? "正在保存到配置…"
                  : "同一时间只启用一种模式；修改后点击底部“保存改动”写入 content/config.yaml。"}
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {scrollModes.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={scrollMode === mode.id}
                    onClick={() => selectScrollMode(mode.id)}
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
              {scrollValueRange ? (
                <div className="mt-3 rounded-lg border bg-fd-muted/30 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <label
                      htmlFor="dev-scroll-value"
                      className="text-[11px] font-medium text-fd-foreground"
                    >
                      {scrollMode === "lerp" ? "lerp 插值区间" : "duration 滚动时长（秒）"}
                    </label>
                    <span className="font-mono text-[11px] text-fd-primary">{scrollValueText}</span>
                  </div>
                  <input
                    id="dev-scroll-value"
                    type="range"
                    min={scrollValueRange.min}
                    max={scrollValueRange.max}
                    step={scrollValueRange.step}
                    value={scrollValue}
                    onChange={(event) => updateScrollValue(event.currentTarget.valueAsNumber)}
                    className="h-1.5 w-full cursor-pointer accent-fd-primary"
                  />
                  <div className="mt-1 flex justify-between font-mono text-[10px] text-fd-muted-foreground">
                    <span>{scrollValueRange.min}</span>
                    <span>{scrollValueRange.max}</span>
                  </div>
                  <p className="mt-2 text-[10px] leading-relaxed text-fd-muted-foreground">
                    {scrollMode === "lerp"
                      ? "lerp 使用 0.01–1 的插值区间，数值越大，滚动跟随越快。"
                      : "duration 使用秒为单位的滚动时长，范围 0.1–5 秒，数值越大，滚动越慢。"}
                  </p>
                </div>
              ) : (
                <p className="mt-3 rounded-lg border bg-fd-muted/30 p-3 text-[11px] leading-relaxed text-fd-muted-foreground">
                  平滑滚动已关闭。数值会保留在配置中，但不会参与滚动。
                </p>
              )}
            </div>

            <div className="mb-4 border-b pb-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium">Giscus 评论</div>
                  <p className="mt-1 text-xs text-fd-muted-foreground">
                    控制文档和博客文章底部的评论区；保存后会刷新页面。
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={giscusEnabled}
                  aria-label="开启或关闭 Giscus 评论"
                  onClick={() => {
                    setGiscusEnabled((enabled) => !enabled);
                    setSaveState("idle");
                  }}
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors",
                    giscusEnabled
                      ? "border-fd-primary/40 bg-fd-primary"
                      : "bg-fd-muted text-fd-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "size-4 rounded-full bg-fd-background shadow-sm transition-transform",
                      giscusEnabled ? "translate-x-6" : "translate-x-1",
                    )}
                  />
                </button>
              </div>
            </div>

            <div className="mb-4 border-b pb-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-medium">标题渐变</span>
                <span className="font-mono text-[10px] text-fd-muted-foreground">
                  {brandPreset}
                </span>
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
                      选择新渐变后点底部“保存改动”，写入{" "}
                      <code className="font-mono text-fd-foreground">site.brandTheme</code>。
                    </li>
                  </ol>
                </div>
              )}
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
                    选择新主题后点底部“保存改动”，写入{" "}
                    <code className="font-mono text-fd-foreground">site.theme</code>。
                  </li>
                </ol>
              </div>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-fd-muted-foreground">
              使用 16.20.0 的完整颜色 token。`shadcn` 依赖项目自身的 shadcn
              变量，未作为独立色板列出。
            </p>
            <p className="mt-2 text-[11px] leading-relaxed text-fd-muted-foreground">
              未保存的选择会在刷新后恢复为 `content/config.yaml`
              中的主题；直接修改配置也会自动刷新。
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2 border-t bg-fd-popover/95 px-4 py-3">
            <button
              type="button"
              onClick={resetChanges}
              disabled={!hasChanges || saveState === "saving"}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcwIcon className="size-3.5" />
              重置
            </button>
            <button
              type="button"
              onClick={saveChanges}
              disabled={!hasChanges || saveState === "saving"}
              className={cn(
                "inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-[background-color,border-color,color,box-shadow,opacity] disabled:cursor-default",
                hasChanges
                  ? "border-transparent bg-fd-primary text-fd-primary-foreground shadow-md shadow-fd-primary/20 hover:opacity-90"
                  : "border-fd-border bg-fd-secondary/60 text-fd-secondary-foreground",
                saveState === "saving" && "cursor-wait opacity-70",
              )}
            >
              {saveState === "saving" ? (
                <SaveIcon className="size-3.5 animate-pulse" />
              ) : hasChanges ? (
                <SaveIcon className="size-3.5" />
              ) : (
                <CheckIcon className="size-3.5 text-fd-primary" />
              )}
              {saveLabel}
            </button>
          </div>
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
