export const MAX_IMAGE_BYTES: number;
export const MAX_TOTAL_IMAGE_BYTES: number;

export function imageMimeForExtension(path: string): string | undefined;
export function detectImageMime(bytes: Uint8Array): string | undefined;
