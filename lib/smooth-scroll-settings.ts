export const scrollModes = [
  { id: "off", label: "关闭" },
  { id: "lerp-0.08", label: "lerp 0.08" },
  { id: "lerp-0.1", label: "lerp 0.10" },
  { id: "lerp-0.12", label: "lerp 0.12" },
  { id: "duration-0.8", label: "duration 0.8" },
  { id: "duration-1", label: "duration 1.0" },
  { id: "duration-1.2", label: "duration 1.2" },
] as const;

export type ScrollModeId = (typeof scrollModes)[number]["id"];

const storageKey = "cloudnative-love:smooth-scroll-mode";
const changeEvent = "cloudnative-love:smooth-scroll-mode";
const modeIds = new Set<string>(scrollModes.map((mode) => mode.id));

export const defaultScrollMode: ScrollModeId = "lerp-0.1";

const easeOutExpo = (t: number) => Math.min(1, 1.001 - 2 ** (-10 * t));

export type ScrollConfig = { lerp: number } | { duration: number; easing: (t: number) => number };

export function readScrollMode(): ScrollModeId {
  if (typeof window === "undefined") return defaultScrollMode;

  const stored = window.localStorage.getItem(storageKey);
  return stored && modeIds.has(stored) ? (stored as ScrollModeId) : defaultScrollMode;
}

export function writeScrollMode(mode: ScrollModeId) {
  window.localStorage.setItem(storageKey, mode);
  window.dispatchEvent(new Event(changeEvent));
}

export function subscribeScrollMode(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey) listener();
  };

  window.addEventListener(changeEvent, listener);
  window.addEventListener("storage", onStorage);

  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function resolveScrollConfig(mode: ScrollModeId): ScrollConfig | null {
  switch (mode) {
    case "off":
      return null;
    case "lerp-0.08":
      return { lerp: 0.08 };
    case "lerp-0.12":
      return { lerp: 0.12 };
    case "duration-0.8":
      return { duration: 0.8, easing: easeOutExpo };
    case "duration-1":
      return { duration: 1, easing: easeOutExpo };
    case "duration-1.2":
      return { duration: 1.2, easing: easeOutExpo };
    default:
      return { lerp: 0.1 };
  }
}
