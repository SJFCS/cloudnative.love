import { constants } from "node:fs";
import { access, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ImageResponseOptions } from "next/server";
import { fixed, OG_HEIGHT, OG_WIDTH, type OgPalette, seededRandom } from "./background-utils";
import {
  type ExtraComposition,
  extraCompositionArt,
  extraCompositions,
} from "./extra-compositions";

type BaseComposition =
  | "blueprint"
  | "dotMatrix"
  | "starfield"
  | "squareGrid"
  | "horizon"
  | "beams"
  | "halo"
  | "network";

export type Composition = BaseComposition | ExtraComposition;

const palettes: OgPalette[] = [
  {
    from: "#07111f",
    via: "#0d233a",
    to: "#12364a",
    grid: "rgba(125, 211, 252, 0.11)",
    accent: "#67e8f9",
    secondary: "#a78bfa",
    glow: "#22d3ee",
    text: "#f0f9ff",
    muted: "#a9c7df",
  },
  {
    from: "#160f2b",
    via: "#24163f",
    to: "#3a1d4f",
    grid: "rgba(244, 114, 182, 0.10)",
    accent: "#f0abfc",
    secondary: "#60a5fa",
    glow: "#c084fc",
    text: "#fdf4ff",
    muted: "#d8b9e8",
  },
  {
    from: "#071915",
    via: "#0d2b22",
    to: "#173b2d",
    grid: "rgba(94, 234, 212, 0.10)",
    accent: "#5eead4",
    secondary: "#fbbf24",
    glow: "#2dd4bf",
    text: "#ecfdf5",
    muted: "#a7d9c8",
  },
  {
    from: "#1c0f12",
    via: "#32171c",
    to: "#4a2024",
    grid: "rgba(251, 113, 133, 0.10)",
    accent: "#fb7185",
    secondary: "#f59e0b",
    glow: "#f43f5e",
    text: "#fff1f2",
    muted: "#e7b8bf",
  },
  {
    from: "#0b1322",
    via: "#142444",
    to: "#1c3157",
    grid: "rgba(147, 197, 253, 0.11)",
    accent: "#93c5fd",
    secondary: "#f472b6",
    glow: "#60a5fa",
    text: "#eff6ff",
    muted: "#b6ccec",
  },
];

const baseCompositions: BaseComposition[] = [
  "blueprint",
  "dotMatrix",
  "starfield",
  "squareGrid",
  "horizon",
  "beams",
  "halo",
  "network",
];

export const ogCompositions: Composition[] = [...baseCompositions, ...extraCompositions];

export interface OgImageContent {
  /** Stable page identity, normally the localized page URL. */
  seed: string;
  title: string;
  description?: string;
  site: string;
  composition?: Composition;
  palette?: number;
}

export interface OgVisual {
  hash: number;
  composition: Composition;
  palette: OgPalette;
}

export function stableHash(value: string): number {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

export function selectOgVisual(
  seed: string,
  options: Pick<OgImageContent, "composition" | "palette"> = {},
): OgVisual {
  const hash = stableHash(seed);
  const paletteIndex =
    options.palette === undefined
      ? hash % palettes.length
      : Math.abs(Math.trunc(options.palette)) % palettes.length;

  return {
    hash,
    palette: palettes[paletteIndex],
    composition:
      options.composition ??
      ogCompositions[Math.floor(hash / palettes.length) % ogCompositions.length],
  };
}

function haloComposition(palette: OgPalette, hash: number) {
  const centerX = 902 + ((hash >>> 4) % 61) - 30;
  const centerY = 302 + ((hash >>> 9) % 41) - 20;
  const baseRotation = (hash % 90) - 45;
  const arcs = Array.from({ length: 6 }, (_, index) => {
    const radius = 82 + index * 49;
    const circumference = 2 * Math.PI * radius;
    const fraction = 0.13 + ((hash >>> (index * 2)) % 13) / 100 + index * 0.012;
    const length = circumference * fraction;
    const rotation = baseRotation + index * 53 + (hash % 23);
    const color = index === 2 ? "url(#beam)" : index % 2 === 0 ? palette.accent : palette.secondary;
    const opacity = 0.5 - index * 0.05;
    const width = index === 0 ? 2.8 : index < 3 ? 1.7 : 1;

    return `<circle cx="${centerX}" cy="${centerY}" r="${radius}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-dasharray="${length.toFixed(1)} ${(circumference - length).toFixed(1)}" transform="rotate(${rotation} ${centerX} ${centerY})" opacity="${opacity.toFixed(2)}" />`;
  }).join("");
  const orbitDots = Array.from({ length: 56 }, (_, index) => {
    if ((index + hash) % 9 === 0) return "";

    const angle = (index / 56) * Math.PI * 2 + (baseRotation * Math.PI) / 180;
    const radius = 252 + ((hash >>> (index % 16)) % 17);
    const x = centerX + Math.cos(angle) * radius;
    const y = centerY + Math.sin(angle) * radius * 0.68;
    const dotRadius = index % 7 === 0 ? 3 : 1.4;
    const opacity = index % 5 === 0 ? 0.62 : 0.28;

    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${dotRadius}" fill="${index % 4 === 0 ? palette.secondary : palette.accent}" opacity="${opacity}" />`;
  }).join("");
  const rays = Array.from({ length: 8 }, (_, index) => {
    const angle = ((index * 45 + baseRotation) * Math.PI) / 180;
    const innerRadius = 54;
    const outerRadius = 104 + ((hash >>> index) % 62);
    const x1 = centerX + Math.cos(angle) * innerRadius;
    const y1 = centerY + Math.sin(angle) * innerRadius;
    const x2 = centerX + Math.cos(angle) * outerRadius;
    const y2 = centerY + Math.sin(angle) * outerRadius;

    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${palette.text}" stroke-width="1" opacity="0.13" />`;
  }).join("");
  const satelliteAngle = ((baseRotation + 38) * Math.PI) / 180;
  const satelliteX = centerX + Math.cos(satelliteAngle) * 252;
  const satelliteY = centerY + Math.sin(satelliteAngle) * 172;

  return `
    <ellipse cx="${centerX}" cy="${centerY}" rx="390" ry="310" fill="url(#glowA)" />
    <circle cx="${centerX}" cy="${centerY}" r="224" fill="url(#coreGlow)" />
    ${rays}
    ${arcs}
    ${orbitDots}
    <circle cx="${centerX}" cy="${centerY}" r="74" fill="none" stroke="url(#beam)" stroke-width="2.4" opacity="0.56" />
    <circle cx="${centerX}" cy="${centerY}" r="36" fill="${palette.glow}" opacity="0.16" />
    <circle cx="${centerX}" cy="${centerY}" r="16" fill="${palette.accent}" opacity="0.9" />
    <circle cx="${centerX}" cy="${centerY}" r="4.5" fill="${palette.text}" />
    <circle cx="${satelliteX.toFixed(1)}" cy="${satelliteY.toFixed(1)}" r="8" fill="${palette.accent}" />
    <circle cx="${satelliteX.toFixed(1)}" cy="${satelliteY.toFixed(1)}" r="28" fill="${palette.glow}" opacity="0.12" />
  `;
}

function networkComposition(palette: OgPalette, hash: number) {
  const nodes: Array<[number, number]> = [
    [462, 108],
    [606, 62],
    [758, 142],
    [930, 78],
    [1092, 116],
    [1164, 242],
    [506, 304],
    [670, 262],
    [828, 332],
    [986, 272],
    [1120, 386],
    [576, 474],
    [742, 520],
    [902, 470],
    [1046, 548],
    [1142, 500],
  ].map(([x, y], index) => {
    const offsetX = ((hash >>> (index * 3)) % 19) - 9;
    const offsetY = ((hash >>> (index * 3 + 1)) % 17) - 8;
    return [x + offsetX, y + offsetY];
  });
  const edges = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [4, 5],
    [5, 10],
    [10, 9],
    [9, 8],
    [8, 7],
    [7, 6],
    [6, 0],
    [2, 8],
    [3, 9],
    [4, 10],
    [7, 11],
    [8, 12],
    [9, 13],
    [11, 12],
    [12, 13],
    [10, 14],
    [14, 15],
  ] as const;
  const primaryLinks = edges
    .map(([from, to], index) => {
      const [x1, y1] = nodes[from];
      const [x2, y2] = nodes[to];
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${index % 4 === 0 ? palette.accent : palette.secondary}" stroke-width="${index % 4 === 0 ? 1.4 : 1}" opacity="${index % 4 === 0 ? 0.28 : 0.16}" />`;
    })
    .join("");
  const longLinks = [
    [0, 6],
    [1, 7],
    [5, 15],
    [8, 13],
    [12, 14],
  ]
    .map(([from, to]) => {
      const [x1, y1] = nodes[from];
      const [x2, y2] = nodes[to];
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${palette.accent}" stroke-width="1" stroke-dasharray="4 9" opacity="0.1" />`;
    })
    .join("");
  const dots = nodes
    .map(
      ([x, y], index) => `
        <circle cx="${x}" cy="${y}" r="${index % 5 === 0 ? 8 : 4 + (index % 3) * 1.5}" fill="${index % 2 === 0 ? palette.accent : palette.secondary}" opacity="${index % 5 === 0 ? 0.9 : 0.7}" />
        <circle cx="${x}" cy="${y}" r="${index % 5 === 0 ? 34 : 20}" fill="${index % 2 === 0 ? palette.glow : palette.secondary}" opacity="${index % 5 === 0 ? 0.1 : 0.035}" />
      `,
    )
    .join("");

  return `${longLinks}${primaryLinks}${dots}`;
}

function blueprintComposition(palette: OgPalette, hash: number) {
  const centerX = 900 + ((hash >>> 4) % 61) - 30;
  const centerY = 302 + ((hash >>> 9) % 41) - 20;
  const angle = (hash % 15) - 7;
  const tickOffset = 82 + ((hash >>> 13) % 29);

  return `
    <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#gridFine)" opacity="0.55" />
    <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#gridMajor)" opacity="0.5" />
    <g transform="translate(${centerX} ${centerY}) rotate(${angle})">
      <circle r="64" fill="none" stroke="${palette.accent}" stroke-width="1.5" opacity="0.42" />
      <circle r="148" fill="none" stroke="${palette.secondary}" stroke-width="1.2" stroke-dasharray="7 11" opacity="0.34" />
      <circle r="240" fill="none" stroke="${palette.accent}" stroke-width="1" opacity="0.22" />
      <circle r="344" fill="none" stroke="${palette.secondary}" stroke-width="1" opacity="0.14" />
      <path d="M-380 0H380M0 -260V260" stroke="${palette.accent}" stroke-width="1" stroke-dasharray="3 9" opacity="0.32" />
      <path d="M-${tickOffset} -10V10M${tickOffset} -10V10M-10 -${tickOffset}H10M-10 ${tickOffset}H10" stroke="${palette.text}" stroke-width="1.2" opacity="0.34" />
      <circle r="10" fill="${palette.accent}" opacity="0.9" />
      <circle r="34" fill="${palette.glow}" opacity="0.12" />
    </g>
    <g stroke="${palette.secondary}" opacity="0.2">
      <path d="M620 0L1200 520" stroke-width="1.2" />
      <path d="M760 0L1200 412" stroke-width="1" stroke-dasharray="4 10" />
    </g>
    <g stroke="${palette.text}" opacity="0.12">
      <path d="M56 506H226M56 520H184M56 534H250" stroke-width="1" />
      <path d="M1084 100H1152M1100 116H1152M1116 132H1152" stroke-width="1" />
    </g>
    <g fill="${palette.accent}" opacity="0.72">
      <circle cx="${centerX + 148}" cy="${centerY}" r="5" />
      <circle cx="${centerX - 240}" cy="${centerY}" r="4" />
      <circle cx="${centerX}" cy="${centerY - 344}" r="3.5" />
    </g>
  `;
}

function dotMatrixComposition(palette: OgPalette, hash: number) {
  const random = seededRandom(hash ^ 0x9e3779b9);
  const bloomX = 940 + ((hash >>> 5) % 51) - 25;
  const bloomY = 300 + ((hash >>> 11) % 41) - 20;
  const dots: string[] = [];

  for (let y = 38; y < 606; y += 24) {
    for (let x = 552; x < 1184; x += 24) {
      const dx = (x - bloomX) / 390;
      const dy = (y - bloomY) / 285;
      const distance = Math.sqrt(dx * dx + dy * dy);
      const wave = 0.5 + 0.5 * Math.cos(distance * 13 + (hash % 29) * 0.11);
      const intensity = Math.max(0, 1 - distance) * 0.72 + wave * 0.22;
      if (intensity < 0.12) continue;

      const jitterX = (random() - 0.5) * 3.2;
      const jitterY = (random() - 0.5) * 3.2;
      const color = intensity > 0.58 ? palette.accent : palette.secondary;
      dots.push(
        `<circle cx="${(x + jitterX).toFixed(1)}" cy="${(y + jitterY).toFixed(1)}" r="${(1 + intensity * 2.8).toFixed(2)}" fill="${color}" opacity="${(0.08 + intensity * 0.5).toFixed(2)}" />`,
      );
    }
  }

  return `
    <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#dots)" opacity="0.5" />
    <ellipse cx="${bloomX}" cy="${bloomY}" rx="350" ry="260" fill="url(#glowA)" />
    ${dots.join("")}
    <g fill="none" stroke="${palette.accent}" opacity="0.26">
      <circle cx="${bloomX}" cy="${bloomY}" r="118" stroke-width="1.5" />
      <circle cx="${bloomX}" cy="${bloomY}" r="236" stroke-width="1" stroke-dasharray="5 10" />
      <path d="M${bloomX - 310} ${bloomY}H${bloomX + 310}M${bloomX} ${bloomY - 210}V${bloomY + 210}" stroke-width="1" stroke-dasharray="3 8" />
    </g>
    <circle cx="${bloomX}" cy="${bloomY}" r="16" fill="${palette.accent}" opacity="0.85" />
    <circle cx="${bloomX}" cy="${bloomY}" r="48" fill="${palette.glow}" opacity="0.12" />
  `;
}

function starfieldComposition(palette: OgPalette, hash: number) {
  const random = seededRandom(hash ^ 0x85ebca6b);
  const stars = Array.from({ length: 190 }, (_, index) => {
    const x = random() * OG_WIDTH;
    const y = random() * OG_HEIGHT;
    const radius = 0.45 + random() * 1.55;
    const opacity = 0.25 + random() * 0.62;
    return { index, x, y, radius, opacity };
  });
  const constellation = stars.filter((star) => star.x > 650).slice(0, 9);
  const starDots = stars
    .map(
      (star) => `
        <circle cx="${star.x.toFixed(1)}" cy="${star.y.toFixed(1)}" r="${star.radius.toFixed(2)}" fill="${star.index % 5 === 0 ? palette.accent : palette.text}" opacity="${star.opacity.toFixed(2)}" />
        ${star.radius > 1.45 ? `<circle cx="${star.x.toFixed(1)}" cy="${star.y.toFixed(1)}" r="${(star.radius * 8).toFixed(1)}" fill="${palette.glow}" opacity="0.07" />` : ""}
      `,
    )
    .join("");
  const constellationLines = constellation
    .slice(1)
    .map((star, index) => {
      const previous = constellation[index];
      return `<line x1="${previous.x.toFixed(1)}" y1="${previous.y.toFixed(1)}" x2="${star.x.toFixed(1)}" y2="${star.y.toFixed(1)}" stroke="${palette.accent}" stroke-width="1.2" stroke-dasharray="4 7" opacity="0.32" />`;
    })
    .join("");
  const constellationDots = constellation
    .map(
      (star) => `
        <circle cx="${star.x.toFixed(1)}" cy="${star.y.toFixed(1)}" r="4.2" fill="${palette.accent}" />
        <circle cx="${star.x.toFixed(1)}" cy="${star.y.toFixed(1)}" r="18" fill="${palette.glow}" opacity="0.1" />
      `,
    )
    .join("");

  return `
    <ellipse cx="${820 + ((hash >>> 4) % 80)}" cy="${180 + ((hash >>> 10) % 50)}" rx="360" ry="250" fill="url(#glowA)" />
    <ellipse cx="${1080 - ((hash >>> 7) % 60)}" cy="${430 + ((hash >>> 13) % 50)}" rx="310" ry="210" fill="url(#glowB)" />
    <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#dots)" opacity="0.2" />
    ${starDots}
    ${constellationLines}
    ${constellationDots}
    <path d="M760 118L1080 242" stroke="${palette.text}" stroke-width="1.4" opacity="0.18" />
    <path d="M760 118L820 156M760 118L804 92" stroke="${palette.text}" stroke-width="1" opacity="0.12" />
  `;
}

function squareGridComposition(palette: OgPalette, hash: number) {
  const bloomX = 940 + ((hash >>> 5) % 51) - 25;
  const bloomY = 302 + ((hash >>> 11) % 41) - 20;
  const squares: string[] = [];

  for (let y = 48; y < 600; y += 26) {
    for (let x = 500; x < 1180; x += 26) {
      const dx = (x - bloomX) / 360;
      const dy = (y - bloomY) / 260;
      const distance = Math.sqrt(dx * dx + dy * dy);
      const wave = 0.5 + 0.5 * Math.cos(distance * 11 + (hash % 19) * 0.13);
      const intensity = Math.max(0, 1 - distance) * 0.72 + wave * 0.18;
      if (intensity < 0.1) continue;

      const size = 3 + intensity * 17;
      const color = intensity > 0.55 ? palette.accent : palette.secondary;
      squares.push(
        `<rect x="${fixed(x - size / 2)}" y="${fixed(y - size / 2)}" width="${fixed(size)}" height="${fixed(size)}" rx="1.2" fill="${color}" opacity="${(0.06 + intensity * 0.46).toFixed(2)}" />`,
      );
    }
  }

  return `
    <ellipse cx="${bloomX}" cy="${bloomY}" rx="340" ry="260" fill="url(#glowA)" />
    <ellipse cx="${bloomX - 120}" cy="${bloomY + 140}" rx="280" ry="210" fill="url(#glowB)" />
    <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#gridFine)" opacity="0.18" />
    ${squares.join("")}
    <path d="M500 ${bloomY}H1180" stroke="${palette.accent}" stroke-width="1.2" opacity="0.18" />
    <path d="M${bloomX} 48V600" stroke="${palette.secondary}" stroke-width="1" opacity="0.12" />
    <rect x="${bloomX - 22}" y="${bloomY - 22}" width="44" height="44" fill="none" stroke="${palette.text}" stroke-width="1.2" opacity="0.32" />
  `;
}

function horizonComposition(palette: OgPalette, hash: number) {
  const horizonY = 118 + ((hash >>> 4) % 29) - 14;
  const vanishX = 1430 + ((hash >>> 9) % 90);
  const random = seededRandom(hash ^ 0xc2b2ae35);
  const particles = Array.from({ length: 36 }, (_, index) => {
    const x = random() * OG_WIDTH;
    const y = 28 + random() * 430;
    const radius = 0.6 + random() * 1.8;
    const opacity = 0.12 + random() * 0.4;

    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${radius.toFixed(2)}" fill="${index % 5 === 0 ? palette.accent : palette.text}" opacity="${opacity.toFixed(2)}" />`;
  }).join("");
  const verticalGrid = Array.from({ length: 21 }, (_, index) => {
    const bottomX = -280 + index * 105;
    const major = index % 4 === 0;

    return `<line x1="${vanishX}" y1="${horizonY}" x2="${bottomX}" y2="${OG_HEIGHT + 70}" stroke="${major ? palette.accent : palette.text}" stroke-width="${major ? 1.2 : 1}" opacity="${major ? 0.16 : 0.055}" />`;
  }).join("");
  const horizontalGrid = Array.from({ length: 11 }, (_, index) => {
    const progress = (index + 1) / 11;
    const y = horizonY + progress ** 2.35 * (OG_HEIGHT - horizonY + 60);

    return `<path d="M0 ${y.toFixed(1)}C390 ${(y - 7).toFixed(1)}, 820 ${(y + 8).toFixed(1)}, ${OG_WIDTH} ${(y - 4).toFixed(1)}" fill="none" stroke="${palette.accent}" stroke-width="${index < 2 ? 1.2 : 1}" opacity="${(0.045 + progress * 0.12).toFixed(2)}" />`;
  }).join("");
  const streaks = Array.from({ length: 5 }, (_, index) => {
    const y = 286 + index * 44;

    return `<path d="M420 ${y}C640 ${y - 54},820 ${y + 38},${OG_WIDTH + 40} ${y - 60}" fill="none" stroke="${index % 2 === 0 ? palette.accent : palette.secondary}" stroke-width="${index === 2 ? 1.4 : 1}" opacity="0.11" />`;
  }).join("");

  return `
    <ellipse cx="1120" cy="${horizonY + 20}" rx="470" ry="300" fill="url(#glowA)" />
    <ellipse cx="760" cy="520" rx="440" ry="240" fill="url(#glowB)" opacity="0.7" />
    ${particles}
    <path d="M-40 ${horizonY}H1240" stroke="url(#beam)" stroke-width="2" opacity="0.5" />
    <path d="M-40 ${horizonY + 5}H1240" stroke="${palette.text}" stroke-width="1" opacity="0.16" />
    ${streaks}
    ${verticalGrid}
    ${horizontalGrid}
  `;
}

function beamsComposition(palette: OgPalette, hash: number) {
  const angle = -17 + (hash % 11);
  const shift = (hash >>> 6) % 55;
  const layers = [
    { x: 452, width: 138, fill: "url(#beam)", opacity: 0.24, edge: palette.accent },
    { x: 622, width: 74, fill: "url(#beamSecondary)", opacity: 0.2, edge: palette.text },
    { x: 726, width: 156, fill: "url(#beam)", opacity: 0.17, edge: palette.secondary },
    { x: 912, width: 92, fill: "url(#beamSecondary)", opacity: 0.22, edge: palette.accent },
    { x: 1034, width: 132, fill: "url(#beam)", opacity: 0.14, edge: palette.text },
  ]
    .map(
      ({ x, width, fill, opacity, edge }, index) => `
        <path d="M${x + shift} -260L${x + width + shift} -260L${x + width + 300 + shift} 900L${x + 300 + shift} 900Z" fill="${fill}" opacity="${opacity}" />
        <path d="M${x + shift} -260L${x + 300 + shift} 900" stroke="${edge}" stroke-width="${index === 2 ? 1.8 : 1.2}" opacity="0.42" />
        <path d="M${x + width + shift} -260L${x + width + 300 + shift} 900" stroke="${palette.text}" stroke-width="1" opacity="0.18" />
        <path d="M${x + width + shift + 18} -260L${x + width + 318 + shift} 900L${x + width + 300 + shift} 900L${x + shift + 18} -260Z" fill="#020617" opacity="0.22" />
      `,
    )
    .join("");

  return `
    <g transform="translate(600 315) rotate(${angle}) translate(-600 -315)">
      ${layers}
    </g>
    <ellipse cx="${1010 - shift * 0.35}" cy="260" rx="340" ry="270" fill="url(#glowA)" />
    <path d="M650 526H1136M650 542H1044M650 558H1172" stroke="${palette.text}" stroke-width="1" opacity="0.13" />
    <g fill="${palette.accent}" opacity="0.5">
      <circle cx="${430 + shift}" cy="124" r="2.5" />
      <circle cx="${520 + shift}" cy="188" r="2" />
      <circle cx="${1104 - shift}" cy="348" r="3" />
      <circle cx="${1010 - shift}" cy="470" r="2" />
    </g>
  `;
}

function createBackgroundSvg(visual: OgVisual): string {
  const { palette, composition, hash } = visual;
  let compositionArt: string;

  switch (composition) {
    case "blueprint":
      compositionArt = blueprintComposition(palette, hash);
      break;
    case "dotMatrix":
      compositionArt = dotMatrixComposition(palette, hash);
      break;
    case "starfield":
      compositionArt = starfieldComposition(palette, hash);
      break;
    case "squareGrid":
      compositionArt = squareGridComposition(palette, hash);
      break;
    case "horizon":
      compositionArt = horizonComposition(palette, hash);
      break;
    case "beams":
      compositionArt = beamsComposition(palette, hash);
      break;
    case "halo":
      compositionArt = haloComposition(palette, hash);
      break;
    case "network":
      compositionArt = networkComposition(palette, hash);
      break;
    default:
      compositionArt = extraCompositionArt(composition, palette, hash);
  }

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}" fill="none">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${palette.from}" />
          <stop offset="54%" stop-color="${palette.via}" />
          <stop offset="100%" stop-color="${palette.to}" />
        </linearGradient>
        <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${palette.glow}" stop-opacity="0.55" />
          <stop offset="48%" stop-color="${palette.glow}" stop-opacity="0.16" />
          <stop offset="100%" stop-color="${palette.glow}" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="glowA" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.32" />
          <stop offset="52%" stop-color="${palette.glow}" stop-opacity="0.1" />
          <stop offset="100%" stop-color="${palette.glow}" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="glowB" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${palette.secondary}" stop-opacity="0.28" />
          <stop offset="55%" stop-color="${palette.secondary}" stop-opacity="0.08" />
          <stop offset="100%" stop-color="${palette.secondary}" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="vignette" cx="50%" cy="50%" r="72%">
          <stop offset="52%" stop-color="#020617" stop-opacity="0" />
          <stop offset="100%" stop-color="#020617" stop-opacity="0.36" />
        </radialGradient>
        <linearGradient id="readability" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#020617" stop-opacity="0.58" />
          <stop offset="46%" stop-color="#020617" stop-opacity="0.25" />
          <stop offset="78%" stop-color="#020617" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="bottomFade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#020617" stop-opacity="0" />
          <stop offset="100%" stop-color="#020617" stop-opacity="0.32" />
        </linearGradient>
        <linearGradient id="beam" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.58" />
          <stop offset="58%" stop-color="${palette.secondary}" stop-opacity="0.32" />
          <stop offset="100%" stop-color="${palette.text}" stop-opacity="0.08" />
        </linearGradient>
        <linearGradient id="beamSecondary" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stop-color="${palette.secondary}" stop-opacity="0.46" />
          <stop offset="100%" stop-color="${palette.accent}" stop-opacity="0.08" />
        </linearGradient>
        <pattern id="gridFine" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M24 0H0V24" fill="none" stroke="${palette.grid}" stroke-width="1" />
        </pattern>
        <pattern id="gridMajor" width="120" height="120" patternUnits="userSpaceOnUse">
          <path d="M120 0H0V120" fill="none" stroke="${palette.grid}" stroke-width="1.3" opacity="0.9" />
        </pattern>
        <pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.2" fill="${palette.accent}" opacity="0.2" />
        </pattern>
        <pattern id="grain" width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="5" r="0.65" fill="${palette.text}" opacity="0.22" />
          <circle cx="11" cy="2" r="0.45" fill="${palette.text}" opacity="0.16" />
          <circle cx="14" cy="13" r="0.55" fill="${palette.text}" opacity="0.2" />
          <circle cx="6" cy="15" r="0.4" fill="${palette.text}" opacity="0.14" />
        </pattern>
      </defs>
      <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#bg)" />
      <ellipse cx="946" cy="238" rx="430" ry="298" fill="url(#coreGlow)" />
      <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#gridFine)" opacity="0.14" />
      <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#grain)" opacity="0.18" />
      ${compositionArt}
      <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#vignette)" />
      <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#readability)" />
      <rect y="${OG_HEIGHT - 160}" width="${OG_WIDTH}" height="160" fill="url(#bottomFade)" />
      <rect x="28" y="28" width="1144" height="574" rx="30" stroke="${palette.text}" stroke-opacity="0.1" stroke-width="1" />
      <g stroke="${palette.accent}" stroke-width="1.6" opacity="0.58" stroke-linecap="round">
        <path d="M28 86V28H86" />
        <path d="M1114 28H1172V86" />
        <path d="M28 544V602H86" />
        <path d="M1114 602H1172V544" />
      </g>
    </svg>
  `;
}

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

function textUnits(value: string): number {
  let units = 0;

  for (const character of value) {
    if (/\s/u.test(character)) units += 0.35;
    else if (/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/u.test(character)) units += 2;
    else units += 1;
  }

  return units;
}

function titleFontSize(title: string): number {
  const units = textUnits(title);

  if (units <= 16) return 92;
  if (units <= 22) return 82;
  if (units <= 30) return 72;
  if (units <= 42) return 62;
  if (units <= 58) return 54;
  if (units <= 74) return 46;
  return 40;
}

function descriptionFontSize(description: string): number {
  const units = textUnits(description);

  if (units <= 60) return 28;
  if (units <= 110) return 24;
  return 20;
}

function trimDescription(description: string): string {
  let result = "";
  let units = 0;

  for (const character of description.trim()) {
    units += textUnits(character);
    if (units > 110) return `${result.trimEnd()}…`;
    result += character;
  }

  return result;
}

let fontOptionsPromise: Promise<ImageResponseOptions["fonts"]> | undefined;

async function exists(path: string | undefined): Promise<boolean> {
  if (!path) return false;

  try {
    await access(path, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

async function readOptionalFont(path: string | undefined, fallback: Buffer | Promise<Buffer>) {
  return (await exists(path)) && path ? readFile(path) : fallback;
}

async function loadFontOptions(): Promise<ImageResponseOptions["fonts"]> {
  const fallbackRegularPath = join(process.cwd(), "lib/og/JetBrainsMono-Regular.ttf");
  const fallbackBoldPath = join(process.cwd(), "lib/og/JetBrainsMono-Bold.ttf");
  const fallbackRegular = readFile(fallbackRegularPath);
  const fallbackBold = readFile(fallbackBoldPath);
  const mapleCandidates = [
    process.env.OG_FONT_PATH,
    join(process.cwd(), "lib/og/MapleMono-NF-CN-Regular.ttf"),
    join(homedir(), "Library/Fonts/MapleMono-NF-CN-Regular.ttf"),
    join(homedir(), ".local/share/fonts/MapleMono-NF-CN-Regular.ttf"),
    "/usr/share/fonts/truetype/maple/MapleMono-NF-CN-Regular.ttf",
    "/usr/local/share/fonts/MapleMono-NF-CN-Regular.ttf",
  ];
  const mapleBoldCandidates = [
    process.env.OG_FONT_BOLD_PATH,
    join(process.cwd(), "lib/og/MapleMono-NF-CN-Bold.ttf"),
    join(homedir(), "Library/Fonts/MapleMono-NF-CN-Bold.ttf"),
    join(homedir(), ".local/share/fonts/MapleMono-NF-CN-Bold.ttf"),
    "/usr/share/fonts/truetype/maple/MapleMono-NF-CN-Bold.ttf",
    "/usr/local/share/fonts/MapleMono-NF-CN-Bold.ttf",
  ];
  const mapleRegularPath = (
    await Promise.all(
      mapleCandidates.map(async (path) => ((await exists(path)) ? path : undefined)),
    )
  ).find(Boolean);
  const mapleBoldPath = (
    await Promise.all(
      mapleBoldCandidates.map(async (path) => ((await exists(path)) ? path : undefined)),
    )
  ).find(Boolean);
  const regular = await readOptionalFont(mapleRegularPath, fallbackRegular);
  const bold = await readOptionalFont(mapleBoldPath, mapleRegularPath ? regular : fallbackBold);

  return [
    { name: "OG", data: regular, weight: 400, style: "normal" },
    { name: "OG", data: bold, weight: 700, style: "normal" },
  ];
}

function getFontOptions() {
  fontOptionsPromise ??= loadFontOptions().catch((error) => {
    fontOptionsPromise = undefined;
    throw error;
  });
  return fontOptionsPromise;
}

export async function generateOgImage({
  seed,
  title,
  description,
  site,
  composition,
  palette,
}: OgImageContent) {
  const visual = selectOgVisual(seed, { composition, palette });
  const background = svgDataUrl(createBackgroundSvg(visual));
  const titleSize = titleFontSize(title);
  const descriptionText = description?.trim() ? trimDescription(description) : undefined;
  const descriptionSize = descriptionText ? descriptionFontSize(descriptionText) : undefined;

  return new ImageResponse(
    <div
      style={{
        position: "relative",
        display: "flex",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        backgroundColor: visual.palette.from,
        color: visual.palette.text,
        fontFamily: "OG",
      }}
    >
      {/* biome-ignore lint/performance/noImgElement: ImageResponse renders the SVG background directly */}
      <img
        src={background}
        alt=""
        width={OG_WIDTH}
        height={OG_HEIGHT}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: `${OG_WIDTH}px`,
          height: `${OG_HEIGHT}px`,
        }}
      />
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          width: "100%",
          height: "100%",
          padding: "72px 88px 62px",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            flex: 1,
            maxWidth: "880px",
            paddingBottom: descriptionText ? "26px" : "54px",
          }}
        >
          <div
            style={{
              display: "flex",
              width: "54px",
              height: "5px",
              marginBottom: "32px",
              borderRadius: "999px",
              backgroundColor: visual.palette.accent,
              boxShadow: `0 0 28px ${visual.palette.accent}`,
            }}
          />
          <div
            style={{
              display: "flex",
              maxHeight: descriptionText ? "270px" : "330px",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: `${titleSize}px`,
                fontWeight: 700,
                lineHeight: 1.45,
                letterSpacing: "-0.035em",
                textShadow: "0 3px 28px rgba(2, 6, 23, 0.3)",
              }}
            >
              {title}
            </div>
          </div>
          {descriptionText && (
            <div
              style={{
                display: "flex",
                maxWidth: "820px",
                maxHeight: "84px",
                marginTop: "24px",
                overflow: "hidden",
                color: visual.palette.muted,
                fontSize: `${descriptionSize}px`,
                lineHeight: 1.45,
                letterSpacing: "-0.01em",
                textShadow: "0 2px 18px rgba(2, 6, 23, 0.38)",
              }}
            >
              {descriptionText}
            </div>
          )}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
            alignSelf: "flex-start",
            padding: "10px 18px",
            border: "1px solid rgba(255, 255, 255, 0.11)",
            borderRadius: "999px",
            backgroundColor: "rgba(2, 6, 23, 0.24)",
            boxShadow: "0 14px 44px rgba(2, 6, 23, 0.2)",
          }}
        >
          <div
            style={{
              display: "flex",
              width: "14px",
              height: "14px",
              borderRadius: "999px",
              backgroundColor: visual.palette.accent,
              boxShadow: `0 0 24px ${visual.palette.glow}`,
            }}
          />
          <div
            style={{
              display: "flex",
              fontSize: "32px",
              fontWeight: 700,
              letterSpacing: "-0.025em",
            }}
          >
            {site}
          </div>
        </div>
      </div>
    </div>,
    {
      width: OG_WIDTH,
      height: OG_HEIGHT,
      fonts: await getFontOptions(),
    },
  );
}
