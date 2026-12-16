import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const CODE_ROOTS = [
  "app",
  "components",
  "layouts",
  "lib",
  "public",
  "tools/build-cache",
  "tools/sealed-pages",
];

const CODE_ROOT_FILES = [
  "content/authors.yaml",
  "content/config.yaml",
  "next.config.mjs",
  "package.json",
  "pnpm-lock.yaml",
  "postcss.config.mjs",
  "postcss.filter-site-themes.cjs",
  "source.config.ts",
  "tsconfig.json",
];

const EXCLUDED_PATHS = new Set([
  "public/resume-pdf-artifact.json",
  "public/sealed-content",
  "public/sealed-resume-pdf",
]);

const IGNORED_NAMES = new Set([".DS_Store"]);
const PUBLIC_ENV_PREFIX = "NEXT_PUBLIC_";

export function computeCodeHash(projectRoot, env = process.env) {
  const hash = createHash("sha256");
  const files = [];

  for (const relativePath of CODE_ROOT_FILES) {
    files.push(relativePath);
  }

  for (const relativeRoot of CODE_ROOTS) {
    collectFiles(projectRoot, join(projectRoot, relativeRoot), files);
  }

  const uniqueFiles = [...new Set(files)].sort();
  for (const relativePath of uniqueFiles) {
    let bytes;
    try {
      bytes = readFileSync(join(projectRoot, relativePath));
    } catch {
      continue;
    }
    hash.update(relativePath);
    hash.update("\0");
    hash.update(bytes);
    hash.update("\0");
  }

  const publicEnv = Object.entries(env)
    .filter(([name]) => name.startsWith(PUBLIC_ENV_PREFIX))
    .sort(([left], [right]) => left.localeCompare(right));
  hash.update(JSON.stringify(publicEnv));

  return hash.digest("hex");
}

export function buildIdForCodeHash(codeHash) {
  return `cnl-${codeHash.slice(0, 20)}`;
}

function collectFiles(projectRoot, directory, files) {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return;
  }

  entries.sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name)) continue;

    const absolutePath = join(directory, entry.name);
    const relativePath = relative(projectRoot, absolutePath).split(sep).join("/");
    if (EXCLUDED_PATHS.has(relativePath)) continue;

    if (entry.isDirectory()) {
      collectFiles(projectRoot, absolutePath, files);
    } else if (entry.isFile()) {
      files.push(relativePath);
    }
  }
}
