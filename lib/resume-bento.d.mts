export interface ResumeBentoPlacement {
  index: number;
  colStart: number;
  colSpan: number;
  rowStart: number;
  rowSpan: number;
  contain: boolean;
}

export function buildResumeBentoLayout(count: number): ResumeBentoPlacement[];
