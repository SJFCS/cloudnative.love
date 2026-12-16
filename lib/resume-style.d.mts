export interface ResumeLineHeightStyle {
  name: number;
  meta: number;
  sectionTitle: number;
  entryTitle: number;
  body: number;
  list: number;
}

export interface ResumeFontFamilyStyle {
  zh: string;
  en: string;
}

export interface ResumeFontSizeStyle {
  name: number;
  meta: number;
  sectionTitle: number;
  entryTitle: number;
  entrySubtitle: number;
  entryDate: number;
  body: number;
  description: number;
  list: number;
  closing: number;
}

export interface ResumeNextStyle {
  pageWidth: number;
  lineHeight: ResumeLineHeightStyle;
  fontFamily: ResumeFontFamilyStyle;
  fontSize: ResumeFontSizeStyle;
}

export type ResumeFontCategory =
  | "sans-serif"
  | "serif"
  | "monospace"
  | "handwriting"
  | "display"
  | "other";
export type ResumeFontScript = "zh" | "en" | "other";
export type ResumeFontSource = "preset" | "installed" | "current";
export type ResumeFontFallback = "sans-serif" | "serif" | "monospace";

export interface ResumeFontCategoryOption {
  id: ResumeFontCategory;
  label: string;
}

export interface ResumeFontScriptOption {
  id: ResumeFontScript | "all";
  label: string;
}

export interface ResumeFontOption {
  id: string;
  family: string;
  label: string;
  category: ResumeFontCategory;
  categoryLabel: string;
  script: ResumeFontScript;
  fallback: ResumeFontFallback;
  source: ResumeFontSource;
}

export interface ResumeStyleNumberLimit {
  min: number;
  max: number;
  step: number;
  default: number;
  integer?: boolean;
}

export interface ResumeStyleSnapOptions {
  currentValue?: number;
  keyboard?: boolean;
  snapRadius?: number;
  releaseRadius?: number;
}

export const RESUME_STYLE_LIMITS: {
  pageWidth: ResumeStyleNumberLimit;
  lineHeight: Record<keyof ResumeLineHeightStyle, ResumeStyleNumberLimit>;
  fontSize: Record<keyof ResumeFontSizeStyle, ResumeStyleNumberLimit>;
};
export const RESUME_LINE_HEIGHT_KEYS: Array<keyof ResumeLineHeightStyle>;
export const RESUME_FONT_SIZE_KEYS: Array<keyof ResumeFontSizeStyle>;
export const RESUME_FONT_SIZE_VARIABLES: Record<keyof ResumeFontSizeStyle, string>;
export const RESUME_FONT_KEYS: Array<keyof ResumeFontFamilyStyle>;
export const RESUME_FONT_CATEGORY_OPTIONS: ReadonlyArray<ResumeFontCategoryOption>;
export const RESUME_FONT_SCRIPT_OPTIONS: ReadonlyArray<ResumeFontScriptOption>;
export const RESUME_FONT_PRESETS: Record<keyof ResumeFontFamilyStyle, ReadonlyArray<string>>;

export function createDefaultResumeStyle(): ResumeNextStyle;
export function normalizeResumeStyle(value: unknown): ResumeNextStyle;
export function isValidResumeFontFamily(value: unknown): value is string;
export function parseResumeFontFamily(value: unknown): string | null;
export function classifyResumeFontCategory(family: string): ResumeFontCategory;
export function classifyResumeFontScript(family: string): ResumeFontScript;
export function getResumeFontFallback(family: string): ResumeFontFallback;
export function quoteCssFontFamily(family: string): string;
export function buildResumeFontStack(family: string): string;
export function createResumeFontOption(
  family: string,
  source?: ResumeFontSource,
): ResumeFontOption | null;
export function collectResumeFontOptions(
  fonts: ReadonlyArray<string | { family?: unknown }>,
  source?: ResumeFontSource,
): ResumeFontOption[];
export function quantizeResumeStyleValue(value: number, limits: ResumeStyleNumberLimit): number;
export function resumeStyleValuesEqual(first: number, second: number, epsilon?: number): boolean;
export function resumeStylesEqual(first: ResumeNextStyle, second: ResumeNextStyle): boolean;
export function isResumeStyleValueAtDefault(value: number, limits: ResumeStyleNumberLimit): boolean;
export function snapResumeStyleValue(
  value: number,
  limits: ResumeStyleNumberLimit,
  options?: ResumeStyleSnapOptions,
): number;
export function buildResumeStyleVariables(
  style: ResumeNextStyle | undefined,
): Record<string, string>;
export function updateResumeStyleYaml(source: string, style: ResumeNextStyle): string;
