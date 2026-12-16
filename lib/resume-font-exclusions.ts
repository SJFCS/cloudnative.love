export type ResumeFontExclusionTarget = "zh" | "en";

export interface ResumeFontExclusions {
  zh: ReadonlyArray<string>;
  en: ReadonlyArray<string>;
}

const STORAGE_KEY = "cloudnative-resume-font-exclusions:v1";
const STORAGE_VERSION = 1;

function normalizeFamilyKeys(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const keys = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const key = item.trim().toLocaleLowerCase();
    if (key) keys.add(key);
  }
  return [...keys];
}

export function readResumeFontExclusions(): ResumeFontExclusions {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { zh: [], en: [] };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { zh: [], en: [] };
    }
    const record = parsed as { version?: unknown; zh?: unknown; en?: unknown };
    if (record.version !== STORAGE_VERSION) return { zh: [], en: [] };
    return {
      zh: normalizeFamilyKeys(record.zh),
      en: normalizeFamilyKeys(record.en),
    };
  } catch {
    return { zh: [], en: [] };
  }
}

export function writeResumeFontExclusions(exclusions: ResumeFontExclusions): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STORAGE_VERSION,
        zh: normalizeFamilyKeys(exclusions.zh),
        en: normalizeFamilyKeys(exclusions.en),
      }),
    );
  } catch {
    // Keep in-memory exclusions working when storage is unavailable.
  }
}
