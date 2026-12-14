import { decodeBase64Url, decryptPageBytes } from "./format.js";

const MESSAGES = {
  en: {
    back: "← Back",
    copyFailed: "Copy failed. Select the link below and copy it manually.",
    copy: "Copy share link",
    copySuccess: "Share link copied.",
    decryptFailed: "This key could not unlock the page.",
    fetchFailed: "The encrypted page could not be loaded.",
    insecure: "Encrypted pages require a secure HTTPS connection.",
    invalidKey: "Enter a complete share link or its key.",
    keyLabel: "Key or share link",
    loading: "Loading and decrypting…",
    lock: "Lock",
    lockedDescription: "Enter the key from the share link to read this page.",
    lockedTitle: "This page is encrypted",
    shareLabel: "Copy this share link",
    unlock: "Unlock page",
    unsupported: "This browser does not support the required Web Crypto features.",
  },
  zh: {
    back: "← 返回",
    copyFailed: "复制失败，请选中下面的链接手动复制。",
    copy: "复制分享链接",
    copySuccess: "分享链接已复制。",
    decryptFailed: "无法使用此密钥解锁页面。",
    fetchFailed: "无法载入加密页面。",
    insecure: "加密页面需要通过安全的 HTTPS 连接访问。",
    invalidKey: "请输入完整的分享链接或其中的密钥。",
    keyLabel: "密钥或分享链接",
    loading: "正在载入并解密…",
    lock: "锁定",
    lockedDescription: "输入分享链接中的密钥即可阅读此页面。",
    lockedTitle: "此页面已加密",
    shareLabel: "复制此分享链接",
    unlock: "解锁页面",
    unsupported: "此浏览器不支持所需的 Web Crypto 功能。",
  },
};

const CONTENT_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "media-src data: blob:",
  "connect-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

const BRIDGE_SOURCE = `
(() => {
  const reportSize = () => {
    const height = Math.max(
      document.documentElement.scrollHeight,
      document.body ? document.body.scrollHeight : 0,
    );
    parent.postMessage({ type: "sealed:size", height }, "*");
  };
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target;
    const link = target instanceof Element ? target.closest("a[href]") : null;
    if (!link) return;
    const raw = link.getAttribute("href") || "";
    if (!raw || raw.startsWith("#")) return;
    let url;
    try {
      url = new URL(raw, document.baseURI);
    } catch {
      return;
    }
    if (!["http:", "https:", "mailto:", "tel:"].includes(url.protocol)) return;
    event.preventDefault();
    parent.postMessage({ type: "sealed:open", href: url.href }, "*");
  }, true);
  const start = () => {
    reportSize();
    if ("ResizeObserver" in window) {
      new ResizeObserver(reportSize).observe(document.documentElement);
    }
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
  window.addEventListener("load", reportSize, { once: true });
  parent.postMessage({ type: "sealed:ready" }, "*");
})();
`;

const reader = document.querySelector("[data-sealed-reader]");
if (!(reader instanceof HTMLElement)) throw new Error("Sealed reader root is missing.");

const lang = document.documentElement.lang.toLowerCase().startsWith("zh") ? "zh" : "en";
const messages = MESSAGES[lang];
const state = {
  abort: null,
  blobUrl: null,
  generation: 0,
  iframe: null,
  key: null,
};
const form = requiredElement("[data-sealed-form]", HTMLFormElement);
const keyInput = requiredElement("[data-sealed-key]", HTMLInputElement);
const lockPanel = requiredElement("[data-sealed-locked]", HTMLElement);
const status = requiredElement("[data-sealed-status]", HTMLElement);
const frameRegion = requiredElement("[data-sealed-frame-region]", HTMLElement);
const loadingPanel = requiredElement("[data-sealed-loading]", HTMLElement);
const toolbar = requiredElement("[data-sealed-tools]", HTMLElement);
const copyButton = requiredElement("[data-sealed-copy]", HTMLButtonElement);
const lockButton = requiredElement("[data-sealed-lock]", HTMLButtonElement);
const shareRegion = requiredElement("[data-sealed-share]", HTMLElement);
const shareInput = requiredElement("[data-sealed-share-link]", HTMLInputElement);

for (const element of document.querySelectorAll("[data-i18n]")) {
  const message = messages[element.getAttribute("data-i18n")];
  if (message) element.textContent = message;
}

function requiredElement(selector, ElementType) {
  const element = document.querySelector(selector);
  if (!(element instanceof ElementType)) throw new Error(`Reader element is missing: ${selector}`);
  return element;
}

function setStatus(message, isError = false) {
  status.textContent = message;
  status.dataset.error = isError ? "true" : "false";
}

function parseKey(value) {
  let candidate = value.trim();
  if (/^https?:\/\//i.test(candidate)) {
    try {
      candidate = new URL(candidate).hash;
    } catch {
      return null;
    }
  }

  if (candidate.startsWith("#key=")) candidate = candidate.slice("#key=".length);
  if (!/^[A-Za-z0-9_-]{43}$/.test(candidate)) return null;

  try {
    return decodeBase64Url(candidate).byteLength === 32 ? candidate : null;
  } catch {
    return null;
  }
}

function consumeFragmentKey() {
  const fragment = location.hash;
  if (!fragment.startsWith("#key=")) return { present: false, key: null };

  history.replaceState(null, "", `${location.pathname}${location.search}`);
  return { present: true, key: parseKey(fragment) };
}

function removeFrame() {
  if (state.abort) state.abort.abort();
  state.abort = null;
  if (state.iframe) state.iframe.remove();
  state.iframe = null;
  if (state.blobUrl) URL.revokeObjectURL(state.blobUrl);
  state.blobUrl = null;
  frameRegion.replaceChildren();
  frameRegion.hidden = true;
}

function lock() {
  state.generation += 1;
  state.key = null;
  removeFrame();
  loadingPanel.hidden = true;
  toolbar.hidden = true;
  shareRegion.hidden = true;
  shareInput.value = "";
  lockPanel.hidden = false;
  keyInput.value = "";
  setStatus("");
  keyInput.focus();
}

function safeExternalUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:", "mailto:", "tel:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function createSandboxDocument(html) {
  const policy = `<meta http-equiv="Content-Security-Policy" content="${CONTENT_POLICY}">`;
  const bridge = `<script>${BRIDGE_SOURCE.replaceAll("</script", "<\\/script")}</script>`;
  const injection = `${policy}${bridge}`;
  const head = /<head(?:\s[^>]*)?>/i.exec(html);

  if (head) {
    const index = head.index + head[0].length;
    return `${html.slice(0, index)}${injection}${html.slice(index)}`;
  }

  const htmlTag = /<html(?:\s[^>]*)?>/i.exec(html);
  if (htmlTag) {
    const index = htmlTag.index + htmlTag[0].length;
    return `${html.slice(0, index)}<head>${injection}</head>${html.slice(index)}`;
  }

  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  const index = doctype ? doctype[0].length : 0;
  return `${html.slice(0, index)}${injection}${html.slice(index)}`;
}

function handleFrameMessage(event) {
  if (!state.iframe || event.source !== state.iframe.contentWindow) return;
  const message = event.data;
  if (!message || typeof message !== "object") return;

  if (message.type === "sealed:ready") {
    loadingPanel.hidden = true;
    frameRegion.hidden = false;
    return;
  }

  if (message.type === "sealed:size" && typeof message.height === "number") {
    if (frameRegion.dataset.layout !== "document") return;
    if (Number.isFinite(message.height) && message.height > 0) {
      const height = Math.min(Math.max(Math.ceil(message.height), 240), 50000);
      state.iframe.style.height = `${height}px`;
    }
    return;
  }

  if (message.type === "sealed:open" && typeof message.href === "string") {
    const href = safeExternalUrl(message.href);
    if (href) window.open(href, "_blank", "noopener,noreferrer");
  }
}

async function unlock(rawKey, generation) {
  const key = parseKey(rawKey);
  if (!key) {
    setStatus(messages.invalidKey, true);
    return;
  }

  if (!window.isSecureContext) {
    setStatus(messages.insecure, true);
    return;
  }
  if (!globalThis.crypto?.subtle) {
    setStatus(messages.unsupported, true);
    return;
  }

  state.key = key;
  removeFrame();
  lockPanel.hidden = true;
  toolbar.hidden = false;
  loadingPanel.hidden = false;
  setStatus(messages.loading);
  const abort = new AbortController();
  state.abort = abort;
  let stage = "fetch";

  try {
    const response = await fetch(reader.dataset.envelopeUrl, {
      signal: abort.signal,
      credentials: "same-origin",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw new Error("Envelope request failed.");

    const envelope = new Uint8Array(await response.arrayBuffer());
    stage = "decrypt";
    const decrypted = await decryptPageBytes(envelope, key, {
      pageId: reader.dataset.pageId,
      buildId: reader.dataset.buildId,
    });
    if (generation !== state.generation) return;

    const html = new TextDecoder("utf-8", { fatal: true }).decode(decrypted);
    const objectUrl = URL.createObjectURL(
      new Blob([createSandboxDocument(html)], { type: "text/html;charset=utf-8" }),
    );
    const iframe = document.createElement("iframe");
    iframe.className = "sealed-frame";
    iframe.title = reader.dataset.frameTitle || document.title;
    iframe.setAttribute("sandbox", "allow-scripts");
    iframe.setAttribute("referrerpolicy", "no-referrer");
    iframe.src = objectUrl;

    state.blobUrl = objectUrl;
    state.iframe = iframe;
    frameRegion.append(iframe);
    frameRegion.dataset.layout = reader.dataset.layout || "document";
    setStatus("");
    keyInput.value = "";
  } catch {
    if (abort.signal.aborted || generation !== state.generation) return;
    removeFrame();
    state.key = null;
    toolbar.hidden = true;
    loadingPanel.hidden = true;
    lockPanel.hidden = false;
    setStatus(stage === "fetch" ? messages.fetchFailed : messages.decryptFailed, true);
    keyInput.value = "";
    keyInput.focus();
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  shareRegion.hidden = true;
  state.generation += 1;
  const generation = state.generation;
  void unlock(keyInput.value, generation);
});

copyButton.addEventListener("click", async () => {
  if (!state.key) return;
  const shareUrl = `${location.href.split("#", 1)[0]}#key=${state.key}`;
  shareInput.value = shareUrl;

  try {
    await navigator.clipboard.writeText(shareUrl);
    shareRegion.hidden = true;
    setStatus(messages.copySuccess);
  } catch {
    shareRegion.hidden = false;
    setStatus(messages.copyFailed, true);
    shareInput.focus();
    shareInput.select();
  }
});

lockButton.addEventListener("click", lock);
window.addEventListener("message", handleFrameMessage);
window.addEventListener("pagehide", lock);
window.addEventListener("pageshow", (event) => {
  if (event.persisted) lock();
});

const initial = consumeFragmentKey();
if (initial.key) {
  state.generation += 1;
  const generation = state.generation;
  void unlock(initial.key, generation);
} else {
  lockPanel.hidden = false;
  loadingPanel.hidden = true;
  toolbar.hidden = true;
  if (!window.isSecureContext || !globalThis.crypto?.subtle) {
    setStatus(messages.insecure, true);
  } else if (initial.present) {
    setStatus(messages.invalidKey, true);
  }
}
