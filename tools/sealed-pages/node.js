import { createHash, randomBytes } from "node:crypto";
import { chmod, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, parse as parsePath, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertPageId,
  createKey,
  decodeKey,
  encryptPageBytes,
  MAX_ENVELOPE_BYTES,
  parseEnvelope,
} from "./format.js";

const READER_DIRECTORY = fileURLToPath(new URL("./reader/", import.meta.url));
const MARKER_FILE = ".sealed-pages";
const MAX_PLAINTEXT_BYTES = MAX_ENVELOPE_BYTES - 64 * 1024;
const LANGUAGE_PATTERN = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/;
const LOADING_LINK_RELATIONS = new Set([
  "apple-touch-icon",
  "dns-prefetch",
  "icon",
  "manifest",
  "mask-icon",
  "modulepreload",
  "preconnect",
  "prefetch",
  "preload",
  "prerender",
  "stylesheet",
]);

const READER_POLICY = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self'",
  "frame-src blob:",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src data: blob:",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
].join("; ");

export async function createOrUpdateKey(keyringPath, pageId, { replace = false } = {}) {
  assertPageId(pageId);
  const absolutePath = resolve(keyringPath);
  let keyring = { version: 1, keys: {} };

  try {
    keyring = await readKeyringFile(absolutePath);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  if (keyring.keys[pageId] && !replace) {
    return { created: false, keyringPath: absolutePath };
  }

  keyring.keys[pageId] = createKey();
  await mkdir(dirname(absolutePath), { recursive: true, mode: 0o700 });
  const temporaryPath = `${absolutePath}.${randomBytes(6).toString("hex")}.tmp`;
  const serialized = `${JSON.stringify(
    { version: 1, keys: Object.fromEntries(Object.entries(keyring.keys).sort()) },
    null,
    2,
  )}\n`;
  await writeFile(temporaryPath, serialized, { mode: 0o600 });
  await chmod(temporaryPath, 0o600);
  await rename(temporaryPath, absolutePath);
  return { created: true, keyringPath: absolutePath };
}

export async function loadKeyring(keyringPath) {
  if (!keyringPath) {
    throw new Error("A keyring path is required when sealing pages.");
  }
  const keyring = await readKeyringFile(resolve(keyringPath));
  const keys = new Map();

  for (const [pageId, key] of Object.entries(keyring.keys)) {
    assertPageId(pageId);
    decodeKey(key);
    keys.set(pageId, key);
  }

  return keys;
}

async function readKeyringFile(path) {
  const content = await readFile(path, "utf8");
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("The sealed-page keyring is not valid JSON.");
  }
  if (
    parsed?.version !== 1 ||
    !parsed.keys ||
    typeof parsed.keys !== "object" ||
    Array.isArray(parsed.keys)
  ) {
    throw new Error("Unsupported sealed-page keyring format.");
  }
  return parsed;
}

export function createShareUrl(readerBaseUrl, pageId, key) {
  assertPageId(pageId);
  decodeKey(key);
  const base = new URL(readerBaseUrl);
  if (!["http:", "https:"].includes(base.protocol)) {
    throw new Error("The reader base URL must use HTTP or HTTPS.");
  }
  base.hash = "";
  base.search = "";
  const path = base.pathname.endsWith("/") ? base.pathname : `${base.pathname}/`;
  base.pathname = `${path}${pageId}/`;
  return `${base.href}#key=${key}`;
}

export function validateSelfContainedHtml(html) {
  if (typeof html !== "string") throw new TypeError("Expected HTML text.");
  if (html.includes("\0")) return ["HTML must not contain NUL characters."];

  const issues = [];
  let cursor = 0;

  while (cursor < html.length) {
    const start = html.indexOf("<", cursor);
    if (start === -1) break;

    if (html.startsWith("<!--", start)) {
      const end = html.indexOf("-->", start + 4);
      cursor = end === -1 ? html.length : end + 3;
      continue;
    }

    if (/^<![^>]*>/s.test(html.slice(start)) || /^<\?/.test(html.slice(start))) {
      const end = html.indexOf(">", start + 2);
      cursor = end === -1 ? html.length : end + 1;
      continue;
    }

    if (/^<\//.test(html.slice(start))) {
      const end = html.indexOf(">", start + 2);
      cursor = end === -1 ? html.length : end + 1;
      continue;
    }

    const end = findTagEnd(html, start + 1);
    if (end === -1) break;
    const rawTag = html.slice(start + 1, end).trim();
    const nameMatch = /^([A-Za-z][A-Za-z0-9:-]*)/.exec(rawTag);
    if (!nameMatch) {
      cursor = end + 1;
      continue;
    }

    const tagName = nameMatch[1].toLowerCase();
    const attributes = parseAttributes(rawTag.slice(nameMatch[0].length));
    cursor = end + 1;

    if (tagName === "script" || tagName === "style") {
      const close = new RegExp(`</${tagName}\\s*>`, "i");
      const rest = html.slice(cursor);
      const closeMatch = close.exec(rest);
      const content = closeMatch ? rest.slice(0, closeMatch.index) : rest;

      if (tagName === "script" && attributes.has("src")) {
        issues.push("<script src> must be replaced by an inline script.");
      }
      if (tagName === "style") validateCss(content, issues);
      if (attributes.has("style")) validateCss(attributes.get("style"), issues);
      cursor = closeMatch ? cursor + closeMatch.index + closeMatch[0].length : html.length;
      continue;
    }

    validateTag(tagName, attributes, issues);
    if (attributes.has("style")) validateCss(attributes.get("style"), issues);
  }

  return [...new Set(issues)];
}

function validateTag(tagName, attributes, issues) {
  if (["base", "embed", "frame", "frameset", "iframe", "object", "portal"].includes(tagName)) {
    issues.push(`<${tagName}> is not supported in a self-contained sealed page.`);
  }

  if (tagName === "meta" && attributes.get("http-equiv")?.toLowerCase() === "refresh") {
    issues.push("Meta refresh is not supported in a sealed page.");
  }
  if (
    tagName === "meta" &&
    attributes.get("http-equiv")?.toLowerCase() === "content-security-policy"
  ) {
    issues.push("Remove the page CSP; the sealed reader applies its sandbox policy.");
  }

  if (tagName === "link") {
    const relations = (attributes.get("rel") ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    if (relations.some((relation) => LOADING_LINK_RELATIONS.has(relation))) {
      issues.push("Resource <link> tags must be replaced by inline styles or data.");
    }
  }

  if (tagName === "script" && attributes.has("src")) {
    issues.push("<script src> must be replaced by an inline script.");
  }

  if (attributes.has("srcset")) {
    issues.push("srcset is not supported; embed one inline data image instead.");
  }

  const resourceAttributes = ["src", "poster", "data"];
  for (const attribute of resourceAttributes) {
    if (!attributes.has(attribute) || tagName === "a") continue;
    const value = attributes.get(attribute).trim();
    if (!/^data:/i.test(value)) {
      issues.push(
        `The ${attribute} attribute on <${tagName}> must contain the resource as a data URL.`,
      );
    }
  }

  if (tagName === "image" || tagName === "use") {
    for (const attribute of ["href", "xlink:href"]) {
      const value = attributes.get(attribute);
      if (!value) continue;
      if (tagName === "use" && value.startsWith("#")) continue;
      if (!/^data:/i.test(value.trim())) {
        issues.push(`External SVG references are not supported on <${tagName}>.`);
      }
    }
  }

  if (tagName === "a" && attributes.has("href")) {
    const target = attributes.get("href").trim().toLowerCase();
    if (
      target.startsWith("javascript:") ||
      target.startsWith("vbscript:") ||
      target.startsWith("data:")
    ) {
      issues.push("Script, data, and VBScript document links are not supported.");
    }
  }
}

function validateCss(css, issues) {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  if (/@import\b/i.test(withoutComments)) {
    issues.push("CSS @import must be replaced by inline styles.");
  }

  const urlPattern = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi;
  for (const match of withoutComments.matchAll(urlPattern)) {
    const value = (match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!/^(?:data:|blob:|#)/i.test(value)) {
      issues.push("CSS url() resources must be embedded as data URLs or fragments.");
    }
  }
}

function findTagEnd(html, start) {
  let quote = "";
  for (let index = start; index < html.length; index += 1) {
    const character = html[index];
    if (quote) {
      if (character === quote) quote = "";
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === ">") {
      return index;
    }
  }
  return -1;
}

function parseAttributes(source) {
  const attributes = new Map();
  const pattern = /([^\s"'=<>`/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const match of source.matchAll(pattern)) {
    attributes.set(match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
}

export async function buildSealedPages(options) {
  if (!options || typeof options !== "object") throw new TypeError("Expected build options.");
  const basePath = normalizeBasePath(options.basePath ?? "/sealed");
  const pages = Array.isArray(options.pages) ? options.pages : [];
  const outputDirectory = resolve(requiredString(options.outDir, "outDir"));
  assertSafeOutputDirectory(outputDirectory);

  const runtimeFiles = await readRuntimeFiles();
  const runtimeHash = hashRuntime(runtimeFiles);
  const runtimeUrl = `${basePath}/_runtime/${runtimeHash}`;
  const keys = pages.length > 0 ? await loadKeyring(options.keyringPath) : new Map();
  const seenPageIds = new Set();
  const pageOutputs = [];

  for (const page of pages) {
    const pageId = assertPageId(page.id);
    if (seenPageIds.has(pageId)) throw new Error(`Duplicate sealed page ID: ${pageId}`);
    seenPageIds.add(pageId);
    const metadata = validateMetadata(page.metadata);
    const key = keys.get(pageId);
    if (!key) throw new Error(`No key found for sealed page "${pageId}".`);

    const htmlPath = resolve(requiredString(page.html, "page.html"));
    const inputStat = await stat(htmlPath);
    if (!inputStat.isFile()) throw new Error(`Sealed page input is not a file: ${htmlPath}`);
    if (inputStat.size > MAX_PLAINTEXT_BYTES) {
      throw new Error(`Sealed page "${pageId}" exceeds the 128 MiB payload limit.`);
    }

    let html;
    try {
      html = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(htmlPath));
    } catch {
      throw new Error(`Sealed page "${pageId}" must be valid UTF-8 HTML.`);
    }
    const issues = validateSelfContainedHtml(html);
    if (issues.length > 0) {
      throw new Error(`Sealed page "${pageId}" is not self-contained:\n- ${issues.join("\n- ")}`);
    }

    const plaintext = new TextEncoder().encode(html);
    const envelope = await encryptPageBytes(plaintext, key, { pageId });
    const parsed = parseEnvelope(envelope, { pageId });
    const envelopeHash = sha256(envelope);
    const envelopeFile = `${envelopeHash}.bin`;
    const envelopeUrl = `${basePath}/${pageId}/${envelopeFile}`;
    const readerUrl = `${basePath}/${pageId}/`;

    pageOutputs.push({
      pageId,
      buildId: parsed.header.buildId,
      envelope,
      envelopeFile,
      envelopeUrl,
      readerUrl,
      metadata,
      readerHtml: createReaderHtml({
        pageId,
        buildId: parsed.header.buildId,
        envelopeUrl,
        metadata,
        runtimeUrl,
      }),
    });
  }

  const catalog = {
    version: 1,
    pages: pageOutputs.map(({ pageId, metadata, readerUrl }) => ({
      pageId,
      title: metadata.title,
      ...(metadata.description ? { description: metadata.description } : {}),
      lang: metadata.lang,
      readerUrl,
    })),
  };

  await mkdir(dirname(outputDirectory), { recursive: true });
  const stagingDirectory = `${outputDirectory}.tmp-${randomBytes(8).toString("hex")}`;

  try {
    await mkdir(join(stagingDirectory, "_runtime", runtimeHash), { recursive: true });
    await writeFile(join(stagingDirectory, MARKER_FILE), "1\n");
    await writeFile(
      join(stagingDirectory, "_runtime", runtimeHash, "reader.css"),
      runtimeFiles.css,
    );
    await writeFile(
      join(stagingDirectory, "_runtime", runtimeHash, "format.js"),
      runtimeFiles.format,
    );
    await writeFile(
      join(stagingDirectory, "_runtime", runtimeHash, "runtime.js"),
      runtimeFiles.runtime,
    );

    for (const output of pageOutputs) {
      const directory = join(stagingDirectory, output.pageId);
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, "index.html"), output.readerHtml);
      await writeFile(join(directory, output.envelopeFile), output.envelope);
    }

    await writeFile(
      join(stagingDirectory, "catalog.json"),
      `${JSON.stringify(catalog, null, 2)}\n`,
    );
    await writeFile(
      join(stagingDirectory, "index.html"),
      createCatalogHtml(catalog.pages, {
        language: LANGUAGE_PATTERN.test(options.catalog?.lang ?? "") ? options.catalog.lang : "zh",
        title:
          options.catalog?.title ||
          (options.catalog?.lang === "en" ? "Encrypted pages" : "加密页面"),
        description:
          options.catalog?.description ||
          (options.catalog?.lang === "en"
            ? "These pages are stored as ciphertext and unlocked in your browser."
            : "以下页面以密文发布，并在浏览器中解锁。"),
        runtimeUrl,
      }),
    );
    await replaceManagedDirectory(outputDirectory, stagingDirectory);
  } catch (error) {
    await rm(stagingDirectory, { recursive: true, force: true });
    throw error;
  }

  return {
    catalog,
    outDir: outputDirectory,
    pages: pageOutputs.map(({ pageId, buildId, envelopeUrl, readerUrl }) => ({
      pageId,
      buildId,
      envelopeUrl,
      readerUrl,
    })),
  };
}

function validateMetadata(metadata) {
  if (!metadata || typeof metadata !== "object") throw new TypeError("Expected page metadata.");
  const title = requiredString(metadata.title, "title").trim();
  if (title.length > 300) throw new Error("Sealed page titles must be at most 300 characters.");
  const description = metadata.description === undefined ? "" : String(metadata.description).trim();
  if (description.length > 1200) {
    throw new Error("Sealed page descriptions must be at most 1200 characters.");
  }
  const lang = metadata.lang ?? "zh";
  if (!LANGUAGE_PATTERN.test(lang)) throw new Error("Invalid sealed page language.");
  const layout = metadata.layout ?? "document";
  if (!["document", "viewport"].includes(layout)) {
    throw new Error("Sealed page layout must be document or viewport.");
  }
  const backUrl = metadata.backUrl ?? "/";
  if (!isSafePublicUrl(backUrl)) {
    throw new Error("The sealed page back URL must be root-relative or use HTTP(S).");
  }

  return { title, description, lang, layout, backUrl };
}

function isSafePublicUrl(value) {
  if (typeof value !== "string" || value.length === 0) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function normalizeBasePath(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) {
    throw new Error("basePath must be a root-relative path.");
  }
  const normalized = value.replace(/\/+$/, "");
  return normalized || "/sealed";
}

function createReaderHtml({ pageId, buildId, envelopeUrl, metadata, runtimeUrl }) {
  const title = escapeHtml(metadata.title);
  const description = metadata.description
    ? `<p class="sealed-description">${escapeHtml(metadata.description)}</p>`
    : "";
  return `<!doctype html>
<html lang="${escapeHtml(metadata.lang)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="${READER_POLICY}">
  <meta name="referrer" content="no-referrer">
  <meta name="robots" content="noindex">
  <title>${title}</title>
  <link rel="stylesheet" href="${escapeHtml(runtimeUrl)}/reader.css">
</head>
<body>
  <sealed-reader class="sealed-reader" data-sealed-reader data-page-id="${pageId}" data-build-id="${buildId}" data-envelope-url="${escapeHtml(envelopeUrl)}" data-layout="${metadata.layout}" data-frame-title="${title}">
    <header class="sealed-header">
      <a class="sealed-back" href="${escapeHtml(metadata.backUrl)}" data-i18n="back">← 返回</a>
      <h1 class="sealed-heading">${title}</h1>
      ${description}
    </header>
    <section class="sealed-locked" data-sealed-locked>
      <h2 data-i18n="lockedTitle">此页面已加密</h2>
      <p data-i18n="lockedDescription">输入分享链接中的密钥即可阅读此页面。</p>
      <form class="sealed-form" data-sealed-form>
        <label class="sealed-label" for="sealed-key" data-i18n="keyLabel">密钥或分享链接</label>
        <input class="sealed-input" id="sealed-key" name="key" type="password" required autocomplete="off" autocapitalize="off" spellcheck="false" data-sealed-key>
        <button class="sealed-button" type="submit" data-i18n="unlock">解锁页面</button>
      </form>
    </section>
    <p class="sealed-status sealed-reader-status" role="status" data-sealed-status></p>
    <div class="sealed-loading" data-sealed-loading hidden>
      <p data-i18n="loading">正在载入并解密…</p>
    </div>
    <div class="sealed-tools" data-sealed-tools hidden>
      <button class="sealed-button sealed-button-secondary" type="button" data-sealed-copy data-i18n="copy">复制分享链接</button>
      <button class="sealed-button sealed-button-secondary" type="button" data-sealed-lock data-i18n="lock">锁定</button>
    </div>
    <div class="sealed-share" data-sealed-share hidden>
      <label class="sealed-label" for="sealed-share-link" data-i18n="shareLabel">复制此分享链接</label>
      <input class="sealed-share-input" id="sealed-share-link" type="text" readonly data-sealed-share-link>
    </div>
    <div class="sealed-frame-region" data-sealed-frame-region hidden></div>
  </sealed-reader>
  <script type="module" src="${escapeHtml(runtimeUrl)}/runtime.js"></script>
</body>
</html>
`;
}

function createCatalogHtml(pages, options) {
  const items = pages
    .map(
      (page) => `      <li class="sealed-catalog-item">
        <a href="${escapeHtml(page.readerUrl)}">
          <strong>${escapeHtml(page.title)}</strong>
          ${page.description ? `<span>${escapeHtml(page.description)}</span>` : ""}
        </a>
      </li>`,
    )
    .join("\n");
  const empty =
    options.language === "en"
      ? "No encrypted pages have been published."
      : "暂时没有已发布的加密页面。";

  return `<!doctype html>
<html lang="${escapeHtml(options.language)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'">
  <meta name="referrer" content="no-referrer">
  <title>${escapeHtml(options.title)}</title>
  <link rel="stylesheet" href="${escapeHtml(options.runtimeUrl)}/reader.css">
</head>
<body>
  <main class="sealed-catalog">
    <h1>${escapeHtml(options.title)}</h1>
    <p>${escapeHtml(options.description)}</p>
    ${pages.length > 0 ? `<ul class="sealed-catalog-list">\n${items}\n    </ul>` : `<p>${escapeHtml(empty)}</p>`}
  </main>
</body>
</html>
`;
}

async function readRuntimeFiles() {
  const [css, format, runtime] = await Promise.all([
    readFile(join(READER_DIRECTORY, "reader.css"), "utf8"),
    readFile(join(READER_DIRECTORY, "..", "format.js"), "utf8"),
    readFile(join(READER_DIRECTORY, "runtime.js"), "utf8"),
  ]);
  return { css, format, runtime };
}

function hashRuntime(files) {
  const hash = createHash("sha256");
  hash.update(files.css);
  hash.update("\0");
  hash.update(files.format);
  hash.update("\0");
  hash.update(files.runtime);
  return hash.digest("hex").slice(0, 16);
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function requiredString(value, name) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${name} must be a non-empty string.`);
  }
  return value;
}

function assertSafeOutputDirectory(directory) {
  const root = parsePath(directory).root;
  if (directory === root || directory === resolve(process.cwd())) {
    throw new Error("outDir must be a dedicated directory, not the filesystem or project root.");
  }
}

async function replaceManagedDirectory(outputDirectory, stagingDirectory) {
  let existing = false;
  let outputStat;
  try {
    outputStat = await stat(outputDirectory);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  if (outputStat) {
    if (!outputStat.isDirectory()) throw new Error("Sealed pages output path is not a directory.");
    existing = true;
    const entries = await readdir(outputDirectory);
    if (entries.length > 0) {
      let marker;
      try {
        marker = await readFile(join(outputDirectory, MARKER_FILE), "utf8");
      } catch {
        marker = null;
      }
      if (marker !== "1\n") {
        throw new Error("outDir already contains files that were not produced by sealed-pages.");
      }
    } else {
      existing = false;
    }
  }

  if (!existing) {
    if (outputStat) await rm(outputDirectory, { recursive: true });
    await rename(stagingDirectory, outputDirectory);
    return;
  }

  const backupDirectory = `${outputDirectory}.old-${randomBytes(6).toString("hex")}`;
  await rename(outputDirectory, backupDirectory);
  try {
    await rename(stagingDirectory, outputDirectory);
  } catch (error) {
    await rename(backupDirectory, outputDirectory);
    throw error;
  }
  await rm(backupDirectory, { recursive: true, force: true });
}
