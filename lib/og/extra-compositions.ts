import {
  fixed,
  OG_HEIGHT,
  OG_WIDTH,
  type OgPalette,
  pointsAttr,
  seededRandom,
} from "./background-utils";

export type ExtraComposition =
  | "voronoi"
  | "particleField"
  | "glass"
  | "waveform"
  | "oscilloscope"
  | "crystal"
  | "pixelNoise"
  | "mechanical";

export const extraCompositions: ExtraComposition[] = [
  "voronoi",
  "particleField",
  "glass",
  "waveform",
  "oscilloscope",
  "crystal",
  "pixelNoise",
  "mechanical",
];

type Point = [number, number];

interface SeedPoint {
  x: number;
  y: number;
}

function clipVoronoiPolygon(polygon: SeedPoint[], nx: number, ny: number, c: number): SeedPoint[] {
  const output: SeedPoint[] = [];

  for (let index = 0; index < polygon.length; index++) {
    const current = polygon[index];
    const next = polygon[(index + 1) % polygon.length];
    const currentDistance = nx * current.x + ny * current.y - c;
    const nextDistance = nx * next.x + ny * next.y - c;
    const currentInside = currentDistance <= 0;
    const nextInside = nextDistance <= 0;

    if (currentInside) output.push(current);
    if (currentInside !== nextInside) {
      const ratio = currentDistance / (currentDistance - nextDistance);
      output.push({
        x: current.x + (next.x - current.x) * ratio,
        y: current.y + (next.y - current.y) * ratio,
      });
    }
  }

  return output;
}

function voronoiCells(points: SeedPoint[]): SeedPoint[][] {
  const bounds: SeedPoint[] = [
    { x: 0, y: 0 },
    { x: OG_WIDTH, y: 0 },
    { x: OG_WIDTH, y: OG_HEIGHT },
    { x: 0, y: OG_HEIGHT },
  ];

  return points.map((point) => {
    let polygon = bounds;

    for (const other of points) {
      if (point === other) continue;

      const nx = 2 * (other.x - point.x);
      const ny = 2 * (other.y - point.y);
      const c = other.x ** 2 + other.y ** 2 - point.x ** 2 - point.y ** 2;
      polygon = clipVoronoiPolygon(polygon, nx, ny, c);
      if (polygon.length === 0) break;
    }

    return polygon;
  });
}

function voronoiComposition(palette: OgPalette, hash: number) {
  const random = seededRandom(hash ^ 0x27d4eb2f);
  const points = Array.from({ length: 28 }, () => ({
    x: 420 + random() * 800,
    y: 18 + random() * 594,
  }));
  const cells = voronoiCells(points);
  const cellArt = cells
    .map((cell, index) => {
      if (cell.length < 3) return "";
      const color =
        index % 3 === 0 ? palette.accent : index % 3 === 1 ? palette.secondary : palette.glow;

      return `<polygon points="${pointsAttr(cell.map((point) => [point.x, point.y]))}" fill="${color}" fill-opacity="${(0.035 + (index % 4) * 0.012).toFixed(3)}" stroke="${palette.text}" stroke-opacity="0.14" stroke-width="1" />`;
    })
    .join("");
  const seedDots = points
    .map(
      (point, index) =>
        `<circle cx="${fixed(point.x)}" cy="${fixed(point.y)}" r="${index % 5 === 0 ? 4 : 1.4}" fill="${index % 2 === 0 ? palette.accent : palette.secondary}" opacity="${index % 5 === 0 ? 0.78 : 0.34}" />`,
    )
    .join("");

  return `
    <ellipse cx="930" cy="300" rx="430" ry="330" fill="url(#glowA)" />
    ${cellArt}
    ${seedDots}
  `;
}

function particleFieldComposition(palette: OgPalette, hash: number) {
  const random = seededRandom(hash ^ 0x165667b1);
  const particles = Array.from({ length: 460 }, (_, index) => {
    const depth = random();
    const x = 420 + random() * 790 + (depth - 0.5) * 90;
    const y = random() * OG_HEIGHT + Math.sin(x * 0.012 + depth * 9 + index * 0.015) * 34;
    const radius = 0.45 + depth * 1.8;
    const opacity = 0.1 + depth * 0.55;
    const color = index % 7 === 0 ? palette.accent : palette.text;

    return `<circle cx="${fixed(x)}" cy="${fixed(y)}" r="${radius.toFixed(2)}" fill="${color}" opacity="${opacity.toFixed(2)}" />`;
  }).join("");

  return `
    <ellipse cx="900" cy="300" rx="450" ry="320" fill="url(#glowB)" />
    <ellipse cx="1080" cy="180" rx="270" ry="210" fill="url(#glowA)" />
    ${particles}
    <path d="M520 360C690 266 842 430 1010 330S1180 246 1260 302" fill="none" stroke="${palette.accent}" stroke-width="1.2" opacity="0.16" />
  `;
}

function glassComposition(palette: OgPalette, hash: number) {
  const shift = (hash >>> 4) % 50;
  const tilt = -12 + (hash % 15);

  return `
    <ellipse cx="930" cy="286" rx="430" ry="320" fill="url(#glowA)" />
    <g transform="translate(620 90) rotate(${tilt})">
      <rect x="${shift}" y="20" width="250" height="360" rx="38" fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.16)" />
      <rect x="${150 + shift}" y="76" width="220" height="420" rx="36" fill="rgba(255,255,255,0.045)" stroke="rgba(255,255,255,0.18)" />
      <rect x="${310 + shift}" y="18" width="170" height="350" rx="32" fill="url(#beam)" opacity="0.12" stroke="rgba(255,255,255,0.13)" />
      <path d="M${40 + shift} 54H${220 + shift}M${190 + shift} 112H${340 + shift}M${340 + shift} 50H${452 + shift}" stroke="${palette.text}" stroke-width="1.2" opacity="0.26" />
      <path d="M${44 + shift} 330H${210 + shift}M${190 + shift} 364H${320 + shift}" stroke="${palette.accent}" stroke-width="1" opacity="0.2" />
    </g>
    <path d="M1000 98L720 560" stroke="${palette.secondary}" stroke-width="1.2" opacity="0.18" />
    <circle cx="1030" cy="270" r="5" fill="${palette.accent}" opacity="0.8" />
    <circle cx="1030" cy="270" r="28" fill="${palette.glow}" opacity="0.12" />
  `;
}

function waveformComposition(palette: OgPalette, hash: number) {
  const random = seededRandom(hash ^ 0x7f4a7c15);
  const bars: string[] = [];

  for (let x = 552; x < 1178; x += 14) {
    const wave =
      Math.sin((x + hash) / 42) * 0.42 + Math.sin((x - hash) / 17) * 0.2 + random() * 0.38;
    const height = 18 + Math.abs(wave) * 220;
    const color = Math.floor(x / 14) % 3 === 0 ? palette.secondary : palette.accent;
    bars.push(
      `<rect x="${x}" y="${fixed(330 - height / 2)}" width="7" height="${fixed(height)}" rx="3.5" fill="${color}" opacity="${(0.18 + Math.abs(wave) * 0.5).toFixed(2)}" />`,
    );
  }

  return `
    <ellipse cx="920" cy="316" rx="420" ry="280" fill="url(#glowA)" />
    <path d="M552 330H1180" stroke="${palette.text}" stroke-width="1" opacity="0.14" />
    ${bars.join("")}
    <path d="M552 330H1180" stroke="${palette.accent}" stroke-width="1.2" opacity="0.22" />
    <circle cx="1180" cy="330" r="5" fill="${palette.accent}" />
  `;
}

function oscilloscopeComposition(palette: OgPalette, hash: number) {
  const left = 648;
  const right = 1138;
  const top = 104;
  const bottom = 520;
  const centerY = (top + bottom) / 2;
  const vertical = Array.from({ length: 11 }, (_, index) => {
    const x = left + ((right - left) / 10) * index;
    return `<path d="M${fixed(x)} ${top}V${bottom}" stroke="${palette.grid}" stroke-width="1" />`;
  }).join("");
  const horizontal = Array.from({ length: 9 }, (_, index) => {
    const y = top + ((bottom - top) / 8) * index;
    return `<path d="M${left} ${fixed(y)}H${right}" stroke="${palette.grid}" stroke-width="1" />`;
  }).join("");
  const traces = [
    { color: palette.accent, amplitude: 74, frequency: 0.021, phase: 0, width: 2.2 },
    { color: palette.secondary, amplitude: 52, frequency: 0.031, phase: 2.4, width: 1.5 },
    { color: palette.text, amplitude: 34, frequency: 0.013, phase: 1.2, width: 1.1 },
  ]
    .map(({ color, amplitude, frequency, phase, width }) => {
      const points = Array.from({ length: 121 }, (_, index) => {
        const x = left + 18 + (index / 120) * (right - left - 40);
        const y =
          centerY +
          Math.sin(x * frequency + phase + hash * 0.001) * amplitude +
          Math.sin(x * frequency * 3.7 + phase) * amplitude * 0.12;
        return [x, y] as Point;
      });
      const path = pointsAttr(points);

      return `
        <polyline points="${path}" fill="none" stroke="${color}" stroke-width="${width + 8}" opacity="0.06" />
        <polyline points="${path}" fill="none" stroke="${color}" stroke-width="${width}" opacity="0.74" />
      `;
    })
    .join("");

  return `
    <rect x="${left - 18}" y="${top - 18}" width="${right - left + 36}" height="${bottom - top + 36}" rx="18" fill="rgba(2,6,23,0.24)" stroke="${palette.text}" stroke-opacity="0.16" />
    <ellipse cx="900" cy="312" rx="360" ry="250" fill="url(#glowB)" />
    ${vertical}${horizontal}${traces}
    <path d="M${left} ${top}H${right}V${bottom}H${left}Z" fill="none" stroke="${palette.text}" stroke-width="1.2" opacity="0.2" />
    <path d="M${left - 18} ${top + 24}V${top - 18}H${left + 24}M${right - 24} ${top - 18}H${right + 18}V${top + 24}" fill="none" stroke="${palette.accent}" stroke-width="1.4" opacity="0.38" />
    <circle cx="${left + 18 + (hash % 17) * 28}" cy="${centerY}" r="4" fill="${palette.text}" opacity="0.8" />
  `;
}

function hexPoints(cx: number, cy: number, radius: number): string {
  return Array.from({ length: 6 }, (_, index) => {
    const angle = (Math.PI / 3) * index - Math.PI / 6;
    return `${fixed(cx + Math.cos(angle) * radius)},${fixed(cy + Math.sin(angle) * radius)}`;
  }).join(" ");
}

function crystalShard(
  cx: number,
  cy: number,
  width: number,
  height: number,
  angle: number,
  palette: OgPalette,
  index: number,
) {
  const top: Point = [cx, cy - height];
  const rightUpper: Point = [cx + width, cy - height * 0.12];
  const rightLower: Point = [cx + width * 0.5, cy + height * 0.62];
  const bottom: Point = [cx, cy + height];
  const leftLower: Point = [cx - width * 0.5, cy + height * 0.62];
  const leftUpper: Point = [cx - width, cy - height * 0.12];
  const leftColor = index % 2 === 0 ? palette.secondary : palette.accent;
  const rightColor = index % 2 === 0 ? palette.accent : palette.secondary;

  return `
    <g transform="rotate(${angle} ${cx} ${cy})">
      <polygon points="${pointsAttr([top, rightUpper, rightLower, bottom, leftLower, leftUpper])}" fill="${palette.glow}" fill-opacity="0.035" stroke="${palette.text}" stroke-opacity="0.2" stroke-width="1.2" />
      <polygon points="${pointsAttr([top, leftUpper, leftLower, bottom])}" fill="${leftColor}" fill-opacity="0.12" />
      <polygon points="${pointsAttr([top, rightUpper, rightLower, bottom])}" fill="${rightColor}" fill-opacity="0.16" />
      <path d="M${cx} ${cy - height}V${cy + height}M${cx - width} ${fixed(cy - height * 0.12)}L${cx} ${cy}L${cx + width} ${fixed(cy - height * 0.12)}M${cx - width * 0.5} ${fixed(cy + height * 0.62)}L${cx} ${cy}L${cx + width * 0.5} ${fixed(cy + height * 0.62)}" stroke="${palette.text}" stroke-width="1" opacity="0.25" />
      <path d="M${cx} ${cy - height}L${cx + width * 0.5} ${fixed(cy + height * 0.62)}" stroke="${palette.text}" stroke-width="1.4" opacity="0.36" />
      <circle cx="${cx}" cy="${fixed(cy - height)}" r="3.5" fill="${palette.text}" opacity="0.82" />
    </g>
  `;
}

function crystalComposition(palette: OgPalette, hash: number) {
  const spread = (hash >>> 6) % 17;
  const satellites = [
    [744, 124, 30],
    [842, 84, 24],
    [1156, 318, 32],
    [842, 508, 27],
    [1128, 566, 22],
  ] as const;
  const lattice = satellites
    .map(
      ([cx, cy, radius], index) => `
        <polygon points="${hexPoints(cx + (index % 2 === 0 ? spread : -spread), cy, radius)}" fill="none" stroke="${index % 2 === 0 ? palette.accent : palette.secondary}" stroke-width="1" opacity="0.18" />
        <circle cx="${cx}" cy="${cy}" r="3" fill="${index % 2 === 0 ? palette.accent : palette.secondary}" opacity="0.7" />
      `,
    )
    .join("");
  const bonds = satellites
    .map(
      ([cx, cy], index) =>
        `<path d="M${980 + spread} 300L${cx} ${cy}" stroke="${index % 2 === 0 ? palette.accent : palette.secondary}" stroke-width="1" stroke-dasharray="4 9" opacity="0.12" />`,
    )
    .join("");

  return `
    <ellipse cx="980" cy="300" rx="410" ry="330" fill="url(#glowA)" />
    <ellipse cx="838" cy="430" rx="260" ry="220" fill="url(#glowB)" opacity="0.75" />
    ${lattice}
    ${bonds}
    ${crystalShard(838, 366, 54, 130, -28, palette, 1)}
    ${crystalShard(1120, 184, 58, 152, 24, palette, 2)}
    ${crystalShard(1058, 478, 38, 92, 48, palette, 3)}
    ${crystalShard(980 + spread, 300, 106, 224, -10, palette, 0)}
    <circle cx="${980 + spread}" cy="300" r="8" fill="${palette.text}" opacity="0.72" />
    <circle cx="${980 + spread}" cy="300" r="46" fill="${palette.glow}" opacity="0.1" />
  `;
}

function pixelNoiseComposition(palette: OgPalette, hash: number) {
  const random = seededRandom(hash ^ 0xab4d4e3f);
  const blocks: string[] = [];
  const cell = 20;

  for (let y = 0; y < OG_HEIGHT; y += cell) {
    for (let x = 0; x < OG_WIDTH; x += cell) {
      const threshold = x < 520 ? 0.84 : 0.7;
      if (random() < threshold) continue;

      const color =
        random() > 0.72 ? palette.accent : random() > 0.5 ? palette.secondary : palette.text;
      const inset = random() > 0.8 ? 2 : 6;
      blocks.push(
        `<rect x="${x + inset}" y="${y + inset}" width="${cell - inset * 2}" height="${cell - inset * 2}" fill="${color}" opacity="${(0.05 + random() * 0.28).toFixed(2)}" />`,
      );
    }
  }

  return `
    <ellipse cx="930" cy="300" rx="420" ry="300" fill="url(#glowA)" />
    ${blocks.join("")}
  `;
}

function mechanicalGear(
  cx: number,
  cy: number,
  radius: number,
  teeth: number,
  rotation: number,
  palette: OgPalette,
  color: string,
) {
  const spokes = Array.from({ length: 6 }, (_, index) => {
    const angle = (index / 6) * Math.PI * 2 + rotation;
    return `<path d="M${fixed(cx + Math.cos(angle) * radius * 0.27)} ${fixed(cy + Math.sin(angle) * radius * 0.27)}L${fixed(cx + Math.cos(angle) * radius * 0.72)} ${fixed(cy + Math.sin(angle) * radius * 0.72)}" stroke="${palette.text}" stroke-width="${radius > 80 ? 2 : 1.2}" opacity="0.18" />`;
  }).join("");
  const teethArt = Array.from({ length: teeth }, (_, index) => {
    const angle = (index / teeth) * Math.PI * 2 + rotation;
    const inner = radius * 0.91;
    const outer = radius * 1.08;

    return `<path d="M${fixed(cx + Math.cos(angle) * inner)} ${fixed(cy + Math.sin(angle) * inner)}L${fixed(cx + Math.cos(angle) * outer)} ${fixed(cy + Math.sin(angle) * outer)}" stroke="${color}" stroke-width="${radius > 80 ? 4 : 2.4}" stroke-linecap="square" opacity="0.5" />`;
  }).join("");

  return `
    ${teethArt}
    <circle cx="${cx}" cy="${cy}" r="${radius}" fill="rgba(2,6,23,0.12)" stroke="${color}" stroke-width="${radius > 80 ? 2 : 1.4}" opacity="0.78" />
    <circle cx="${cx}" cy="${cy}" r="${radius * 0.58}" fill="none" stroke="${palette.text}" stroke-width="1" stroke-dasharray="5 8" opacity="0.24" />
    <circle cx="${cx}" cy="${cy}" r="${radius * 0.28}" fill="${palette.glow}" opacity="0.16" stroke="${palette.text}" stroke-width="1" stroke-opacity="0.28" />
    ${spokes}
    <circle cx="${cx}" cy="${cy}" r="${radius * 0.09}" fill="${palette.text}" opacity="0.72" />
  `;
}

function mechanicalComposition(palette: OgPalette, hash: number) {
  const mainX = 1000 + ((hash >>> 5) % 37) - 18;
  const mainY = 300 + ((hash >>> 10) % 31) - 15;
  const bolts = Array.from({ length: 10 }, (_, index) => {
    const x = 700 + ((hash >>> (index % 8)) % 420);
    const y = 84 + ((hash >>> ((index + 3) % 8)) % 470);
    return `<circle cx="${x}" cy="${y}" r="3.5" fill="${palette.text}" opacity="0.28" /><circle cx="${x}" cy="${y}" r="8" fill="none" stroke="${palette.secondary}" stroke-width="1" opacity="0.2" />`;
  }).join("");

  return `
    <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#gridMajor)" opacity="0.34" />
    <path d="M706 154L${mainX} ${mainY}M${mainX} ${mainY}L1112 486M${mainX} 300V560M620 300H1140" stroke="${palette.text}" stroke-width="1" stroke-dasharray="6 9" opacity="0.15" />
    ${mechanicalGear(806, 154, 58, 12, hash * 0.01, palette, palette.accent)}
    ${mechanicalGear(mainX, mainY, 112, 18, hash * 0.006, palette, palette.secondary)}
    ${mechanicalGear(1110, 492, 48, 10, hash * 0.014, palette, palette.accent)}
    <path d="M624 524H1124M624 540H1008" stroke="${palette.secondary}" stroke-width="1" opacity="0.2" />
    <path d="M676 112H1050M676 128H926" stroke="${palette.text}" stroke-width="1" opacity="0.12" />
    ${bolts}
    <circle cx="${mainX}" cy="${mainY}" r="154" fill="none" stroke="${palette.accent}" stroke-width="1" stroke-dasharray="3 11" opacity="0.2" />
  `;
}

const renderers: Record<ExtraComposition, (palette: OgPalette, hash: number) => string> = {
  voronoi: voronoiComposition,
  particleField: particleFieldComposition,
  glass: glassComposition,
  waveform: waveformComposition,
  oscilloscope: oscilloscopeComposition,
  crystal: crystalComposition,
  pixelNoise: pixelNoiseComposition,
  mechanical: mechanicalComposition,
};

export function extraCompositionArt(
  composition: ExtraComposition,
  palette: OgPalette,
  hash: number,
) {
  return renderers[composition](palette, hash);
}
