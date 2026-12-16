export type ResumeFontOutline = "truetype" | "cff" | "variable" | "bitmap" | "unknown";
export type ResumeFontPdfRiskCode = "cff" | "variable" | "no-bold" | "bitmap" | "unknown";

export interface ResumeFontSfntSignature {
  hasCff: boolean;
  hasVariable: boolean;
  hasTrueTypeOutlines: boolean;
  hasBitmap: boolean;
  facesParsed: number;
  facesWithWeight?: number;
  faceWeights?: ReadonlyArray<number>;
}

export interface ResumeFontFaceMetadata {
  family?: string;
  fullName?: string;
  postscriptName?: string;
  style?: string;
}

export interface ResumeFontInspection {
  family: string;
  outline: ResumeFontOutline;
  outlineLabel: string;
  hasBold: boolean;
  boldLabel: string;
  risks: ReadonlyArray<ResumeFontPdfRiskCode>;
  riskTags: ReadonlyArray<string>;
  safeForPdf: boolean;
  badge: string;
  summary: string;
}

export function parseSfntSignature(input: ArrayBuffer | ArrayBufferView): ResumeFontSfntSignature;
export function buildResumeFontInspection(input: {
  family: string;
  faces?: ReadonlyArray<ResumeFontFaceMetadata>;
  signatures?: ReadonlyArray<ResumeFontSfntSignature>;
}): ResumeFontInspection;
export function parseResumeFontInspection(value: unknown): ResumeFontInspection | null;
export function filterResumeFontOptionsByPdfSafety<T extends { family: string; source?: string }>(
  options: ReadonlyArray<T>,
  inspectionsByFamily: ReadonlyMap<string, ResumeFontInspection>,
): T[];
