export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

export interface OgPalette {
  from: string;
  via: string;
  to: string;
  grid: string;
  accent: string;
  secondary: string;
  glow: string;
  text: string;
  muted: string;
}

export function seededRandom(seed: number) {
  let state = seed >>> 0;

  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function fixed(value: number) {
  return value.toFixed(1);
}

export function pointsAttr(points: Array<[number, number]>) {
  return points.map(([x, y]) => `${fixed(x)},${fixed(y)}`).join(" ");
}
