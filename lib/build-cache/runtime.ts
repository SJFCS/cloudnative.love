import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";

export type BuildCacheOutputKind = "page" | "file";

export interface CachedStaticParam {
  cacheKey: string;
  fingerprint: string;
  outputKind: BuildCacheOutputKind;
  outputPath: string;
}

interface CacheManifestEntry {
  key: string;
  fingerprint: string;
  kind: BuildCacheOutputKind;
  path: string;
  files: string[];
}

interface CacheManifest {
  version: 1;
  codeHash?: string;
  families?: Record<string, CacheManifestEntry[]>;
}

interface BuildState {
  version: 1;
  family: string;
  generated: string[];
  cached: string[];
  items: Record<
    string,
    {
      fingerprint: string;
      kind: BuildCacheOutputKind;
      path: string;
    }
  >;
}

let manifestCache:
  | {
      cacheDir: string;
      manifest: CacheManifest | null;
    }
  | undefined;
let preparedStateDir: string | undefined;

export function getBuildCodeHash(): string {
  return process.env.CLOUDNATIVE_BUILD_CODE_HASH?.trim() || "uncached";
}

export function isBuildCacheForced(): boolean {
  return process.env.CLOUDNATIVE_FORCE_BUILD === "1";
}

export function getBuildCacheDir(): string | undefined {
  const cacheDir = process.env.CLOUDNATIVE_BUILD_CACHE_DIR?.trim();
  return cacheDir || undefined;
}

export function sha256(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

export function routeToOutputPath(route: string): string {
  let decoded = route;
  try {
    decoded = decodeURIComponent(route);
  } catch {
    // Keep the original route when it contains a literal percent sequence.
  }
  return decoded.replace(/^\/+|\/+$/g, "");
}

export function isSafeRelativePath(path: string): boolean {
  if (!path || path.includes("\0") || isAbsolute(path)) return false;
  return !path
    .split(/[\\/]/)
    .some((segment) => segment === "" || segment === "." || segment === "..");
}

export function cacheArtifactFilesDirectory(cacheDir: string, family: string, key: string) {
  const artifactId = sha256(`${family}\0${key}`).slice(0, 32);
  return join(cacheDir, "artifacts", artifactId, "files");
}

export function selectStaticParams<T extends CachedStaticParam>(family: string, items: T[]): T[] {
  const cacheDir = getBuildCacheDir();
  if (!cacheDir || items.length === 0) return items;

  const force = isBuildCacheForced();
  const manifest = force ? null : loadManifest(cacheDir);
  const previous = new Map(
    (manifest?.families?.[family] ?? []).map((entry) => [entry.key, entry] as const),
  );
  const generated = new Set<string>();
  const cached: string[] = [];
  const stateItems: BuildState["items"] = {};

  for (const item of items) {
    stateItems[item.cacheKey] = {
      fingerprint: item.fingerprint,
      kind: item.outputKind,
      path: item.outputPath,
    };

    const entry = previous.get(item.cacheKey);
    const cacheHit =
      !force &&
      entry !== undefined &&
      entry.fingerprint === item.fingerprint &&
      entry.kind === item.outputKind &&
      entry.path === item.outputPath &&
      entry.files.length > 0 &&
      entry.files.every((file) => {
        if (!isSafeRelativePath(file)) return false;
        return existsSync(join(cacheArtifactFilesDirectory(cacheDir, family, item.cacheKey), file));
      });

    if (cacheHit) {
      cached.push(item.cacheKey);
    } else {
      generated.add(item.cacheKey);
    }
  }

  let selected = items.filter((item) => generated.has(item.cacheKey));
  if (selected.length === 0) {
    const [sentinel] = items;
    if (!sentinel) return [];

    generated.add(sentinel.cacheKey);
    const cachedIndex = cached.indexOf(sentinel.cacheKey);
    if (cachedIndex !== -1) cached.splice(cachedIndex, 1);
    selected = [sentinel];
  }

  writeState(cacheDir, {
    version: 1,
    family,
    generated: [...generated],
    cached,
    items: stateItems,
  });

  return selected;
}

function loadManifest(cacheDir: string): CacheManifest | null {
  if (manifestCache?.cacheDir === cacheDir) return manifestCache.manifest;

  let manifest: CacheManifest | null = null;
  try {
    const parsed = JSON.parse(
      readFileSync(join(cacheDir, "manifest.json"), "utf8"),
    ) as CacheManifest;
    if (
      parsed?.version === 1 &&
      parsed.families &&
      typeof parsed.families === "object" &&
      !Array.isArray(parsed.families)
    ) {
      manifest = parsed;
    }
  } catch {
    manifest = null;
  }

  manifestCache = { cacheDir, manifest };
  return manifest;
}

function writeState(cacheDir: string, state: BuildState) {
  const stateDirectory = join(cacheDir, "state");
  if (preparedStateDir !== stateDirectory) {
    mkdirSync(stateDirectory, { recursive: true });
    preparedStateDir = stateDirectory;
  }

  const safeFamily = state.family.replace(/[^A-Za-z0-9_-]/g, "_");
  const statePath = join(stateDirectory, `${safeFamily}-${process.pid}-${randomUUID()}.json`);
  writeFileSync(statePath, `${JSON.stringify(state)}\n`);
}
