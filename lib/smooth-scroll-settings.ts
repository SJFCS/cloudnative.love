export const scrollModes = [
  { id: "off", label: "关闭" },
  { id: "lerp", label: "lerp" },
  { id: "duration", label: "duration" },
] as const;

export type ScrollModeId = (typeof scrollModes)[number]["id"];

export const scrollValueRanges = {
  lerp: { min: 0.01, max: 1, step: 0.01, defaultValue: 0.1 },
  duration: { min: 0.1, max: 5, step: 0.1, defaultValue: 1.2 },
} as const;

export type ScrollValueMode = keyof typeof scrollValueRanges;

export type ScrollSettings = {
  mode: ScrollModeId;
  value: number;
};

const settingsEvent = "cloudnative-love:smooth-scroll-settings";
const modeIds = new Set<string>(scrollModes.map((mode) => mode.id));

export const defaultScrollMode: ScrollModeId = "lerp";
export const defaultScrollValue = scrollValueRanges.lerp.defaultValue;

const easeOutExpo = (t: number) => Math.min(1, 1.001 - 2 ** (-10 * t));

export type ScrollConfig = { lerp: number } | { duration: number; easing: (t: number) => number };

export function isScrollModeId(value: string): value is ScrollModeId {
  return modeIds.has(value);
}

export function isScrollValueMode(mode: ScrollModeId): mode is ScrollValueMode {
  return mode !== "off";
}

export function isScrollValueValid(mode: ScrollModeId, value: number): boolean {
  if (!Number.isFinite(value) || value < 0) return false;
  if (!isScrollValueMode(mode)) return true;

  const range = scrollValueRanges[mode];
  return value >= range.min && value <= range.max;
}

export function clampScrollValue(mode: ScrollModeId, value: number): number {
  if (!isScrollValueMode(mode)) return Math.max(0, value);

  const range = scrollValueRanges[mode];
  return Math.min(range.max, Math.max(range.min, value));
}

export function applyScrollSettings(settings: ScrollSettings) {
  window.dispatchEvent(new CustomEvent<ScrollSettings>(settingsEvent, { detail: settings }));
}

export function subscribeScrollSettings(listener: (settings: ScrollSettings) => void) {
  const onChange = (event: Event) => {
    const settings = (event as CustomEvent<unknown>).detail;
    if (
      !settings ||
      typeof settings !== "object" ||
      !("mode" in settings) ||
      !("value" in settings)
    ) {
      return;
    }

    if (
      typeof settings.mode === "string" &&
      isScrollModeId(settings.mode) &&
      typeof settings.value === "number" &&
      isScrollValueValid(settings.mode, settings.value)
    ) {
      listener({ mode: settings.mode, value: settings.value });
    }
  };

  window.addEventListener(settingsEvent, onChange);

  return () => {
    window.removeEventListener(settingsEvent, onChange);
  };
}

export function resolveScrollConfig(mode: ScrollModeId, value: number): ScrollConfig | null {
  if (mode === "off") return null;
  if (mode === "duration") return { duration: value, easing: easeOutExpo };
  return { lerp: value };
}
