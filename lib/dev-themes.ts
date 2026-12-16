// Theme ids must match a `:root[data-dev-theme="..."]` block in app/dev-themes.css.
export const devThemes = [
  {
    id: "neutral",
    name: "中性",
    nameEn: "Neutral",
    primary: { light: "hsl(0, 0%, 9%)", dark: "hsl(0, 0%, 98%)" },
  },
  {
    id: "black",
    name: "黑白",
    nameEn: "Black & White",
    primary: { light: "hsl(0, 0%, 9%)", dark: "hsl(0, 0%, 98%)" },
  },
  {
    id: "amber",
    name: "琥珀",
    nameEn: "Amber",
    primary: { light: "hsl(18, 65%, 44%)", dark: "hsl(18, 75%, 66%)" },
  },
  {
    id: "aspen",
    name: "白杨",
    nameEn: "Aspen",
    primary: { light: "hsl(80, 90%, 23%)", dark: "hsl(80, 60%, 55%)" },
  },
  {
    id: "catppuccin",
    name: "猫布奇诺",
    nameEn: "Catppuccin",
    primary: { light: "hsl(266, 85%, 53%)", dark: "hsl(267, 84%, 81%)" },
  },
  {
    id: "dusk",
    name: "暮色",
    nameEn: "Dusk",
    primary: { light: "hsl(340, 40%, 41%)", dark: "hsl(340, 100%, 90%)" },
  },
  {
    id: "emerald",
    name: "翡翠",
    nameEn: "Emerald",
    primary: { light: "hsl(168, 90%, 23.5%)", dark: "hsl(168, 70%, 60%)" },
  },
  {
    id: "ocean",
    name: "海洋",
    nameEn: "Ocean",
    primary: { light: "hsl(210, 80%, 20.2%)", dark: "hsl(205, 100%, 85%)" },
  },
  {
    id: "purple",
    name: "紫罗兰",
    nameEn: "Violet",
    primary: { light: "hsl(270, 100%, 46.5%)", dark: "hsl(270, 100%, 86%)" },
  },
  {
    id: "ruby",
    name: "红宝石",
    nameEn: "Ruby",
    primary: { light: "hsl(348, 85%, 43%)", dark: "hsl(348, 90%, 62.5%)" },
  },
  {
    id: "solar",
    name: "日光",
    nameEn: "Solar",
    primary: {
      light: "oklch(0.487 0.083 262.691)",
      dark: "oklch(0.902 0.0461 259.51)",
    },
  },
  {
    id: "vitepress",
    name: "VitePress",
    nameEn: "VitePress",
    primary: { light: "hsl(226, 55%, 45%)", dark: "hsl(234, 100%, 83%)" },
  },
] as const;

export type DevThemeId = (typeof devThemes)[number]["id"];

const devThemeIds = new Set<string>(devThemes.map((theme) => theme.id));

export function isDevThemeId(value: string): value is DevThemeId {
  return devThemeIds.has(value);
}
