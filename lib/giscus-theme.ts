const lightFallback = {
  background: "#f6f6f6",
  card: "#f1f1f1",
  cardForeground: "#0a0a0a",
  popover: "#fafafa",
  muted: "#ededed",
  mutedForeground: "#636363",
  border: "rgba(0, 0, 0, 0.12)",
  primary: "#171717",
  primaryForeground: "#fafafa",
  secondary: "#ededed",
  accent: "rgba(0, 0, 0, 0.08)",
  ring: "#a3a3a3",
};

const darkFallback = {
  background: "#121212",
  card: "#191919",
  cardForeground: "#ebebeb",
  popover: "#1d1d1d",
  muted: "#202020",
  mutedForeground: "#b8b8b8",
  border: "rgba(255, 255, 255, 0.12)",
  primary: "#fafafa",
  primaryForeground: "#171717",
  secondary: "#202020",
  accent: "rgba(255, 255, 255, 0.12)",
  ring: "#8c8c8c",
};

const semantic = {
  light: {
    success: "#1a7f37",
    attention: "#9a6700",
    danger: "#cf222e",
  },
  dark: {
    success: "#3fb950",
    attention: "#d29922",
    danger: "#f85149",
  },
};

export function createGiscusThemeUrl(root: HTMLElement) {
  const dark = root.classList.contains("dark");
  const fallback = dark ? darkFallback : lightFallback;
  const styles = getComputedStyle(root);
  const color = (property: string, fallbackValue: string) => {
    const value = styles.getPropertyValue(property).trim();
    return value && !/[;{}]/.test(value) ? value : fallbackValue;
  };
  const palette = {
    background: color("--color-fd-background", fallback.background),
    card: color("--color-fd-card", fallback.card),
    cardForeground: color("--color-fd-card-foreground", fallback.cardForeground),
    popover: color("--color-fd-popover", fallback.popover),
    muted: color("--color-fd-muted", fallback.muted),
    mutedForeground: color("--color-fd-muted-foreground", fallback.mutedForeground),
    border: color("--color-fd-border", fallback.border),
    primary: color("--color-fd-primary", fallback.primary),
    primaryForeground: color("--color-fd-primary-foreground", fallback.primaryForeground),
    secondary: color("--color-fd-secondary", fallback.secondary),
    accent: color("--color-fd-accent", fallback.accent),
    ring: color("--color-fd-ring", fallback.ring),
    ...semantic[dark ? "dark" : "light"],
  };
  const alpha = (value: string, percent: number) =>
    `color-mix(in srgb, ${value} ${percent}%, transparent)`;
  const css = `main{${[
    ["--color-prettylights-syntax-comment", palette.mutedForeground],
    ["--color-prettylights-syntax-constant", palette.primary],
    ["--color-prettylights-syntax-entity", palette.primary],
    ["--color-prettylights-syntax-storage-modifier-import", palette.ring],
    ["--color-prettylights-syntax-entity-tag", palette.primary],
    ["--color-prettylights-syntax-keyword", palette.ring],
    ["--color-prettylights-syntax-string", palette.success],
    ["--color-prettylights-syntax-variable", palette.ring],
    ["--color-prettylights-syntax-invalid-illegal-text", palette.danger],
    ["--color-prettylights-syntax-invalid-illegal-bg", alpha(palette.danger, 15)],
    ["--color-prettylights-syntax-markup-heading", palette.primary],
    ["--color-prettylights-syntax-markup-italic", palette.attention],
    ["--color-prettylights-syntax-markup-bold", palette.attention],
    ["--color-prettylights-syntax-markup-deleted-text", palette.cardForeground],
    ["--color-prettylights-syntax-markup-deleted-bg", alpha(palette.danger, 15)],
    ["--color-prettylights-syntax-markup-inserted-text", palette.cardForeground],
    ["--color-prettylights-syntax-markup-inserted-bg", alpha(palette.success, 15)],
    ["--color-prettylights-syntax-markup-changed-text", palette.cardForeground],
    ["--color-prettylights-syntax-markup-changed-bg", alpha(palette.attention, 15)],
    ["--color-prettylights-syntax-markup-ignored-text", palette.mutedForeground],
    ["--color-btn-text", palette.cardForeground],
    ["--color-btn-bg", palette.secondary],
    ["--color-btn-border", palette.border],
    ["--color-btn-hover-bg", palette.accent],
    ["--color-btn-hover-border", palette.ring],
    ["--color-btn-active-bg", palette.accent],
    ["--color-btn-selected-bg", palette.accent],
    ["--color-btn-counter-bg", palette.accent],
    ["--color-btn-outline-text", palette.primary],
    ["--color-btn-shadow", "0 0 #0000"],
    ["--color-btn-inset-shadow", "0 0 #0000"],
    ["--color-btn-primary-text", palette.primaryForeground],
    ["--color-btn-primary-bg", palette.primary],
    ["--color-btn-primary-border", "transparent"],
    ["--color-btn-primary-shadow", "0 0 #0000"],
    ["--color-btn-primary-inset-shadow", "0 0 #0000"],
    ["--color-btn-primary-hover-bg", palette.ring],
    ["--color-btn-primary-hover-border", palette.ring],
    ["--color-btn-primary-selected-bg", palette.ring],
    ["--color-btn-primary-selected-shadow", "0 0 #0000"],
    ["--color-btn-primary-disabled-text", palette.mutedForeground],
    ["--color-btn-primary-disabled-bg", alpha(palette.primary, 40)],
    ["--color-btn-primary-disabled-border", "transparent"],
    ["--color-action-list-item-default-hover-bg", palette.accent],
    ["--color-segmented-control-bg", palette.secondary],
    ["--color-segmented-control-button-bg", palette.card],
    ["--color-segmented-control-button-selected-border", palette.ring],
    ["--color-fg-default", palette.cardForeground],
    ["--color-fg-muted", palette.mutedForeground],
    ["--color-fg-subtle", palette.mutedForeground],
    ["--color-canvas-default", palette.card],
    ["--color-canvas-overlay", palette.popover],
    ["--color-canvas-inset", palette.background],
    ["--color-canvas-subtle", palette.background],
    ["--color-border-default", palette.border],
    ["--color-border-muted", palette.border],
    ["--color-neutral-muted", palette.accent],
    ["--color-accent-fg", palette.primary],
    ["--color-accent-emphasis", palette.primary],
    ["--color-accent-muted", alpha(palette.primary, 40)],
    ["--color-accent-subtle", alpha(palette.primary, 12)],
    ["--color-success-fg", palette.success],
    ["--color-attention-fg", palette.attention],
    ["--color-attention-muted", alpha(palette.attention, 40)],
    ["--color-attention-subtle", alpha(palette.attention, 12)],
    ["--color-danger-fg", palette.danger],
    ["--color-danger-muted", alpha(palette.danger, 40)],
    ["--color-danger-subtle", alpha(palette.danger, 12)],
    ["--color-primer-shadow-inset", "0 0 #0000"],
    ["--color-scale-gray-7", palette.accent],
    ["--color-scale-blue-8", palette.ring],
    ["--color-social-reaction-bg-hover", palette.accent],
    ["--color-social-reaction-bg-reacted-hover", alpha(palette.primary, 20)],
  ]
    .map(([name, value]) => `${name}:${value}`)
    .join(";")}}main .gsc-comment-box-textarea::placeholder{color:${palette.mutedForeground}}`;

  return `data:text/css;charset=utf-8,${encodeURIComponent(css)}`;
}
