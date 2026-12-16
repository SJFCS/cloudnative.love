import { parseResumeFontInspection } from "./resume-font-inspection.mjs";

const STORAGE_KEY = "cloudnative-resume-font-cache:v2";
const STORAGE_VERSION = 2;
const MAX_CACHED_FAMILIES = 2048;
const MAX_FAMILY_LENGTH = 120;

function hasControlCharacters(value) {
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (codePoint < 32 || (codePoint >= 127 && codePoint <= 159)) return true;
  }
  return false;
}

function getBrowserStorage() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function normalizeFamily(value) {
  if (typeof value !== "string") return null;
  const family = value.trim();
  if (!family || family.length > MAX_FAMILY_LENGTH || hasControlCharacters(family)) {
    return null;
  }
  return family;
}

export function parseResumeFontCache(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (value.version !== STORAGE_VERSION) return null;

  const families = [];
  const seenFamilies = new Set();
  if (Array.isArray(value.families)) {
    for (const item of value.families.slice(0, MAX_CACHED_FAMILIES)) {
      const family = normalizeFamily(item);
      if (!family) continue;
      const key = family.toLocaleLowerCase();
      if (seenFamilies.has(key)) continue;
      seenFamilies.add(key);
      families.push(family);
    }
  }
  if (families.length === 0) return null;

  const inspections = [];
  const seenInspections = new Set();
  if (Array.isArray(value.inspections)) {
    for (const item of value.inspections) {
      const inspection = parseResumeFontInspection(item);
      if (!inspection) continue;
      const key = inspection.family.toLocaleLowerCase();
      if (!seenFamilies.has(key) || seenInspections.has(key)) continue;
      seenInspections.add(key);
      inspections.push(inspection);
    }
  }
  if (inspections.length !== families.length) return null;

  const savedAt =
    typeof value.savedAt === "number" && Number.isFinite(value.savedAt) ? value.savedAt : 0;
  return { families, inspections, savedAt };
}

export function stringifyResumeFontCache(snapshot) {
  const families = [];
  const seenFamilies = new Set();
  for (const item of snapshot?.families ?? []) {
    const family = normalizeFamily(item);
    if (!family) continue;
    const key = family.toLocaleLowerCase();
    if (seenFamilies.has(key)) continue;
    seenFamilies.add(key);
    families.push(family);
    if (families.length >= MAX_CACHED_FAMILIES) break;
  }

  const rawInspections =
    snapshot?.inspections instanceof Map
      ? snapshot.inspections.values()
      : (snapshot?.inspections ?? []);
  const inspections = [];
  const seenInspections = new Set();
  for (const item of rawInspections) {
    const inspection = parseResumeFontInspection(item);
    if (!inspection) continue;
    const key = inspection.family.toLocaleLowerCase();
    if (!seenFamilies.has(key) || seenInspections.has(key)) continue;
    seenInspections.add(key);
    inspections.push(inspection);
  }

  return JSON.stringify({
    version: STORAGE_VERSION,
    savedAt: Date.now(),
    families,
    inspections,
  });
}

export function readResumeFontCache() {
  const storage = getBrowserStorage();
  if (!storage) return null;
  try {
    const parsed = parseResumeFontCache(storage.getItem(STORAGE_KEY));
    if (!parsed) return null;
    return {
      families: parsed.families,
      inspections: new Map(
        parsed.inspections.map((inspection) => [inspection.family.toLocaleLowerCase(), inspection]),
      ),
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

export function writeResumeFontCache(snapshot) {
  const storage = getBrowserStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, stringifyResumeFontCache(snapshot));
  } catch {
    // Keep the in-memory font list usable when storage is unavailable or full.
  }
}
