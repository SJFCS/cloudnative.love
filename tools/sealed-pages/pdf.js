import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { RESUME_STYLE_LIMITS } from "../../lib/resume-style.mjs";
import { DEFAULT_KEYRING_FILE, RESUME_ARTIFACT_FILE } from "./content.js";
import { readSealedFeatures } from "./features.js";
import { encryptPageBytes, parseEnvelope } from "./format.js";
import { loadKeyring } from "./node.js";
import {
  clearResumePdfArtifacts,
  RESUME_PDF_KINDS,
  RESUME_PDF_METADATA_FILE,
  RESUME_PDF_OUT_DIRECTORY,
  RESUME_PDF_OUT_METADATA_FILE,
  RESUME_PDF_PUBLIC_DIRECTORY,
  RESUME_PDF_PUBLIC_METADATA_FILE,
  RESUME_PDF_PUBLIC_URL_PREFIX,
} from "./resume-artifacts.js";

export {
  clearResumePdfArtifacts,
  RESUME_PDF_KINDS,
  RESUME_PDF_METADATA_FILE,
  RESUME_PDF_OUT_DIRECTORY,
  RESUME_PDF_OUT_METADATA_FILE,
  RESUME_PDF_PUBLIC_DIRECTORY,
  RESUME_PDF_PUBLIC_METADATA_FILE,
  RESUME_PDF_PUBLIC_URL_PREFIX,
};

const CARD_PAGE_GUTTER_PX = 80;
const ORIGINAL_HEIGHT_SLACK_PX = 2;
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const A4_MARGIN_MM = 12;
const CHROME_LAUNCH_TIMEOUT_MS = 20_000;
const CHROME_PROFILE_CLEANUP_RETRIES = 10;
const CHROME_PROFILE_CLEANUP_RETRY_DELAY_MS = 100;
const RESUME_UNLOCK_TIMEOUT_MS = 60_000;

const MIME_TYPES = new Map([
  [".css", "text/css; charset=utf-8"],
  [".gif", "image/gif"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".ttf", "font/ttf"],
  [".txt", "text/plain; charset=utf-8"],
  [".wasm", "application/wasm"],
  [".webp", "image/webp"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
  [".xml", "application/xml; charset=utf-8"],
]);

export async function generateResumePdfs(options = {}) {
  const projectRoot = resolve(options.projectRoot ?? process.cwd());
  const keyringPath = resolve(
    projectRoot,
    options.keyringPath ?? process.env.SEALED_PAGES_KEYRING ?? DEFAULT_KEYRING_FILE,
  );
  const explicitOrigin = normalizeOrigin(options.origin);
  const outDir = options.outDir
    ? resolve(projectRoot, options.outDir)
    : explicitOrigin
      ? null
      : resolve(projectRoot, "out");
  const { encryptionEnabled, resumeEnabled } = await readSealedFeatures(projectRoot);
  if (!encryptionEnabled || !resumeEnabled) {
    await clearResumePdfArtifacts({ projectRoot, outDir });
    return {
      artifact: null,
      outDir,
      pdfs: null,
      skippedReason: encryptionEnabled ? "resume-disabled" : "encryption-disabled",
    };
  }

  const resumeArtifact = await readResumeArtifact(projectRoot);
  const keys = await loadKeyring(keyringPath);
  const key = keys.get(resumeArtifact.keyId);
  if (!key) {
    throw new Error(`No key exists for "${resumeArtifact.keyId}" in ${keyringPath}.`);
  }

  let staticServer;
  let origin = explicitOrigin;

  try {
    if (!origin) {
      const resumeHtml = join(outDir, "resume", "index.html");
      if (!existsSync(resumeHtml)) {
        throw new Error(
          `Static resume export was not found at ${resumeHtml}. Run "next build" before generating PDFs.`,
        );
      }
      staticServer = await startStaticServer(outDir);
      origin = staticServer.origin;
    }

    const pdfs = await renderResumePdfs({
      origin,
      key,
      signal: options.signal,
      chromePath: options.chromePath,
    });
    if (!pdfs) {
      await clearResumePdfArtifacts({ projectRoot, outDir });
      return { artifact: null, outDir, pdfs: null, skippedReason: "empty" };
    }

    const sealed = await sealResumePdfBuffers({ pdfs, key, resumeArtifact });
    await publishResumePdfArtifacts({
      projectRoot,
      outDir,
      artifact: sealed.artifact,
      files: sealed.files,
      metadataText: sealed.metadataText,
    });
    return {
      artifact: sealed.artifact,
      files: sealed.files,
      outDir,
      pdfs,
    };
  } finally {
    await staticServer?.close();
  }
}

export async function sealResumePdfBuffers({ pdfs, key, resumeArtifact }) {
  if (!pdfs || typeof pdfs !== "object") throw new TypeError("Expected resume PDF buffers.");
  if (!resumeArtifact || typeof resumeArtifact !== "object") {
    throw new TypeError("Expected resume artifact metadata.");
  }
  if (
    typeof resumeArtifact.artifactId !== "string" ||
    typeof resumeArtifact.buildId !== "string" ||
    typeof resumeArtifact.keyId !== "string"
  ) {
    throw new TypeError("Invalid resume artifact metadata.");
  }

  const files = new Map();
  const documents = [];
  for (const kind of RESUME_PDF_KINDS) {
    const pdf = pdfs[kind];
    if (!(pdf instanceof Uint8Array)) throw new Error(`Missing resume PDF buffer for ${kind}.`);
    if (pdf.byteLength < 5 || new TextDecoder("ascii").decode(pdf.subarray(0, 5)) !== "%PDF-") {
      throw new Error(`Generated resume ${kind} document is not a valid PDF.`);
    }

    const pageId = derivePdfPageId(resumeArtifact.artifactId, kind);
    const envelope = await encryptPageBytes(pdf, key, { pageId });
    const parsed = parseEnvelope(envelope, { pageId });
    const ciphertextHash = sha256(envelope);
    const relativePath = `v1/${pageId}/${ciphertextHash}.bin`;
    files.set(relativePath, envelope);
    documents.push({
      kind,
      artifactId: pageId,
      buildId: parsed.header.buildId,
      contentType: "application/pdf",
      bytes: pdf.byteLength,
      ciphertextUrl: `${RESUME_PDF_PUBLIC_URL_PREFIX}/${relativePath}`,
      ciphertextHash,
    });
  }

  const artifact = {
    version: 1,
    resumeArtifactId: resumeArtifact.artifactId,
    resumeBuildId: resumeArtifact.buildId,
    documents,
  };
  return {
    artifact,
    files,
    metadataText: `${JSON.stringify(artifact, null, 2)}\n`,
  };
}

export async function publishResumePdfArtifacts({
  projectRoot,
  outDir,
  artifact,
  files,
  metadataText = `${JSON.stringify(artifact, null, 2)}\n`,
}) {
  const root = resolve(projectRoot);
  const publicDirectory = resolve(root, RESUME_PDF_PUBLIC_DIRECTORY);
  await syncDirectory(publicDirectory, files);

  const metadataTargets = [
    resolve(root, RESUME_PDF_METADATA_FILE),
    resolve(root, RESUME_PDF_PUBLIC_METADATA_FILE),
  ];
  if (outDir) {
    const outputDirectory = resolve(outDir);
    await syncDirectory(resolve(outputDirectory, RESUME_PDF_OUT_DIRECTORY), files);
    metadataTargets.push(resolve(outputDirectory, RESUME_PDF_OUT_METADATA_FILE));
  }

  for (const target of metadataTargets) {
    await writeIfChanged(target, metadataText);
  }
}

export function resumePdfSkipMessage(reason) {
  if (reason === "encryption-disabled") {
    return "Skipped resume PDF generation because site.encryption.enabled is false.";
  }
  if (reason === "resume-disabled") {
    return "Skipped resume PDF generation because site.resume.enabled is false.";
  }
  return "Skipped resume PDF generation because the resume body is empty.";
}

export async function startStaticServer(root, options = {}) {
  const rootPath = resolve(root);
  const host = options.host ?? "127.0.0.1";
  const server = createServer(async (request, response) => {
    try {
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405, { Allow: "GET, HEAD" });
        response.end();
        return;
      }
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        response.writeHead(400);
        response.end();
        return;
      }
      const requestedPath = resolve(rootPath, pathname.replace(/^\/+/, ""));
      if (!isInside(rootPath, requestedPath)) {
        response.writeHead(403);
        response.end();
        return;
      }

      let filePath = requestedPath;
      let fileStats = await stat(filePath).catch(() => null);
      if (fileStats?.isDirectory()) {
        filePath = join(filePath, "index.html");
        fileStats = await stat(filePath).catch(() => null);
      }
      if (!fileStats?.isFile()) {
        response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        response.end("Not found");
        return;
      }

      const bytes = await readFile(filePath);
      response.writeHead(200, {
        "Cache-Control": "no-store",
        "Content-Length": bytes.byteLength,
        "Content-Type":
          MIME_TYPES.get(extname(filePath).toLowerCase()) ?? "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
      });
      if (request.method === "HEAD") response.end();
      else response.end(bytes);
    } catch {
      response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Internal error");
    }
  });

  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(options.port ?? 0, host, resolveListen);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    await new Promise((resolveClose) => server.close(resolveClose));
    throw new Error("Unable to allocate a local static server port.");
  }
  const origin = `http://${host}:${address.port}`;
  return {
    origin,
    close: () => new Promise((resolveClose) => server.close(() => resolveClose())),
  };
}

export function findChromeExecutable(explicitPath) {
  const directCandidates = [
    explicitPath,
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ].filter((candidate) => typeof candidate === "string" && candidate.length > 0);
  const pathCandidates = [];
  const pathEntries = (process.env.PATH ?? "").split(delimiter);
  const executableNames =
    process.platform === "win32"
      ? ["chrome.exe", "chromium.exe", "msedge.exe"]
      : ["google-chrome-stable", "google-chrome", "chromium", "chromium-browser", "chrome"];
  for (const entry of pathEntries) {
    if (!entry) continue;
    for (const name of executableNames) {
      pathCandidates.push(join(entry, name));
    }
  }
  const candidates = [...directCandidates, ...pathCandidates];

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Chrome or Chromium was not found. Set CHROME_PATH to a Chrome executable to generate resume PDFs. Checked: ${[
      ...new Set(candidates),
    ].join(", ")}`,
  );
}

async function renderResumePdfs({ origin, key, signal, chromePath }) {
  const chrome = await launchChrome({ chromePath, signal });
  try {
    await chrome.cdp.send("Page.enable");
    await chrome.cdp.send("Runtime.enable");
    await chrome.cdp.send("Page.navigate", {
      url: `${origin}/resume/#key=${encodeURIComponent(key)}`,
    });
    const ready = await waitForResumeUnlock(chrome.cdp, signal);
    if (ready.empty) return null;
    await waitForResumeAssets(chrome.cdp, signal);
    const pageWidthPx = await readResumePageWidth(chrome.cdp);
    const cardPageWidthPx = pageWidthPx + CARD_PAGE_GUTTER_PX;

    await chrome.cdp.send("Emulation.setDeviceMetricsOverride", {
      width: pageWidthPx,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await chrome.cdp.send("Emulation.setEmulatedMedia", { media: "print" });
    await setExportMode(chrome.cdp, "original");
    await nextPaint(chrome.cdp);

    const metrics = await evaluate(
      chrome.cdp,
      `(() => {
      const card = document.querySelector(".resume-card");
      if (!card) return null;
      const rect = card.getBoundingClientRect();
      return {
        width: Math.ceil(rect.width),
        height: Math.ceil(Math.max(card.scrollHeight, rect.height))
      };
    })()`,
    );
    if (
      !metrics ||
      metrics.width !== pageWidthPx ||
      !Number.isFinite(metrics.height) ||
      metrics.height < 100
    ) {
      throw new Error("Unable to measure the resume card for the original PDF layout.");
    }

    const originalPageHeightPx = metrics.height + ORIGINAL_HEIGHT_SLACK_PX;
    await setPdfPageSize(chrome.cdp, pageWidthPx, originalPageHeightPx);
    await nextPaint(chrome.cdp);
    const originalPdf = await printPdf(chrome.cdp, {
      preferCSSPageSize: true,
      paperWidth: pageWidthPx / 96,
      paperHeight: originalPageHeightPx / 96,
      marginTop: 0,
      marginBottom: 0,
      marginLeft: 0,
      marginRight: 0,
    });
    await clearPdfPageSize(chrome.cdp);

    await chrome.cdp.send("Emulation.setDeviceMetricsOverride", {
      width: cardPageWidthPx,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await setExportMode(chrome.cdp, "card");
    await nextPaint(chrome.cdp);

    const cardMetrics = await evaluate(
      chrome.cdp,
      `(() => {
      const shell = document.querySelector(".resume-document-shell");
      if (!shell) return null;
      const rect = shell.getBoundingClientRect();
      return {
        width: Math.ceil(rect.width),
        height: Math.ceil(Math.max(shell.scrollHeight, rect.height))
      };
    })()`,
    );
    if (
      !cardMetrics ||
      cardMetrics.width !== cardPageWidthPx ||
      !Number.isFinite(cardMetrics.height) ||
      cardMetrics.height < 100
    ) {
      throw new Error("Unable to measure the resume card for the card PDF layout.");
    }

    const cardPageHeightPx = cardMetrics.height + ORIGINAL_HEIGHT_SLACK_PX;
    await setPdfPageSize(chrome.cdp, cardPageWidthPx, cardPageHeightPx);
    await nextPaint(chrome.cdp);
    const cardPdf = await printPdf(chrome.cdp, {
      preferCSSPageSize: true,
      paperWidth: cardPageWidthPx / 96,
      paperHeight: cardPageHeightPx / 96,
      marginTop: 0,
      marginBottom: 0,
      marginLeft: 0,
      marginRight: 0,
    });
    await clearPdfPageSize(chrome.cdp);

    await chrome.cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 794,
      height: 1123,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await setExportMode(chrome.cdp, "a4");
    await nextPaint(chrome.cdp);
    const a4Pdf = await printPdf(chrome.cdp, {
      paperWidth: A4_WIDTH_MM / 25.4,
      paperHeight: A4_HEIGHT_MM / 25.4,
      marginTop: A4_MARGIN_MM / 25.4,
      marginBottom: A4_MARGIN_MM / 25.4,
      marginLeft: A4_MARGIN_MM / 25.4,
      marginRight: A4_MARGIN_MM / 25.4,
    });

    return { original: originalPdf, card: cardPdf, a4: a4Pdf };
  } finally {
    await chrome.close();
  }
}

async function printPdf(cdp, page) {
  const result = await cdp.send("Page.printToPDF", {
    landscape: false,
    displayHeaderFooter: false,
    printBackground: true,
    scale: 1,
    preferCSSPageSize: false,
    generateTaggedPDF: false,
    generateDocumentOutline: false,
    ...page,
  });
  if (!result?.data) throw new Error("Chrome returned an empty PDF response.");
  const bytes = Buffer.from(result.data, "base64");
  if (bytes.byteLength < 1000 || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error("Chrome returned an invalid PDF document.");
  }
  return bytes;
}

async function setExportMode(cdp, kind) {
  const applied = await evaluate(
    cdp,
    `(() => {
      const root = document.querySelector(".resume-root");
      if (!root) return false;
      root.setAttribute("data-theme", "light");
      root.setAttribute("data-pdf-export", ${JSON.stringify(kind)});
      document.documentElement.setAttribute("data-pdf-export", ${JSON.stringify(kind)});
      document.body.setAttribute("data-pdf-export", ${JSON.stringify(kind)});
      return true;
    })()`,
  );
  if (!applied) throw new Error("Unable to switch the resume page into PDF export mode.");
}

async function readResumePageWidth(cdp) {
  const value = await evaluate(
    cdp,
    `(() => {
      const root = document.querySelector(".resume-root");
      if (!root) return null;
      const raw = getComputedStyle(root).getPropertyValue("--resume-page-width").trim();
      const parsed = Number.parseFloat(raw);
      return Number.isFinite(parsed) ? parsed : null;
    })()`,
  );
  const pageWidth =
    Number.isInteger(value) && value > 0 ? value : RESUME_STYLE_LIMITS.pageWidth.default;
  const { min, max } = RESUME_STYLE_LIMITS.pageWidth;
  if (pageWidth < min || pageWidth > max) {
    throw new Error(
      `Resume page width ${pageWidth}px is outside the supported ${min}-${max}px range.`,
    );
  }
  return pageWidth;
}

async function setPdfPageSize(cdp, widthPx, heightPx) {
  await evaluate(
    cdp,
    `(() => {
      let style = document.querySelector("#resume-pdf-page-size");
      if (!style) {
        style = document.createElement("style");
        style.id = "resume-pdf-page-size";
        document.head.appendChild(style);
      }
      style.textContent = "@page { size: ${widthPx}px ${heightPx}px; margin: 0; }";
      return true;
    })()`,
  );
}

async function clearPdfPageSize(cdp) {
  await evaluate(
    cdp,
    `(() => {
      document.querySelector("#resume-pdf-page-size")?.remove();
      return true;
    })()`,
  );
}

async function nextPaint(cdp) {
  await evaluate(
    cdp,
    `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`,
  );
}

async function waitForResumeAssets(cdp, signal) {
  await evaluate(
    cdp,
    `(async () => {
      if (document.fonts?.ready) await document.fonts.ready;
      const images = [...document.querySelectorAll(".resume-panel-resume img")];
      await Promise.all(images.map((image) => image.complete
        ? Promise.resolve()
        : new Promise((resolveImage) => {
            image.addEventListener("load", resolveImage, { once: true });
            image.addEventListener("error", resolveImage, { once: true });
          })));
      await new Promise((resolvePaint) =>
        requestAnimationFrame(() => requestAnimationFrame(resolvePaint))
      );
      return true;
    })()`,
  );
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

async function waitForResumeUnlock(cdp, signal) {
  const deadline = Date.now() + RESUME_UNLOCK_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const state = await evaluate(
      cdp,
      `(() => {
        const documentElement = document.querySelector("[data-resume-document]");
        if (!documentElement) return { ready: false };
        return {
          ready: true,
          empty: documentElement.getAttribute("data-resume-empty") === "true",
          face: documentElement.getAttribute("data-active-face") || ""
        };
      })()`,
    );
    if (state?.ready) return state;
    await delay(120);
  }
  throw new Error("Timed out waiting for the encrypted resume to unlock in headless Chrome.");
}

async function evaluate(cdp, expression) {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result?.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || "Resume page evaluation failed.");
  }
  return result?.result?.value;
}

async function launchChrome({ chromePath, signal }) {
  const executable = findChromeExecutable(chromePath);
  if (typeof WebSocket === "undefined") {
    throw new Error("Generating resume PDFs requires a Node.js runtime with global WebSocket.");
  }
  const profileDirectory = await mkdtemp(join(tmpdir(), "cloudnative-resume-pdf-"));
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-default-apps",
    "--disable-extensions",
    "--disable-sync",
    "--disable-translate",
    "--metrics-recording-only",
    "--mute-audio",
    "--remote-debugging-port=0",
    `--user-data-dir=${profileDirectory}`,
    "about:blank",
  ];
  if (process.platform === "linux") args.push("--disable-dev-shm-usage");
  if (typeof process.getuid === "function" && process.getuid() === 0) args.push("--no-sandbox");
  if (process.env.CHROME_NO_SANDBOX === "1") args.push("--no-sandbox");

  const child = spawn(executable, args, {
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    stderr = `${stderr}${chunk}`.slice(-5_000);
  });
  let exited = false;
  let spawnError;
  const exitPromise = new Promise((resolveExit) => {
    child.once("exit", (code, exitSignal) => {
      exited = true;
      resolveExit({ code, signal: exitSignal });
    });
    child.once("error", (error) => {
      exited = true;
      spawnError = error;
      resolveExit({ code: null, signal: null });
    });
  });
  const abort = () => {
    if (!exited) child.kill("SIGKILL");
  };
  signal?.addEventListener("abort", abort, { once: true });

  try {
    const port = await waitForDevtoolsPort(
      profileDirectory,
      () => exited,
      () => spawnError,
      signal,
    );
    const target = await waitForPageTarget(
      port,
      () => exited,
      () => spawnError,
      signal,
    );
    const cdp = await connectCdp(target.webSocketDebuggerUrl);

    return {
      cdp,
      async close() {
        signal?.removeEventListener("abort", abort);
        try {
          await cdp.send("Browser.close");
        } catch {
          // The process may already be exiting.
        }
        cdp.close();
        if (!exited) child.kill("SIGTERM");
        await Promise.race([exitPromise, delay(2_000)]);
        if (!exited) child.kill("SIGKILL");
        await Promise.race([exitPromise, delay(1_000)]);
        await removeChromeProfile(profileDirectory);
      },
    };
  } catch (error) {
    signal?.removeEventListener("abort", abort);
    if (!exited) child.kill("SIGKILL");
    await Promise.race([exitPromise, delay(1_000)]);
    await removeChromeProfile(profileDirectory);
    const detail = stderr.trim().split("\n").slice(-3).join(" ");
    const message = error instanceof Error ? error.message : "Unable to launch Chrome.";
    throw new Error(detail ? `${message} (${detail})` : message);
  }
}

async function removeChromeProfile(profileDirectory) {
  try {
    await rm(profileDirectory, {
      recursive: true,
      force: true,
      maxRetries: CHROME_PROFILE_CLEANUP_RETRIES,
      retryDelay: CHROME_PROFILE_CLEANUP_RETRY_DELAY_MS,
    });
  } catch (error) {
    if (error?.code === "ENOENT") return;
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`Unable to remove temporary Chrome profile ${profileDirectory}: ${message}`);
  }
}

async function waitForDevtoolsPort(profileDirectory, hasExited, getSpawnError, signal) {
  const activePortFile = join(profileDirectory, "DevToolsActivePort");
  const deadline = Date.now() + CHROME_LAUNCH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (getSpawnError()) throw getSpawnError();
    if (hasExited()) throw new Error("Chrome exited before opening a debugging port.");
    try {
      const lines = (await readFile(activePortFile, "utf8")).trim().split(/\r?\n/);
      const port = Number(lines[0]);
      if (Number.isInteger(port) && port > 0) return port;
    } catch {
      // Chrome writes DevToolsActivePort after its browser process is ready.
    }
    await delay(120);
  }
  throw new Error("Timed out waiting for Chrome to start.");
}

async function waitForPageTarget(port, hasExited, getSpawnError, signal) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (getSpawnError()) throw getSpawnError();
    if (hasExited()) throw new Error("Chrome exited before exposing a page target.");
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const targets = await response.json();
        const page = Array.isArray(targets)
          ? targets.find((target) => target?.type === "page" && target.webSocketDebuggerUrl)
          : null;
        if (page) return page;
      }
    } catch {
      // Retry while the debugger endpoint starts listening.
    }
    await delay(120);
  }
  throw new Error("Timed out waiting for Chrome's page target.");
}

function connectCdp(webSocketUrl) {
  return new Promise((resolveConnection, rejectConnection) => {
    const socket = new WebSocket(webSocketUrl);
    const pending = new Map();
    let sequence = 0;
    const openTimer = setTimeout(() => {
      socket.close();
      rejectConnection(new Error("Timed out connecting to Chrome DevTools."));
    }, 10_000);

    socket.addEventListener("open", () => {
      clearTimeout(openTimer);
      resolveConnection({
        send(method, params = {}) {
          const id = ++sequence;
          return new Promise((resolveCommand, rejectCommand) => {
            pending.set(id, { resolve: resolveCommand, reject: rejectCommand });
            socket.send(JSON.stringify({ id, method, params }));
          });
        },
        close() {
          try {
            socket.close();
          } catch {
            // Ignore close races.
          }
        },
      });
    });

    socket.addEventListener("message", async (event) => {
      let payload;
      try {
        const text =
          typeof event.data === "string"
            ? event.data
            : event.data instanceof ArrayBuffer
              ? new TextDecoder().decode(event.data)
              : await event.data.text();
        payload = JSON.parse(text);
      } catch {
        return;
      }
      if (typeof payload.id !== "number") return;
      const request = pending.get(payload.id);
      if (!request) return;
      pending.delete(payload.id);
      if (payload.error) {
        request.reject(new Error(payload.error.message || "Chrome DevTools command failed."));
      } else {
        request.resolve(payload.result);
      }
    });

    socket.addEventListener("error", () => {
      clearTimeout(openTimer);
      rejectConnection(new Error("Unable to connect to Chrome DevTools."));
    });

    socket.addEventListener("close", () => {
      for (const request of pending.values()) {
        request.reject(new Error("Chrome DevTools connection closed."));
      }
      pending.clear();
    });
  });
}

async function readResumeArtifact(projectRoot) {
  const artifactPath = resolve(projectRoot, RESUME_ARTIFACT_FILE);
  let parsed;
  try {
    parsed = JSON.parse(await readFile(artifactPath, "utf8"));
  } catch {
    throw new Error(
      `Resume artifact metadata was not found at ${artifactPath}. Ensure content/certificates.yaml exists and run "pnpm sealed:prepare" first, or set site.resume.enabled: false in content/config.yaml.`,
    );
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed) ||
    typeof parsed.artifactId !== "string" ||
    typeof parsed.buildId !== "string" ||
    typeof parsed.keyId !== "string"
  ) {
    throw new Error(`Invalid resume artifact metadata at ${artifactPath}.`);
  }
  return {
    artifactId: parsed.artifactId,
    buildId: parsed.buildId,
    keyId: parsed.keyId,
  };
}

function derivePdfPageId(resumeArtifactId, kind) {
  const digest = createHash("sha256")
    .update(`${resumeArtifactId}:pdf:${kind}`)
    .digest("hex")
    .slice(0, 16);
  return `resume-pdf-${kind}-${digest}`;
}

async function syncDirectory(root, expectedFiles) {
  const existingFiles = existsSync(root) ? await collectFiles(root) : [];
  const expectedAbsolute = new Set();

  for (const [relativePath, bytes] of expectedFiles) {
    const target = resolveRelativePath(root, relativePath);
    expectedAbsolute.add(resolve(target));
    await writeIfChanged(target, bytes);
  }

  for (const existingFile of existingFiles) {
    if (!expectedAbsolute.has(resolve(existingFile))) {
      await rm(existingFile, { force: true });
    }
  }
  await removeEmptyDirectories(root);
}

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collectFiles(path)));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

async function removeEmptyDirectories(root) {
  if (!existsSync(root)) return;
  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const child = join(root, entry.name);
    await removeEmptyDirectories(child);
    if ((await readdir(child)).length === 0) await rm(child, { recursive: true, force: true });
  }
}

async function writeIfChanged(path, content) {
  const next = typeof content === "string" ? Buffer.from(content) : Buffer.from(content);
  try {
    const current = await readFile(path);
    if (current.equals(next)) return;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await mkdir(dirname(path), { recursive: true });
  const temporaryPath = `${path}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(temporaryPath, next);
    await rename(temporaryPath, path);
  } catch (error) {
    await rm(temporaryPath, { force: true });
    throw error;
  }
}

function resolveRelativePath(root, relativePath) {
  if (!relativePath || relativePath.startsWith("/") || relativePath.includes("\\")) {
    throw new Error(`Invalid sealed PDF relative path: ${relativePath}`);
  }
  const segments = relativePath.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
    throw new Error(`Invalid sealed PDF relative path: ${relativePath}`);
  }
  const target = resolve(root, ...segments);
  if (!isInside(root, target)) {
    throw new Error(`Sealed PDF path escapes its output directory: ${relativePath}`);
  }
  return target;
}

function isInside(root, path) {
  const relativePath = relative(root, path);
  return (
    relativePath === "" ||
    (relativePath !== ".." && !relativePath.startsWith(`..${sep}`) && !isAbsolute(relativePath))
  );
}

function normalizeOrigin(value) {
  if (!value) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid PDF render origin: ${value}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("The PDF render origin must use HTTP or HTTPS.");
  }
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/+$/, "");
}

function delay(milliseconds) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
