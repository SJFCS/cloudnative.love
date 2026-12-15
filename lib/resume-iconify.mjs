import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  isSafeResumeIconifySvgBody,
  MAX_RESUME_ICONIFY_SVG_LENGTH,
  normalizeResumeIconifyIconName,
  normalizeResumeIconifyViewBox,
  parseResumeIconifyAsset,
} from "./resume-icons.mjs";

export const RESUME_ICONIFY_API = "https://api.iconify.design";
export const RESUME_ICON_CACHE_RELATIVE = ".sealed/resume-icon-cache.json";

const ICON_CACHE_VERSION = 1;
const ICON_FETCH_TIMEOUT_MS = 10_000;

export function parseIconifySvg(svg) {
  if (typeof svg !== "string" || svg.length > MAX_RESUME_ICONIFY_SVG_LENGTH + 2 * 1024) {
    return null;
  }
  const match = /^\s*<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/i.exec(svg);
  if (!match) return null;

  const viewBoxMatch = /\bviewBox\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(match[1]);
  const viewBox = normalizeResumeIconifyViewBox(
    viewBoxMatch?.[1] ?? viewBoxMatch?.[2] ?? "0 0 16 16",
  );
  const body = match[2].trim();
  if (!viewBox || !isSafeResumeIconifySvgBody(body)) return null;
  return { body, viewBox };
}

export async function resolveResumeIconifyAssets(ids, options = {}) {
  const requested = [];
  for (const rawId of ids ?? []) {
    const id = normalizeResumeIconifyIconName(rawId);
    if (!id) {
      throw new Error(`Invalid Iconify icon ID "${rawId}". Use the prefix:name format.`);
    }
    requested.push(id);
  }
  const uniqueIds = [...new Set(requested)].sort();
  if (uniqueIds.length === 0) return {};

  const cachePath = options.cachePath;
  const cache = await readIconCache(cachePath);
  const missing = uniqueIds.filter((id) => !Object.hasOwn(cache, id));

  if (missing.length > 0) {
    const fetchIcon = options.fetch ?? globalThis.fetch;
    if (typeof fetchIcon !== "function") {
      throw new Error("Loading Iconify icons requires a fetch implementation.");
    }
    const fetched = await Promise.all(
      missing.map(async (id) => [id, await fetchIconifyIcon(id, fetchIcon, options.signal)]),
    );
    for (const [id, asset] of fetched) {
      cache[id] = asset;
    }
    await writeIconCache(cachePath, cache);
  }

  return Object.fromEntries(uniqueIds.map((id) => [id, cache[id]]));
}

async function fetchIconifyIcon(id, fetchIcon, signal) {
  const [prefix, name] = id.split(":");
  const timeoutSignal = AbortSignal.timeout(ICON_FETCH_TIMEOUT_MS);
  const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
  const url = `${RESUME_ICONIFY_API}/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg`;

  let response;
  try {
    response = await fetchIcon(url, {
      headers: { Accept: "image/svg+xml" },
      signal: requestSignal,
    });
  } catch (error) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const detail = error instanceof Error ? error.message : "network error";
    throw new Error(`Unable to load Iconify icon "${id}": ${detail}.`);
  }

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(
        `Unknown Iconify icon "${id}". Find valid IDs at https://icon-sets.iconify.design/.`,
      );
    }
    throw new Error(`Unable to load Iconify icon "${id}" (HTTP ${response.status}).`);
  }

  const asset = parseIconifySvg(await response.text());
  if (!asset) {
    throw new Error(`Iconify icon "${id}" returned an invalid or unsafe SVG.`);
  }
  return asset;
}

async function readIconCache(cachePath) {
  if (!cachePath) return {};
  try {
    const parsed = JSON.parse(await readFile(cachePath, "utf8"));
    if (!isRecord(parsed) || parsed.version !== ICON_CACHE_VERSION || !isRecord(parsed.icons)) {
      return {};
    }
    const icons = {};
    for (const [id, value] of Object.entries(parsed.icons)) {
      const normalized = normalizeResumeIconifyIconName(id);
      const asset = parseResumeIconifyAsset(value);
      if (normalized === id && asset) icons[id] = asset;
    }
    return icons;
  } catch {
    return {};
  }
}

async function writeIconCache(cachePath, cache) {
  if (!cachePath) return;
  await mkdir(dirname(cachePath), { recursive: true });
  const icons = Object.fromEntries(
    Object.entries(cache).sort(([left], [right]) => left.localeCompare(right)),
  );
  await writeFile(
    cachePath,
    `${JSON.stringify({ version: ICON_CACHE_VERSION, icons }, null, 2)}\n`,
    "utf8",
  );
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
