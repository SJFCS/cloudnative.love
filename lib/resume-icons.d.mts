export interface ResumeIconifyAsset {
  body: string;
  viewBox: string;
}

export type ResumeIconifyAssets = Record<string, ResumeIconifyAsset>;

export interface ResumeRichTextAnalysis {
  icons: string[];
  invalidInlineIcon: boolean;
  stripped: string;
}

export const MAX_RESUME_ICONIFY_ICONS: number;
export const MAX_RESUME_ICONIFY_SVG_LENGTH: number;
export function normalizeResumeIconifyIconName(value: unknown): string | null;
export function isResumeIconifyIconName(value: unknown): value is string;
export function normalizeResumeIconifyViewBox(value: unknown): string | null;
export function isSafeResumeIconifySvgBody(value: unknown): value is string;
export function parseResumeIconifyAsset(value: unknown): ResumeIconifyAsset | null;
export function readInlineResumeIconToken(value: unknown): string | null;
export function analyzeResumeRichText(text: unknown): ResumeRichTextAnalysis;
export function extractInlineResumeIconNames(text: unknown): string[];
