import { spawn } from "node:child_process";
import { existsSync, readdirSync, watch as watchFileSystem } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { DEFAULT_KEYRING_FILE, prepareSealedContent, SEALED_MANIFEST_FILE } from "./content.js";
import { loadKeyring } from "./node.js";

export async function runSiteDev(forwardedArguments = []) {
  const projectRoot = resolve(process.cwd());
  const port = resolvePort(forwardedArguments);
  const origin = resolveDevOrigin(port);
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
        `[sealed-pages] Refreshed ${result.pages.length} encrypted page(s); Next.js will recompile changed stubs.`,
      );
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

  const closeWatchers = [
    watchTree(join(projectRoot, "content", "docs"), scheduleRefresh),
    watchTree(join(projectRoot, "content", "blog"), scheduleRefresh),
  ];

  const cleanup = () => {
    if (timer) clearTimeout(timer);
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

function printReady(origin, keyringPath, result, keys) {
  if (result.pages.length === 0) return;

  console.log("\nEncrypted documents:");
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

async function resolveSiteUrl(projectRoot, explicit) {
  const configured =
    explicit?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    (await readConfiguredSiteUrl(projectRoot)) ||
    "http://localhost:3000";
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

function watchTree(root, callback) {
  if (!existsSync(root)) return () => {};

  const watchers = new Map();

  const close = () => {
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
    if (existsSync(root)) scan(root);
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
