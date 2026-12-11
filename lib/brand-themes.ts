// Brand gradient presets for the animated site wordmark.
export const brandThemes = [
  {
    id: "classic",
    name: "经典蓝紫",
    swatches: ["#2d6dff", "#35c9ff", "#7a68ff"],
  },
  {
    id: "blue-gold",
    name: "蓝金",
    swatches: ["#2d6dff", "#35c9ff", "#e8b923"],
  },
  {
    id: "emerald",
    name: "翡翠绿",
    swatches: ["#0f766e", "#10b981", "#84cc16"],
  },
  {
    id: "sunset",
    name: "日落",
    swatches: ["#f97316", "#fb7185", "#facc15"],
  },
  {
    id: "aurora",
    name: "极光",
    swatches: ["#00c2a8", "#4cc9f0", "#b388ff"],
  },
  {
    id: "cyber",
    name: "赛博",
    swatches: ["#00f5d4", "#00bbf9", "#f15bb5"],
  },
  {
    id: "candy",
    name: "糖果",
    swatches: ["#ff6ec7", "#ffd166", "#6ee7ff"],
  },
  {
    id: "red-gold",
    name: "赤金",
    swatches: ["#b91c1c", "#f97316", "#facc15"],
  },
  {
    id: "violet",
    name: "紫霞",
    swatches: ["#7c3aed", "#c084fc", "#f0abfc"],
  },
] as const;

export type BrandThemeId = (typeof brandThemes)[number]["id"];

const brandThemeIds = new Set<string>(brandThemes.map((theme) => theme.id));

export function isBrandThemeId(value: string): value is BrandThemeId {
  return brandThemeIds.has(value);
}
