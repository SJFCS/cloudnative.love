import type { ResumeDocumentData, ResumeNextData } from "./resume-model.mjs";

export interface ParsedResumeYaml {
  encrypted: { id: string };
  data: ResumeDocumentData;
}

export type ResumeYamlResult = ({ ok: true } & ParsedResumeYaml) | { ok: false; errors: string[] };

export type ResumeNextYamlResult =
  | { ok: true; data: ResumeNextData }
  | { ok: false; errors: string[] };

export interface ResumeNextParseOptions {
  env?: Record<string, string | undefined>;
  strictEnv?: boolean;
}

export function parseResumeYaml(source: string, sourceLabel?: string): ParsedResumeYaml;
export function tryParseResumeYaml(source: string, sourceLabel?: string): ResumeYamlResult;
export function parseResumeNextYaml(
  source: string,
  sourceLabel?: string,
  options?: ResumeNextParseOptions,
): ResumeNextData;
export function tryParseResumeNextYaml(
  source: string,
  sourceLabel?: string,
  options?: ResumeNextParseOptions,
): ResumeNextYamlResult;
export function collectResumeEnvVariableNames(source: string): string[];
