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

export interface ResumeFontOption {
  id: string;
  label: string;
  description: string;
  family: string;
  generic: string;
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
export const RESUME_FONT_OPTIONS: Record<
  keyof ResumeFontFamilyStyle,
  ReadonlyArray<ResumeFontOption>
>;

export function createDefaultResumeStyle(): ResumeNextStyle;
export function normalizeResumeStyle(value: unknown): ResumeNextStyle;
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
