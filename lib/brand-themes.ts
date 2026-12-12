// Brand gradient presets for the animated site wordmark.
export const brandThemes = [
  {
    id: "classic",
    name: "经典蓝紫",
    nameEn: "Classic",
    swatches: ["#2d6dff", "#35c9ff", "#7a68ff"],
  },
  {
    id: "emerald",
    name: "翡翠绿",
    nameEn: "Emerald",
    swatches: ["#0f766e", "#10b981", "#84cc16"],
  },
  {
    id: "sunset",
    name: "日落",
    nameEn: "Sunset",
    swatches: ["#f97316", "#fb7185", "#facc15"],
  },
  {
    id: "aurora",
    name: "极光",
    nameEn: "Aurora",
    swatches: ["#00c2a8", "#4cc9f0", "#b388ff"],
  },
  {
    id: "cyber",
    name: "赛博",
    nameEn: "Cyber",
    swatches: ["#00f5d4", "#00bbf9", "#f15bb5"],
  },
  {
    id: "candy",
    name: "糖果",
    nameEn: "Candy",
    swatches: ["#ff6ec7", "#ffd166", "#6ee7ff"],
  },
  {
    id: "red-gold",
    name: "赤金",
    nameEn: "Red Gold",
    swatches: ["#b91c1c", "#f97316", "#facc15"],
  },
  {
    id: "violet",
    name: "紫霞",
    nameEn: "Violet Glow",
    swatches: ["#7c3aed", "#c084fc", "#f0abfc"],
  },
] as const;

export type BrandThemeId = (typeof brandThemes)[number]["id"];
export type BrandThemeSelection = BrandThemeId | false;

const brandThemeIds = new Set<string>(brandThemes.map((theme) => theme.id));

export function isBrandThemeId(value: string): value is BrandThemeId {
  return brandThemeIds.has(value);
}

export function isBrandThemeSelection(value: unknown): value is BrandThemeSelection {
  return value === false || (typeof value === "string" && isBrandThemeId(value));
}
