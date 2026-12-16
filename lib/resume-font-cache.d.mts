import type { ResumeFontInspection } from "./resume-font-inspection.mjs";

export interface ResumeFontCacheInput {
  families: ReadonlyArray<string>;
  inspections: ReadonlyMap<string, ResumeFontInspection> | ReadonlyArray<ResumeFontInspection>;
}

export interface ParsedResumeFontCache {
  families: string[];
  inspections: ResumeFontInspection[];
  savedAt: number;
}

export interface ResumeFontCache {
  families: string[];
  inspections: ReadonlyMap<string, ResumeFontInspection>;
  savedAt: number;
}

export function parseResumeFontCache(raw: unknown): ParsedResumeFontCache | null;
export function stringifyResumeFontCache(snapshot: ResumeFontCacheInput): string;
export function readResumeFontCache(): ResumeFontCache | null;
export function writeResumeFontCache(snapshot: ResumeFontCacheInput): void;
