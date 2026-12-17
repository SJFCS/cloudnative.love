import { spawn } from "node:child_process";
import { existsSync, readdirSync, statSync, watch as watchFileSystem } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { parse as parseYaml } from "yaml";
import { DEFAULT_KEYRING_FILE, prepareSealedContent, SEALED_MANIFEST_FILE } from "./content.js";
import { readSealedFeatures } from "./features.js";
import { loadKeyring } from "./node.js";
import {
  generateResumePdfs,
  RESUME_PDF_KINDS,
  RESUME_PDF_METADATA_FILE,
  RESUME_PDF_OUT_METADATA_FILE,
  RESUME_PDF_PUBLIC_METADATA_FILE,
  resumePdfSkipMessage,
} from "./pdf.js";

export async function runSiteDev(forwardedArguments = []) {
  const projectRoot = resolve(process.cwd());
  const port = resolvePort(forwardedArguments);
  const origin = resolveDevOrigin(port);
  const localOrigin = `http://localhost:${port}`;
  const keyringPath = resolveKeyringPath(projectRoot);

  const initial = await prepareSealedContent({
    projectRoot,
    keyringPath,
    autoGenerateKeys: true,
  });
  const keys = initial.pages.length > 0 ? await loadKeyring(keyringPath) : new Map();
  printReady(origin, keyringPath, initial, keys);

  const nextBinary = join(projectRoot, "node_modules", "next", "dist", "bin", "next");
  const childEnvironment = { ...process.env };
  delete childEnvironment.SEALED_PAGES_KEYRING;

  const child = spawn(process.execPath, [nextBinary, "dev", ...forwardedArguments], {
    cwd: projectRoot,
    env: {
      ...childEnvironment,
      NEXT_PUBLIC_SITE_URL: childEnvironment.NEXT_PUBLIC_SITE_URL || origin,
    },
    stdio: "inherit",
  });

  let timer;
  let preparing = false;
  let queued = false;
  let pdfTimer;
  let pdfRunning = false;
  let pdfQueued = false;
  const pdfAbortController = new AbortController();

  const refreshResumePdfs = async () => {
    pdfTimer = undefined;
    if (pdfRunning) {
      pdfQueued = true;
      return;
    }
    pdfRunning = true;
    try {
      const features = await readSealedFeatures(projectRoot);
      if (features.encryptionEnabled && features.resumeEnabled) {
        await waitForNextServer(localOrigin, pdfAbortController.signal);
      }
      if (pdfAbortController.signal.aborted) return;
      const result = await generateResumePdfs({
        projectRoot,
        origin: localOrigin,
        keyringPath,
        signal: pdfAbortController.signal,
      });
      console.log(
        result.artifact
          ? `[sealed-pages] Generated ${result.artifact.documents.length} encrypted resume PDF(s).`
          : `[sealed-pages] ${resumePdfSkipMessage(result.skippedReason)}`,
      );
    } catch (error) {
      if (!pdfAbortController.signal.aborted) {
        console.error(
          `[sealed-pages] ${error instanceof Error ? error.message : "Unable to generate resume PDFs."}`,
        );
      }
    } finally {
      pdfRunning = false;
      if (pdfQueued && !pdfAbortController.signal.aborted) {
        pdfQueued = false;
        schedulePdfRefresh(200);
      }
    }
  };

  const schedulePdfRefresh = (delayMs = 420) => {
    if (pdfAbortController.signal.aborted) return;
    if (pdfTimer) clearTimeout(pdfTimer);
    pdfTimer = setTimeout(() => {
      pdfTimer = undefined;
      void refreshResumePdfs();
    }, delayMs);
  };

  const scheduleRefresh = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      void refresh();
    }, 160);
  };

  const refresh = async () => {
    if (preparing) {
      queued = true;
      return;
    }
    preparing = true;
    try {
      const result = await prepareSealedContent({
        projectRoot,
        keyringPath,
        autoGenerateKeys: true,
      });
      console.log(
        `[sealed-pages] Refreshed ${result.pages.length} encrypted page(s); Next.js will recompile changed content.`,
      );
      schedulePdfRefresh();
    } catch (error) {
      console.error(
        `[sealed-pages] ${error instanceof Error ? error.message : "Unable to refresh encrypted pages."}`,
      );
    } finally {
      preparing = false;
      if (queued) {
        queued = false;
        scheduleRefresh();
      }
    }
  };

  const closeWatchers = [watchContentTree(join(projectRoot, "content"), scheduleRefresh)];
  schedulePdfRefresh(80);

  const cleanup = () => {
    if (timer) clearTimeout(timer);
    if (pdfTimer) clearTimeout(pdfTimer);
    pdfAbortController.abort();
    for (const close of closeWatchers) close();
  };

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => {
      cleanup();
      child.kill(signal);
    });
  }

  child.on("error", (error) => {
    cleanup();
    console.error(`Unable to start Next.js: ${error.message}`);
    process.exitCode = 1;
  });

  child.on("exit", (code) => {
    cleanup();
    if (code && code !== 0) process.exitCode = code;
  });

  await new Promise((resolveExit) => {
    child.on("exit", resolveExit);
  });
}

async function waitForNextServer(origin, signal) {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    try {
      const response = await fetch(`${origin}/resume/`, {
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(5_000)]),
      });
      if (response.ok) {
        const html = await response.text();
        if (html.includes("data-sealed-resume")) return;
      }
    } catch {
      // Next.js may still be compiling or binding the dev port.
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
  }
  throw new Error("Timed out waiting for Next.js before generating resume PDFs.");
}

export async function printContentShareLinks({ projectRoot, keyId, siteUrl, route, keyringPath }) {
  const resolvedKeyringPath = resolveKeyringPath(projectRoot, keyringPath);
  const manifestPath = resolve(projectRoot, SEALED_MANIFEST_FILE);
  const manifest = await readManifest(manifestPath);
  const keys = await loadKeyring(resolvedKeyringPath);
  const key = keys.get(keyId);
  if (!key) throw new Error(`No key exists for "${keyId}" in ${resolvedKeyringPath}.`);

  const normalizedRoute = route ? normalizeRoute(route) : undefined;
  const pages = manifest.pages.filter(
    (page) =>
      page.keyId === keyId && (normalizedRoute === undefined || page.route === normalizedRoute),
  );
  if (pages.length === 0) {
    throw new Error(
      `No prepared encrypted pages use key "${keyId}". Run "pnpm dev" or "pnpm build" first${normalizedRoute ? `, or check --path ${normalizedRoute}` : ""}.`,
    );
  }

  const base = await resolveSiteUrl(projectRoot, siteUrl);
  for (const page of pages) {
    const url = new URL(page.route, base);
    url.hash = `key=${key}`;
    console.log(url.toString());
  }
}

export async function listSealedAddresses({
  projectRoot = process.cwd(),
  dev = false,
  current = false,
  includeKeys = true,
  includeCiphertext = false,
  outDir,
  siteUrl,
  keyringPath,
  color,
} = {}) {
  const root = resolve(projectRoot);
  const resolvedKeyringPath = resolveKeyringPath(root, keyringPath);
  const useColor = resolveColorMode(color);
  let pages;
  let pdfMetadata;
  let pdfNote = "";

  if (current) {
    const currentExport = await collectCurrentOutAddresses({ projectRoot: root, outDir });
    pages = currentExport.pages;
    pdfMetadata = currentExport.pdfMetadata;
    console.log(
      `${styleText("Current static export:", TERMINAL_STYLES.dim, useColor)} ${styleText(
        currentExport.label,
        TERMINAL_STYLES.cyan,
        useColor,
      )}\n`,
    );
  } else {
    if (outDir) throw new Error('--out can only be used with "--current".');
    const result = await prepareSealedContent({
      projectRoot: root,
      keyringPath: resolvedKeyringPath,
      autoGenerateKeys: dev,
      strictResumeEnv: !dev,
    });
    console.log(
      result.pages.length > 0
        ? `Prepared ${result.pages.length} encrypted content page(s) with the current${dev ? " development" : ""} environment.\n`
        : "Prepared content staging with no encrypted pages.\n",
    );
    pages = result.pages;
    pdfMetadata = await readResumePdfMetadata(root, [
      RESUME_PDF_METADATA_FILE,
      RESUME_PDF_PUBLIC_METADATA_FILE,
    ]);
    pdfNote =
      'PDF ciphertexts come from the latest PDF generation; run "pnpm build" to refresh them.';
  }

  let keys = new Map();
  if (includeKeys) {
    if (!existsSync(resolvedKeyringPath)) {
      throw new Error(
        `No sealed-page keyring exists at ${resolvedKeyringPath}. Run "pnpm dev" or "pnpm sealed:key" first, or pass --no-key to omit share URLs.`,
      );
    }
    keys = await loadKeyring(resolvedKeyringPath);
  } else if (existsSync(resolvedKeyringPath)) {
    try {
      keys = await loadKeyring(resolvedKeyringPath);
    } catch {}
  }

  const base = await resolveSiteUrl(
    root,
    siteUrl,
    dev ? resolveDevOrigin(resolvePort([])) : undefined,
  );
  const entries = pages.map((page) => {
    const artifactId = page.artifactId ?? extractArtifactId(page.ciphertextUrl);
    const keyId = page.keyId ?? (keys.size > 0 ? resolveKeyId(artifactId, keys) : undefined);
    const key = keyId ? keys.get(keyId) : undefined;
    const ciphertextUrl = new URL(page.ciphertextUrl, base).toString();
    let shareUrl;
    if (includeKeys && key) {
      const share = new URL(page.route, base);
      share.hash = `key=${key}`;
      shareUrl = share.toString();
    }
    return { route: page.route, artifactId, keyId, ciphertextUrl, shareUrl };
  });
  entries.sort(compareAddressEntries);

  printAddressEntries(entries, includeKeys, includeCiphertext, useColor);
  if (includeCiphertext) {
    printPdfEntries(pdfMetadata, base, pdfNote, useColor);
  }

  return { pages: entries, pdfMetadata, baseUrl: base };
}

export async function collectCurrentOutAddresses({
  projectRoot = process.cwd(),
  outDir = "out",
} = {}) {
  const root = resolve(projectRoot);
  const resolvedOut = resolve(root, outDir || "out");
  if (!existsSync(resolvedOut)) {
    throw new Error(`No static export exists at ${resolvedOut}. Run "pnpm build" first.`);
  }

  const pages = [];
  for (const file of await collectHtmlFiles(resolvedOut)) {
    const html = await readFile(file, "utf8");
    const urls = new Set(html.match(/\/sealed-content\/v1\/[a-z0-9-]+\/[a-f0-9]{64}\.bin/g) ?? []);
    if (urls.size === 0) continue;
    const route = routeForExportFile(relative(resolvedOut, file).split(sep).join("/"));
    if (!route) continue;
    for (const ciphertextUrl of [...urls].sort()) {
      pages.push({ route, ciphertextUrl });
    }
  }

  return {
    outDir: resolvedOut,
    label: relative(root, resolvedOut).split(sep).join("/") || ".",
    pages,
    pdfMetadata: await readResumePdfMetadata(resolvedOut, [RESUME_PDF_OUT_METADATA_FILE]),
  };
}

export async function readManifest(path = resolve(process.cwd(), SEALED_MANIFEST_FILE)) {
  let content;
  try {
    content = await readFile(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(
        `No sealed-page manifest exists at ${path}. Run "pnpm dev" or "pnpm build" first.`,
      );
    }
    throw error;
  }
  const parsed = JSON.parse(content);
  if (parsed?.version !== 1 || !Array.isArray(parsed.pages)) {
    throw new Error(`Unsupported sealed-page manifest at ${path}.`);
  }
  return parsed;
}

async function collectHtmlFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectHtmlFiles(path)));
    } else if (entry.isFile() && entry.name.endsWith(".html")) {
      files.push(path);
    }
  }
  return files;
}

function routeForExportFile(relativePath) {
  if (relativePath === "404.html") return undefined;
  if (relativePath === "index.html") return "/";
  if (relativePath.endsWith("/index.html")) {
    return `/${relativePath.slice(0, -"index.html".length)}`;
  }
  if (relativePath.endsWith(".html")) return `/${relativePath}`;
  return undefined;
}

function extractArtifactId(ciphertextUrl) {
  const match = ciphertextUrl.match(/\/sealed-content\/v1\/([a-z0-9-]+)\/[a-f0-9]{64}\.bin$/);
  return match?.[1];
}

function resolveKeyId(artifactId, keys) {
  if (!artifactId) return undefined;
  const digest = artifactId.slice(-16);
  if (!/^[a-f0-9]{16}$/.test(digest)) return undefined;
  let matched;
  for (const keyId of keys.keys()) {
    const prefix = keyId.slice(0, 46).replace(/-+$/g, "") || "page";
    if (artifactId === `${prefix}-${digest}` && (!matched || keyId.length > matched.length)) {
      matched = keyId;
    }
  }
  return matched;
}

function compareAddressEntries(left, right) {
  if (left.route === "/resume/" && right.route !== "/resume/") return -1;
  if (right.route === "/resume/" && left.route !== "/resume/") return 1;
  return (
    left.route.localeCompare(right.route) || left.ciphertextUrl.localeCompare(right.ciphertextUrl)
  );
}

function printAddressEntries(entries, includeKeys, includeCiphertext, color) {
  if (entries.length === 0) {
    console.log(styleText("No encrypted pages found.", TERMINAL_STYLES.dim, color));
    return;
  }

  const groups = new Map();
  for (const entry of entries) {
    const groupId = entry.keyId ?? entry.artifactId ?? "unknown";
    const group = groups.get(groupId);
    if (group) group.push(entry);
    else groups.set(groupId, [entry]);
  }

  console.log(styleText("Encrypted pages", TERMINAL_STYLES.boldCyan, color));
  for (const [groupId, group] of groups) {
    const countSuffix =
      group.length > 1
        ? `  ${styleText(`(${group.length} routes)`, TERMINAL_STYLES.dim, color)}`
        : "";
    console.log(`  ${styleText(groupId, TERMINAL_STYLES.boldMagenta, color)}${countSuffix}`);
    for (const entry of group) {
      console.log(`    ${styleText(entry.route, TERMINAL_STYLES.bold, color)}`);
      if (includeCiphertext) {
        console.log(
          `      ${styleText("ciphertext:", TERMINAL_STYLES.dim, color)}   ${styleText(
            entry.ciphertextUrl,
            TERMINAL_STYLES.cyan,
            color,
          )}`,
        );
      }
      if (includeKeys) {
        const value = entry.shareUrl
          ? styleShareUrl(entry.shareUrl, color)
          : styleText(
              `unavailable (no key for "${entry.keyId ?? entry.artifactId ?? "unknown"}")`,
              TERMINAL_STYLES.yellow,
              color,
            );
        console.log(`      ${styleText("share URL:", TERMINAL_STYLES.dim, color)}    ${value}`);
      }
    }
  }
}

function printPdfEntries(pdfMetadata, base, note, color) {
  if (!pdfMetadata || pdfMetadata.documents.length === 0) return;
  console.log(
    `\n${styleText(
      `Resume PDFs${note ? " (last generated)" : ""}`,
      TERMINAL_STYLES.boldCyan,
      color,
    )}`,
  );
  for (const document of pdfMetadata.documents) {
    const kind = styleText(document.kind.padEnd(10), TERMINAL_STYLES.yellow, color);
    const url = styleText(
      new URL(document.ciphertextUrl, base).toString(),
      TERMINAL_STYLES.cyan,
      color,
    );
    console.log(`  ${kind} ${url}`);
  }
  if (note) console.log(`\n${styleText(note, TERMINAL_STYLES.dim, color)}`);
}

export const TERMINAL_STYLES = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  boldMagenta: "\x1b[1;35m",
  boldCyan: "\x1b[1;36m",
  boldRed: "\x1b[1;31m",
  boldYellow: "\x1b[1;33m",
};

export function resolveColorMode(explicit) {
  if (explicit === true) return true;
  if (explicit === false) return false;
  if (process.env.FORCE_COLOR !== undefined) {
    return process.env.FORCE_COLOR !== "0" && process.env.FORCE_COLOR !== "false";
  }
  if (process.env.NO_COLOR !== undefined) return false;
  return Boolean(process.stdout.isTTY) && process.env.TERM !== "dumb";
}

export function styleText(text, style, enabled) {
  return enabled ? `${style}${text}${TERMINAL_STYLES.reset}` : text;
}

function styleShareUrl(url, enabled) {
  if (!enabled) return url;
  const fragmentIndex = url.indexOf("#key=");
  if (fragmentIndex === -1) {
    return `${TERMINAL_STYLES.green}${url}${TERMINAL_STYLES.reset}`;
  }
  return `${TERMINAL_STYLES.green}${url.slice(0, fragmentIndex)}${
    TERMINAL_STYLES.reset
  }${TERMINAL_STYLES.boldYellow}${url.slice(fragmentIndex)}${TERMINAL_STYLES.reset}`;
}

async function readResumePdfMetadata(baseDirectory, relativePaths) {
  for (const relativePath of relativePaths) {
    let parsed;
    try {
      parsed = JSON.parse(await readFile(resolve(baseDirectory, relativePath), "utf8"));
    } catch {
      continue;
    }
    if (parsed?.version !== 1 || !Array.isArray(parsed.documents)) continue;
    const documents = parsed.documents.filter(
      (document) =>
        document &&
        typeof document === "object" &&
        typeof document.ciphertextUrl === "string" &&
        RESUME_PDF_KINDS.includes(document.kind),
    );
    if (documents.length === 0) continue;
    return { ...parsed, documents };
  }
  return null;
}

function printReady(origin, keyringPath, result, keys) {
  if (result.pages.length === 0) return;

  console.log("\nEncrypted pages:");
  for (const page of result.pages) {
    const key = keys.get(page.keyId);
    console.log(`  ${page.route}  (key id: ${page.keyId})`);
    console.log(`  Share URL: ${origin}${page.route}${key ? `#key=${key}` : ""}`);
  }
  console.log(
    `\nKeys are read only by the preparer from ${keyringPath} and are not passed to Next.js.\n`,
  );
}

function resolveKeyringPath(projectRoot, explicit) {
  return resolve(projectRoot, explicit || process.env.SEALED_PAGES_KEYRING || DEFAULT_KEYRING_FILE);
}

function resolveDevOrigin(port) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return `http://localhost:${port}`;
}

function resolvePort(args) {
  let port = Number(process.env.PORT || 3000);
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "-p" || argument === "--port") {
      port = Number(args[index + 1]);
      index += 1;
    } else if (argument.startsWith("--port=")) {
      port = Number(argument.slice("--port=".length));
    } else if (argument.startsWith("-p") && argument.length > 2) {
      port = Number(argument.slice(2));
    }
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("The dev server port must be an integer between 1 and 65535.");
  }
  return port;
}

async function resolveSiteUrl(projectRoot, explicit, fallback) {
  const configured =
    explicit?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    fallback ||
    (await readConfiguredSiteUrl(projectRoot));
  if (!configured) {
    throw new Error(
      "Missing site URL: pass --url, set NEXT_PUBLIC_SITE_URL, or configure site.url in content/config.yaml.",
    );
  }
  let url;
  try {
    url = new URL(configured);
  } catch {
    throw new Error(`Invalid site URL: ${configured}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("The site URL must use HTTP or HTTPS.");
  }
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/+$/, "");
}

async function readConfiguredSiteUrl(projectRoot) {
  try {
    const content = await readFile(join(projectRoot, "content", "config.yaml"), "utf8");
    const config = parseYaml(content);
    return typeof config?.site?.url === "string" ? config.site.url : undefined;
  } catch {
    return undefined;
  }
}

function normalizeRoute(route) {
  if (!route.startsWith("/")) return `/${route}`;
  return route.endsWith("/") ? route : `${route}/`;
}

export function watchContentTree(root, callback, pollIntervalMs = 350) {
  if (!existsSync(root)) return () => {};

  const watchers = new Map();
  let closed = false;
  let lastSnapshot = readTreeSnapshot(root);

  const poll = setInterval(() => {
    if (closed) return;
    try {
      const nextSnapshot = readTreeSnapshot(root);
      if (!sameTreeSnapshot(lastSnapshot, nextSnapshot)) {
        lastSnapshot = nextSnapshot;
        callback();
      }
    } catch {}
  }, pollIntervalMs);
  poll.unref?.();

  const close = () => {
    closed = true;
    clearInterval(poll);
    for (const watcher of watchers.values()) watcher.close();
    watchers.clear();
  };

  const refresh = () => {
    for (const [directory, watcher] of watchers) {
      if (!existsSync(directory)) {
        watcher.close();
        watchers.delete(directory);
      }
    }
    if (existsSync(root)) {
      scan(root);
      try {
        lastSnapshot = readTreeSnapshot(root);
      } catch {}
    }
  };

  const register = (directory) => {
    if (watchers.has(directory)) return;
    try {
      const watcher = watchFileSystem(directory, () => {
        callback();
        setTimeout(refresh, 40);
      });
      watcher.on("error", () => {
        watcher.close();
        watchers.delete(directory);
      });
      watchers.set(directory, watcher);
    } catch {
      // A directory can disappear between scanning and watching.
    }
  };

  const scan = (directory) => {
    register(directory);
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      scan(join(directory, entry.name));
    }
  };

  scan(root);
  return close;
}

function readTreeSnapshot(root) {
  const snapshot = new Map();
  const scan = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        scan(path);
        continue;
      }
      if (!entry.isFile()) continue;
      const stats = statSync(path);
      snapshot.set(path, `${stats.ino}:${stats.size}:${stats.mtimeMs}:${stats.ctimeMs}`);
    }
  };
  scan(root);
  return snapshot;
}

function sameTreeSnapshot(left, right) {
  if (left.size !== right.size) return false;
  for (const [path, signature] of left) {
    if (right.get(path) !== signature) return false;
  }
  return true;
}
