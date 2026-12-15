import type { ResumeIconifyAsset, ResumeIconifyAssets } from "./resume-icons.mjs";

export const RESUME_ICONIFY_API: string;
export const RESUME_ICON_CACHE_RELATIVE: string;

export interface ResolveResumeIconifyOptions {
  cachePath?: string;
  fetch?: typeof fetch;
  signal?: AbortSignal;
}

export function parseIconifySvg(svg: string): ResumeIconifyAsset | null;
export function resolveResumeIconifyAssets(
  ids: string[],
  options?: ResolveResumeIconifyOptions,
): Promise<ResumeIconifyAssets>;
