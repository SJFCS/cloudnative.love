import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { readSealedFeatures } from "../sealed-pages/features.js";
import { buildIdForCodeHash, computeCodeHash } from "./fingerprint.mjs";

const projectRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const outDir = resolve(projectRoot, "out");
const cacheDir = resolve(
  projectRoot,
  process.env.CLOUDNATIVE_BUILD_CACHE_DIR?.trim() || ".next/cache/cloudnative-build",
);
const ogCacheDir = resolve(
  projectRoot,
  process.env.CLOUDNATIVE_OG_CACHE_DIR?.trim() || ".next/cache/cloudnative-og",
);
const stateDir = join(cacheDir, "state");
const manifestPath = join(cacheDir, "manifest.json");
const force = process.env.CLOUDNATIVE_FORCE_BUILD === "1" || process.argv.includes("--force");

async function main() {
  const codeHash = computeCodeHash(projectRoot, process.env);
  const buildId = buildIdForCodeHash(codeHash);
  const previousManifest = force ? null : await readManifest(manifestPath);

  await mkdir(cacheDir, { recursive: true });
  await rm(stateDir, { recursive: true, force: true });
  await mkdir(stateDir, { recursive: true });

  const nextEnv = {
    ...process.env,
    NEXT_TELEMETRY_DISABLED: process.env.NEXT_TELEMETRY_DISABLED ?? "1",
    CLOUDNATIVE_BUILD_CACHE_DIR: cacheDir,
    CLOUDNATIVE_BUILD_CODE_HASH: codeHash,
    CLOUDNATIVE_BUILD_ID: buildId,
    CLOUDNATIVE_OG_CACHE_DIR: ogCacheDir,
    ...(force ? { CLOUDNATIVE_FORCE_BUILD: "1" } : {}),
  };
  delete nextEnv.SEALED_PAGES_KEYRING;

  console.log(`[build-cache] buildId=${buildId} cache=${relative(projectRoot, cacheDir)}`);
  const exitCode = await runNextBuild(nextEnv);
  if (exitCode !== 0) {
    process.exitCode = exitCode ?? 1;
    return;
  }

  const features = await readSealedFeatures(projectRoot);
  if (!features.encryptionEnabled || !features.resumeEnabled) {
    await rm(join(outDir, "resume"), { recursive: true, force: true });
    await rm(join(outDir, "sealed-resume-pdf"), { recursive: true, force: true });
    await rm(join(outDir, "resume-pdf-artifact.json"), { force: true });
  }
  if (!features.encryptionEnabled) {
    await rm(join(outDir, "sealed-content"), { recursive: true, force: true });
  }

  const states = await readBuildStates(stateDir);
  if (states.size === 0) {
    throw new Error(
      "No build cache state was recorded during next build; refusing to finalize a partial export.",
    );
  }

  const manifest = {
    version: 1,
    codeHash,
    families: {},
  };
  let generatedCount = 0;
  let reusedCount = 0;

  for (const [family, state] of [...states].sort(([left], [right]) => left.localeCompare(right))) {
    const previousEntries = new Map(
      (previousManifest?.families?.[family] ?? []).map((entry) => [entry.key, entry]),
    );
    const entries = [];

    for (const key of [...state.generated].sort()) {
      const item = state.items.get(key);
      if (!item) throw new Error(`Build cache state for "${family}" is missing item "${key}".`);

      const files = await snapshotGeneratedRoute(family, key, item);
      entries.push({
        key,
        fingerprint: item.fingerprint,
        kind: item.kind,
        path: item.path,
        files,
      });
      generatedCount++;
    }

    for (const key of [...state.cached].sort()) {
      if (state.generated.has(key)) continue;

      const item = state.items.get(key);
      const previous = previousEntries.get(key);
      if (!item || !previous) {
        throw new Error(
          `Build cache entry "${family}:${key}" is missing from the previous manifest.`,
        );
      }
      if (
        previous.fingerprint !== item.fingerprint ||
        previous.kind !== item.kind ||
        previous.path !== item.path
      ) {
        throw new Error(
          `Build cache entry "${family}:${key}" no longer matches the current build.`,
        );
      }

      await restoreCachedRoute(family, previous);
      entries.push(previous);
      reusedCount++;
    }

    entries.sort((left, right) => left.key.localeCompare(right.key));
    manifest.families[family] = entries;
  }

  await writeManifest(manifestPath, manifest);
  await pruneUnusedArtifacts(manifest);

  console.log(
    `[build-cache] generated ${generatedCount} route(s), reused ${reusedCount} cached route(s).`,
  );
}

function runNextBuild(env) {
  const nextBin = join(projectRoot, "node_modules/next/dist/bin/next");
  if (!existsSync(nextBin)) {
    throw new Error(`Next.js CLI was not found at ${nextBin}.`);
  }

  return new Promise((resolveExit, reject) => {
    const child = spawn(process.execPath, [nextBin, "build"], {
      cwd: projectRoot,
      env,
      stdio: "inherit",
    });

    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (signal) {
        console.error(`[build-cache] next build terminated by signal ${signal}.`);
        resolveExit(1);
        return;
      }
      resolveExit(code ?? 1);
    });
  });
}

async function readBuildStates(directory) {
  const merged = new Map();
  let names;
  try {
    names = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
  } catch (error) {
    if (error.code === "ENOENT") return merged;
    throw error;
  }

  for (const name of names) {
    const parsed = JSON.parse(await readFile(join(directory, name), "utf8"));
    if (
      parsed?.version !== 1 ||
      typeof parsed.family !== "string" ||
      !parsed.items ||
      typeof parsed.items !== "object" ||
      !Array.isArray(parsed.generated) ||
      !Array.isArray(parsed.cached)
    ) {
      throw new Error(`Invalid build cache state: ${name}`);
    }

    let state = merged.get(parsed.family);
    if (!state) {
      state = {
        items: new Map(),
        generated: new Set(),
        cached: new Set(),
      };
      merged.set(parsed.family, state);
    }

    for (const [key, item] of Object.entries(parsed.items)) {
      if (
        !item ||
        typeof item.fingerprint !== "string" ||
        (item.kind !== "page" && item.kind !== "file") ||
        typeof item.path !== "string"
      ) {
        throw new Error(`Invalid build cache item "${parsed.family}:${key}" in ${name}`);
      }
      const existing = state.items.get(key);
      if (
        existing &&
        (existing.fingerprint !== item.fingerprint ||
          existing.kind !== item.kind ||
          existing.path !== item.path)
      ) {
        throw new Error(`Conflicting build cache items for "${parsed.family}:${key}".`);
      }
      state.items.set(key, {
        fingerprint: item.fingerprint,
        kind: item.kind,
        path: item.path,
      });
    }

    for (const key of parsed.generated) {
      if (typeof key !== "string") throw new Error(`Invalid generated key in ${name}`);
      state.generated.add(key);
    }
    for (const key of parsed.cached) {
      if (typeof key !== "string") throw new Error(`Invalid cached key in ${name}`);
      state.cached.add(key);
    }
  }

  for (const [family, state] of merged) {
    for (const key of [...state.generated, ...state.cached]) {
      if (!state.items.has(key)) {
        throw new Error(`Build cache state for "${family}" references unknown item "${key}".`);
      }
    }
  }

  return merged;
}

async function snapshotGeneratedRoute(family, key, item) {
  assertSafeRelativePath(item.path, `${family}:${key}`);

  const artifactRoot = join(cacheDir, "artifacts", artifactIdFor(family, key));
  const filesDir = join(artifactRoot, "files");
  await rm(artifactRoot, { recursive: true, force: true });
  await mkdir(filesDir, { recursive: true });

  const files = [];

  if (item.kind === "page") {
    const pageDir = resolveInside(outDir, item.path);
    let entries;
    try {
      entries = await readdir(pageDir, { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") {
        throw new Error(`Generated page output is missing for "${family}:${key}" (${item.path}).`);
      }
      throw error;
    }

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const source = join(pageDir, entry.name);
      const relativePath = toPosixPath(relative(outDir, source));
      assertSafeRelativePath(relativePath, `${family}:${key}`);
      const destination = resolveInside(filesDir, relativePath);
      await mkdir(dirname(destination), { recursive: true });
      await copyFile(source, destination);
      files.push(relativePath);
    }

    if (!files.some((file) => file.endsWith("/index.html"))) {
      throw new Error(`Generated page output is incomplete for "${family}:${key}" (${item.path}).`);
    }
  } else {
    const source = resolveInside(outDir, item.path);
    const sourceStat = await stat(source).catch((error) => {
      if (error.code === "ENOENT") {
        throw new Error(`Generated file output is missing for "${family}:${key}" (${item.path}).`);
      }
      throw error;
    });
    if (!sourceStat.isFile()) {
      throw new Error(`Generated file output is not a file for "${family}:${key}" (${item.path}).`);
    }

    const relativePath = toPosixPath(relative(outDir, source));
    assertSafeRelativePath(relativePath, `${family}:${key}`);
    const destination = resolveInside(filesDir, relativePath);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(source, destination);
    files.push(relativePath);
  }

  files.sort();
  return files;
}

async function restoreCachedRoute(family, entry) {
  if (!Array.isArray(entry.files) || entry.files.length === 0) {
    throw new Error(`Cached route "${family}:${entry.key}" has no files.`);
  }

  const filesDir = join(cacheDir, "artifacts", artifactIdFor(family, entry.key), "files");
  for (const relativePath of entry.files) {
    assertSafeRelativePath(relativePath, `${family}:${entry.key}`);
    const source = resolveInside(filesDir, relativePath);
    const sourceStat = await stat(source).catch((error) => {
      if (error.code === "ENOENT") {
        throw new Error(
          `Cached artifact is missing for "${family}:${entry.key}" (${relativePath}). Run a forced build to refresh the cache.`,
        );
      }
      throw error;
    });
    if (!sourceStat.isFile()) {
      throw new Error(
        `Cached artifact is not a file for "${family}:${entry.key}" (${relativePath}).`,
      );
    }

    const destination = resolveInside(outDir, relativePath);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(source, destination);
  }
}

async function readManifest(path) {
  try {
    const parsed = JSON.parse(await readFile(path, "utf8"));
    if (
      parsed?.version !== 1 ||
      !parsed.families ||
      typeof parsed.families !== "object" ||
      Array.isArray(parsed.families)
    ) {
      return null;
    }
    for (const entries of Object.values(parsed.families)) {
      if (!Array.isArray(entries)) return null;
      for (const entry of entries) {
        if (
          !entry ||
          typeof entry.key !== "string" ||
          typeof entry.fingerprint !== "string" ||
          (entry.kind !== "page" && entry.kind !== "file") ||
          typeof entry.path !== "string" ||
          !Array.isArray(entry.files)
        ) {
          return null;
        }
      }
    }
    return parsed;
  } catch (error) {
    if (error.code === "ENOENT" || error instanceof SyntaxError) return null;
    throw error;
  }
}

async function writeManifest(path, manifest) {
  const temporaryPath = `${path}.${process.pid}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(manifest, null, 2)}\n`);
  await rename(temporaryPath, path);
}

async function pruneUnusedArtifacts(manifest) {
  const artifactsDir = join(cacheDir, "artifacts");
  if (!existsSync(artifactsDir)) return;

  const referenced = new Set();
  for (const [family, entries] of Object.entries(manifest.families)) {
    for (const entry of entries) {
      referenced.add(artifactIdFor(family, entry.key));
    }
  }

  for (const entry of await readdir(artifactsDir, { withFileTypes: true })) {
    if (entry.isDirectory() && !referenced.has(entry.name)) {
      await rm(join(artifactsDir, entry.name), { recursive: true, force: true });
    }
  }
}

function artifactIdFor(family, key) {
  return createHash("sha256").update(`${family}\0${key}`).digest("hex").slice(0, 32);
}

function assertSafeRelativePath(path, label) {
  if (!isSafeRelativePath(path)) {
    throw new Error(`Unsafe build cache path for ${label}: ${path}`);
  }
}

function isSafeRelativePath(path) {
  if (!path || path.includes("\0") || isAbsolute(path)) return false;
  return !path
    .split(/[\\/]/)
    .some((segment) => segment === "" || segment === "." || segment === "..");
}

function resolveInside(root, relativePath) {
  const target = resolve(root, relativePath);
  const relativeTarget = relative(root, target);
  if (
    relativeTarget === ".." ||
    relativeTarget.startsWith(`..${sep}`) ||
    isAbsolute(relativeTarget)
  ) {
    throw new Error(`Path escapes build cache root: ${relativePath}`);
  }
  return target;
}

function toPosixPath(path) {
  return path.split(sep).join("/");
}

main().catch((error) => {
  console.error(`[build-cache] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
