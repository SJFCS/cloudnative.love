"use client";

import {
  CheckIcon,
  CopyIcon,
  PowerIcon,
  RotateCcwIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { type CSSProperties, useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import {
  defaultScrollMode,
  readScrollMode,
  type ScrollModeId,
  scrollModes,
  writeScrollMode,
} from "@/lib/smooth-scroll-settings";

const storageKey = "cloudnative-love:dev-theme";
const cssVariables = [
  "--color-fd-primary",
  "--color-fd-primary-foreground",
  "--color-fd-ring",
  "--color-fd-accent",
] as const;

type Tuning = {
  hue: number;
  chroma: number;
  light: number;
  dark: number;
};

const defaults: Tuning = {
  hue: 265,
  chroma: 0.18,
  light: 0.52,
  dark: 0.78,
};

const presets = [
  { name: "中性", hue: 0, chroma: 0, light: 0.09, dark: 0.98 },
  { name: "靛蓝", hue: 265, chroma: 0.18, light: 0.52, dark: 0.78 },
  { name: "海洋", hue: 230, chroma: 0.16, light: 0.55, dark: 0.8 },
  { name: "翡翠", hue: 165, chroma: 0.15, light: 0.5, dark: 0.78 },
  { name: "琥珀", hue: 75, chroma: 0.15, light: 0.58, dark: 0.82 },
  { name: "玫红", hue: 15, chroma: 0.18, light: 0.55, dark: 0.8 },
] satisfies Array<Tuning & { name: string }>;

function color(lightness: number, tuning: Tuning) {
  return `oklch(${lightness.toFixed(3)} ${tuning.chroma.toFixed(3)} ${tuning.hue})`;
}

function foreground(lightness: number) {
  return lightness > 0.68 ? "oklch(0.145 0 0)" : "oklch(0.985 0 0)";
}

function variables(lightness: number, tuning: Tuning, dark: boolean) {
  const primary = color(lightness, tuning);

  return {
    "--color-fd-primary": primary,
    "--color-fd-primary-foreground": foreground(lightness),
    "--color-fd-ring": `oklch(${lightness.toFixed(3)} ${tuning.chroma.toFixed(3)} ${tuning.hue} / 0.55)`,
    "--color-fd-accent": `oklch(${lightness.toFixed(3)} ${tuning.chroma.toFixed(3)} ${tuning.hue} / ${dark ? 0.22 : 0.12})`,
  } as CSSProperties;
}

function cssBlock(selector: string, lightness: number, tuning: Tuning, dark: boolean) {
  const values = variables(lightness, tuning, dark);

  return `${selector} {\n${Object.entries(values)
    .map(([name, value]) => `  ${name}: ${String(value)};`)
    .join("\n")}\n}`;
}

function SliderField({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid gap-1.5">
      <span className="flex items-center justify-between text-xs">
        <span>{label}</span>
        <span className="font-mono text-fd-muted-foreground">{display}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1.5 w-full cursor-pointer accent-fd-primary"
      />
    </label>
  );
}

export function DevThemePanel() {
  const { resolvedTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tuning, setTuning] = useState<Tuning>(defaults);
  const [scrollMode, setScrollMode] = useState<ScrollModeId>(defaultScrollMode);

  useEffect(() => {
    setScrollMode(readScrollMode());

    const stored = window.localStorage.getItem(storageKey);
    if (!stored) return;

    try {
      setTuning({ ...defaults, ...JSON.parse(stored) });
      setActive(true);
    } catch {
      window.localStorage.removeItem(storageKey);
    }
  }, []);

  useEffect(() => {
    const style = document.documentElement.style;
    if (!active) {
      for (const name of cssVariables) style.removeProperty(name);
      return;
    }

    const dark = resolvedTheme === "dark";
    const lightness = dark ? tuning.dark : tuning.light;

    for (const [name, value] of Object.entries(variables(lightness, tuning, dark))) {
      style.setProperty(name, String(value));
    }

    window.localStorage.setItem(storageKey, JSON.stringify(tuning));

    return () => {
      for (const name of cssVariables) style.removeProperty(name);
    };
  }, [active, resolvedTheme, tuning]);

  async function copyCss() {
    const css = [
      cssBlock(":root", tuning.light, tuning, false),
      cssBlock(".dark", tuning.dark, tuning, true),
    ].join("\n\n");

    await navigator.clipboard.writeText(css);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  function reset() {
    setTuning(defaults);
  }

  function toggleOverrides() {
    if (active) {
      setActive(false);
      window.localStorage.removeItem(storageKey);
      return;
    }

    setActive(true);
  }

  function updateTuning(update: (current: Tuning) => Tuning) {
    setActive(true);
    setTuning(update);
  }

  return (
    <div className="fixed end-4 bottom-4 z-[100] print:hidden">
      {open ? (
        <div className="w-[min(22rem,calc(100vw-2rem))] rounded-2xl border bg-fd-popover/95 p-4 text-fd-popover-foreground shadow-2xl backdrop-blur-xl">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                开发调试
                <span className="rounded-full bg-fd-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-fd-primary">
                  DEV
                </span>
              </div>
              <p className="mt-1 text-xs text-fd-muted-foreground">调整滚动模式与 OKLCH 主题色。</p>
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

          <div className="grid grid-cols-3 gap-1.5">
            {presets.map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() => {
                  setActive(true);
                  setTuning(preset);
                }}
                className={cn(
                  "rounded-md border px-2 py-1.5 text-xs transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
                  tuning.hue === preset.hue && tuning.chroma === preset.chroma
                    ? "border-fd-primary/40 bg-fd-primary/10 text-fd-primary"
                    : "text-fd-muted-foreground",
                )}
              >
                {preset.name}
              </button>
            ))}
          </div>

          <div className="my-4 flex gap-2">
            {[
              ["浅色", tuning.light, false],
              ["深色", tuning.dark, true],
            ].map(([label, lightness, dark]) => (
              <div
                key={String(label)}
                className="flex-1 rounded-lg border p-2 text-xs font-medium"
                style={{
                  background: color(lightness as number, tuning),
                  color: foreground(lightness as number),
                  borderColor: `oklch(${Number(lightness).toFixed(3)} ${tuning.chroma.toFixed(3)} ${tuning.hue} / 0.35)`,
                  opacity: dark && resolvedTheme !== "dark" ? 0.65 : 1,
                }}
              >
                {String(label)}
              </div>
            ))}
          </div>

          <div className="grid gap-3">
            <SliderField
              label="Hue"
              value={tuning.hue}
              min={0}
              max={360}
              step={1}
              display={`${tuning.hue}°`}
              onChange={(hue) => updateTuning((current) => ({ ...current, hue }))}
            />
            <SliderField
              label="Chroma"
              value={tuning.chroma}
              min={0}
              max={0.3}
              step={0.005}
              display={tuning.chroma.toFixed(3)}
              onChange={(chroma) => updateTuning((current) => ({ ...current, chroma }))}
            />
            <SliderField
              label="Lightness · 浅色"
              value={tuning.light}
              min={0.05}
              max={0.95}
              step={0.01}
              display={tuning.light.toFixed(2)}
              onChange={(light) => updateTuning((current) => ({ ...current, light }))}
            />
            <SliderField
              label="Lightness · 深色"
              value={tuning.dark}
              min={0.05}
              max={0.98}
              step={0.01}
              display={tuning.dark.toFixed(2)}
              onChange={(dark) => updateTuning((current) => ({ ...current, dark }))}
            />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={reset}
              className="flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
            >
              <RotateCcwIcon className="size-3.5" />
              重置
            </button>
            <button
              type="button"
              onClick={copyCss}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-fd-primary px-2 py-2 text-xs text-fd-primary-foreground transition-opacity hover:opacity-90"
            >
              {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
              {copied ? "已复制" : "复制 CSS"}
            </button>
          </div>
          <button
            type="button"
            onClick={toggleOverrides}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
          >
            <PowerIcon className="size-3.5" />
            {active ? "关闭主题覆盖" : "启用主题覆盖"}
          </button>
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
