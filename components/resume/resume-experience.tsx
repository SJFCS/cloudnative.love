"use client";

import {
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  KeyRound,
  LockKeyhole,
  Moon,
  Sun,
} from "lucide-react";
import {
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type {
  ResumeArtifact,
  ResumePdfArtifact,
  ResumePdfDocument,
  ResumePdfKind,
} from "@/lib/resume-artifact";
import type { ResumeIconifyAssets } from "@/lib/resume-icons.mjs";
import { parseResumePayloadWithIcons, type ResumeDocumentData } from "@/lib/resume-model.mjs";
import {
  buildResumeStyleVariables,
  normalizeResumeStyle,
  type ResumeNextStyle,
} from "@/lib/resume-style.mjs";
import { decodeBase64Url, decryptPageBytes } from "@/tools/sealed-pages/format";
import { ResumeDevTools } from "./resume-dev-tools";
import {
  ResumeDocument,
  type ResumeFace,
  ResumeIconAssetsContext,
  resolveResumeFace,
} from "./resume-document";
import type { ResumeEditorSide } from "./resume-editor";
import { ResumeMark } from "./resume-mark";

interface ResumeExperienceProps {
  artifact: ResumeArtifact;
  siteTitle: string;
}

type Phase = "locked" | "unlocking" | "unlocked";
type ShareStatus = "idle" | "copied" | "failed";
type ResumeTheme = "light" | "dark";
type PdfState = "idle" | "loading" | "ready" | "error";
type PdfCache = Partial<Record<ResumePdfKind, Uint8Array>>;

const THEME_STORAGE_KEY = "cloudnative-resume-theme";
const PDF_KINDS: ResumePdfKind[] = ["original", "card", "a4"];
const PDF_KIND_META: Record<ResumePdfKind, { title: string; description: string; suffix: string }> =
  {
    original: {
      title: "原样版 PDF",
      description: "单页长幅 · 无卡片栏 · 网页原色",
      suffix: "简历-原样版.pdf",
    },
    card: {
      title: "带卡片原样版 PDF",
      description: "单页长幅 · 带卡片外观 · 网页原色",
      suffix: "简历-带卡片原样版.pdf",
    },
    a4: {
      title: "A4 打印版 PDF",
      description: "标准 A4 · 12mm 页边距 · 自动分页",
      suffix: "简历-A4.pdf",
    },
  };

const COPY = {
  invalidKey: "请输入完整的分享链接或 32 字节密钥。",
  invalidFragment: "分享链接中的密钥无效。",
  insecure: "加密简历需要通过 HTTPS 或 localhost 访问。",
  unsupported: "当前浏览器不支持 Web Crypto，无法解密此简历。",
  fetchFailed: "无法载入加密简历，请检查网络后重试。",
  decryptFailed: "密钥不正确，或密文已更新。",
  pdfFailed: "PDF 暂时无法载入，请稍后重试。",
};

export function ResumeExperience({ artifact: initialArtifact, siteTitle }: ResumeExperienceProps) {
  const [artifact, setArtifact] = useState(initialArtifact);
  const [phase, setPhase] = useState<Phase>("locked");
  const [data, setData] = useState<ResumeDocumentData | null>(null);
  const [iconAssets, setIconAssets] = useState<ResumeIconifyAssets>({});
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState("");
  const [shareStatus, setShareStatus] = useState<ShareStatus>("idle");
  const [theme, setTheme] = useState<ResumeTheme>("light");
  const [activeFace, setActiveFace] = useState<ResumeFace>("resume");
  const [toolbarHeight, setToolbarHeight] = useState(56);
  const [devStyle, setDevStyle] = useState<ResumeNextStyle | null>(null);
  const [previewData, setPreviewData] = useState<ResumeDocumentData | null>(null);
  const [yamlEditorOpen, setYamlEditorOpen] = useState(false);
  const [yamlEditorSide, setYamlEditorSide] = useState<ResumeEditorSide>("right");
  const [yamlPreviewFocus, setYamlPreviewFocus] = useState<string | null>(null);
  const [pdfMenuOpen, setPdfMenuOpen] = useState(false);
  const [pdfMenuStyle, setPdfMenuStyle] = useState<CSSProperties | null>(null);
  const [pdfState, setPdfState] = useState<PdfState>("idle");
  const [pdfDownloading, setPdfDownloading] = useState<ResumePdfKind | null>(null);
  const [pdfToast, setPdfToast] = useState<{ message: string; error: boolean } | null>(null);
  const keyRef = useRef<string | null>(null);
  const generationRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const shareTimerRef = useRef<number | null>(null);
  const pdfToastTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const toolbarRef = useRef<HTMLElement>(null);
  const pdfButtonRef = useRef<HTMLButtonElement>(null);
  const pdfMenuRef = useRef<HTMLDivElement>(null);
  const pdfMenuItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pdfAbortRef = useRef<AbortController | null>(null);
  const pdfPromiseRef = useRef<Promise<PdfCache> | null>(null);
  const pdfCacheRef = useRef<PdfCache>({});
  const pdfUrlsRef = useRef<Set<string>>(new Set());
  const pdfGenerationRef = useRef(0);
  const activeFaceRef = useRef<ResumeFace | null>(null);
  const originalTitleRef = useRef("");
  const inputId = useId();
  const errorId = useId();
  const pdfMenuId = useId();
  const displayData = previewData ?? data;
  const resumeStyle = useMemo(
    () =>
      normalizeResumeStyle(previewData ? previewData.next?.style : (devStyle ?? data?.next?.style)),
    [data?.next?.style, devStyle, previewData],
  );
  const resumeStyleVariables = useMemo(() => buildResumeStyleVariables(resumeStyle), [resumeStyle]);
  const handleDevStyleChange = useCallback((nextStyle: ResumeNextStyle) => {
    setDevStyle(nextStyle);
  }, []);
  const handleDevArtifactChange = useCallback((nextArtifact: ResumeArtifact) => {
    setArtifact((current) => (current.buildId === nextArtifact.buildId ? current : nextArtifact));
  }, []);
  const handleDevDataChange = useCallback((nextData: ResumeDocumentData) => {
    setPreviewData(null);
    setData(nextData);
  }, []);
  const handleDevPreviewDataChange = useCallback((nextData: ResumeDocumentData | null) => {
    setPreviewData(nextData);
  }, []);
  const handleYamlEditorOpenChange = useCallback((open: boolean) => {
    setYamlEditorOpen(open);
    if (!open) setYamlPreviewFocus(null);
  }, []);
  const resolveRenderedImage = useCallback(
    (source: string) => {
      if (!previewData || /^data:/i.test(source)) return source;
      return `/api/dev-resume/asset/?path=${encodeURIComponent(source)}&v=${encodeURIComponent(artifact.buildId)}`;
    },
    [artifact.buildId, previewData],
  );

  const unlock = useCallback(
    async (rawKey: string) => {
      setShareStatus("idle");
      setError("");
      const key = parseKey(rawKey);
      if (!key) {
        setError(COPY.invalidKey);
        setPhase("locked");
        return;
      }
      if (!window.isSecureContext) {
        setError(COPY.insecure);
        setPhase("locked");
        return;
      }
      if (!globalThis.crypto?.subtle) {
        setError(COPY.unsupported);
        setPhase("locked");
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const generation = generationRef.current + 1;
      generationRef.current = generation;
      keyRef.current = key;
      setKeyInput("");
      setShowKey(false);
      setData(null);
      setIconAssets({});
      setDevStyle(null);
      setPhase("unlocking");
      let stage: "fetch" | "decrypt" | "parse" = "fetch";

      try {
        let currentArtifact = artifact;
        if (process.env.NODE_ENV === "development") {
          try {
            const snapshotResponse = await fetch("/api/dev-resume/", {
              cache: "no-store",
              credentials: "same-origin",
              signal: controller.signal,
            });
            if (snapshotResponse.ok) {
              const nextArtifact = readArtifact(await snapshotResponse.json());
              if (nextArtifact) {
                currentArtifact = nextArtifact;
                if (generation === generationRef.current) setArtifact(nextArtifact);
              }
            }
          } catch (error) {
            if (controller.signal.aborted) throw error;
          }
        }

        const response = await fetch(currentArtifact.ciphertextUrl, {
          cache: "no-store",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(COPY.fetchFailed);
        const envelope = new Uint8Array(await response.arrayBuffer());
        stage = "decrypt";
        const decrypted = await decryptPageBytes(envelope, key, {
          pageId: currentArtifact.artifactId,
          buildId: currentArtifact.buildId,
        });
        stage = "parse";
        const text = new TextDecoder("utf-8", { fatal: true }).decode(decrypted);
        const parsed = parseResumePayloadWithIcons(JSON.parse(text));
        if (!parsed) throw new Error(COPY.decryptFailed);
        if (generation !== generationRef.current) return;

        activeFaceRef.current = null;
        setActiveFace(resolveResumeFace(parsed.data, readResumeFaceFromLocation()));
        setIconAssets(parsed.icons);
        setData(parsed.data);
        setPhase("unlocked");
        setError("");
      } catch {
        if (controller.signal.aborted || generation !== generationRef.current) return;
        keyRef.current = null;
        setData(null);
        setIconAssets({});
        setPhase("locked");
        setError(stage === "fetch" ? COPY.fetchFailed : COPY.decryptFailed);
        window.requestAnimationFrame(() => inputRef.current?.focus());
      }
    },
    [artifact],
  );

  const unlockRef = useRef(unlock);
  unlockRef.current = unlock;

  const clearPdfMemory = useCallback(() => {
    pdfGenerationRef.current += 1;
    pdfAbortRef.current?.abort();
    pdfAbortRef.current = null;
    pdfPromiseRef.current = null;
    pdfCacheRef.current = {};
    if (typeof URL !== "undefined") {
      for (const url of pdfUrlsRef.current) URL.revokeObjectURL(url);
    }
    pdfUrlsRef.current.clear();
  }, []);

  const showPdfToast = useCallback((message: string, error = false) => {
    if (pdfToastTimerRef.current !== null) window.clearTimeout(pdfToastTimerRef.current);
    setPdfToast({ message, error });
    pdfToastTimerRef.current = window.setTimeout(() => {
      setPdfToast(null);
      pdfToastTimerRef.current = null;
    }, 2400);
  }, []);

  const startPdfLoad = useCallback(() => {
    if (pdfPromiseRef.current) return pdfPromiseRef.current;
    const key = keyRef.current;
    if (!key) return Promise.reject(new Error(COPY.pdfFailed));

    const generation = pdfGenerationRef.current + 1;
    pdfGenerationRef.current = generation;
    pdfAbortRef.current?.abort();
    const controller = new AbortController();
    pdfAbortRef.current = controller;
    setPdfState("loading");

    const task = loadResumePdfDocuments(key, artifact, controller.signal)
      .then((documents) => {
        if (generation !== pdfGenerationRef.current) {
          throw new DOMException("Aborted", "AbortError");
        }
        pdfCacheRef.current = documents;
        pdfPromiseRef.current = null;
        setPdfState("ready");
        return documents;
      })
      .catch((error: unknown) => {
        if (generation === pdfGenerationRef.current) {
          pdfPromiseRef.current = null;
          setPdfState("error");
        }
        throw error;
      });

    pdfPromiseRef.current = task;
    return task;
  }, [artifact]);

  const lock = useCallback(() => {
    generationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    keyRef.current = null;
    clearPdfMemory();
    if (pdfToastTimerRef.current !== null) {
      window.clearTimeout(pdfToastTimerRef.current);
      pdfToastTimerRef.current = null;
    }
    setData(null);
    setIconAssets({});
    activeFaceRef.current = null;
    setActiveFace("resume");
    setKeyInput("");
    setShowKey(false);
    setError("");
    setShareStatus("idle");
    setPdfToast(null);
    setPdfState("idle");
    setPdfDownloading(null);
    setPdfMenuOpen(false);
    setPdfMenuStyle(null);
    setDevStyle(null);
    setPreviewData(null);
    setYamlEditorOpen(false);
    setPhase("locked");
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, [clearPdfMemory]);

  const handleFaceChange = useCallback((face: ResumeFace) => {
    const previousFace = activeFaceRef.current;
    activeFaceRef.current = face;
    setActiveFace(face);
    if (previousFace !== null && previousFace !== face) {
      syncResumeFaceToLocation(face);
    }
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    let cancelled = false;
    void fetch("/api/dev-resume/", {
      cache: "no-store",
      credentials: "same-origin",
    })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((value: unknown) => {
        if (cancelled) return;
        const nextArtifact = readArtifact(value);
        if (nextArtifact) setArtifact(nextArtifact);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    originalTitleRef.current = document.title;
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark") setTheme(saved);
    } catch {
      // Storage can be unavailable in privacy-restricted browsing contexts.
    }
    return () => {
      document.title = originalTitleRef.current;
    };
  }, []);

  useEffect(() => {
    if (phase !== "unlocked") return;
    const toolbar = toolbarRef.current;
    if (!toolbar) return;

    const measure = () => {
      const nextHeight = Math.max(48, Math.ceil(toolbar.getBoundingClientRect().height));
      setToolbarHeight((current) => (current === nextHeight ? current : nextHeight));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, [phase]);

  useEffect(() => {
    if (phase !== "unlocked" || !data || !keyRef.current) return;
    clearPdfMemory();
    setPdfState("idle");
    setPdfDownloading(null);
    setPdfMenuOpen(false);
    setPdfMenuStyle(null);
    void startPdfLoad().catch(() => undefined);
    return () => {
      clearPdfMemory();
    };
  }, [clearPdfMemory, data, phase, startPdfLoad]);

  useEffect(() => {
    if (phase === "locked") {
      document.title = originalTitleRef.current || `加密简历 · ${siteTitle}`;
      return;
    }
    if (phase !== "unlocked" || !displayData) return;

    const showingResume = activeFace === "resume";
    const name = showingResume
      ? displayData.next?.metadata.name || displayData.profile.name
      : displayData.profile.name || displayData.next?.metadata.name;
    const nextTitle = `${name} · ${showingResume ? "简历" : "证书墙"} · ${siteTitle}`;
    document.title = nextTitle;

    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => {
      if (document.title !== nextTitle) document.title = nextTitle;
    });
    observer.observe(document.head, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, [activeFace, displayData, phase, siteTitle]);

  useEffect(() => {
    const handleFragment = () => {
      const fragment = window.location.hash;
      if (!fragment.startsWith("#key=")) return;
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${window.location.search}`,
      );
      const key = parseKey(fragment);
      if (key) {
        void unlockRef.current(key);
      } else {
        generationRef.current += 1;
        abortRef.current?.abort();
        keyRef.current = null;
        clearPdfMemory();
        setData(null);
        setIconAssets({});
        setPhase("locked");
        setError(COPY.invalidFragment);
        window.requestAnimationFrame(() => inputRef.current?.focus());
      }
    };

    const frame = window.requestAnimationFrame(handleFragment);
    window.addEventListener("hashchange", handleFragment);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", handleFragment);
    };
  }, [clearPdfMemory]);

  useEffect(
    () => () => {
      generationRef.current += 1;
      abortRef.current?.abort();
      keyRef.current = null;
      clearPdfMemory();
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
      if (pdfToastTimerRef.current !== null) window.clearTimeout(pdfToastTimerRef.current);
    },
    [clearPdfMemory],
  );

  const copyShareLink = useCallback(() => {
    const key = keyRef.current;
    if (!key) return;
    const shareUrl = `${window.location.href.split("#", 1)[0]}#key=${key}`;
    if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);

    const showStatus = (status: ShareStatus) => {
      setShareStatus(status);
      shareTimerRef.current = window.setTimeout(() => {
        setShareStatus("idle");
        shareTimerRef.current = null;
      }, 2400);
    };

    if (!navigator.clipboard?.writeText) {
      showStatus("failed");
      return;
    }
    void navigator.clipboard.writeText(shareUrl).then(
      () => showStatus("copied"),
      () => showStatus("failed"),
    );
  }, []);

  const toggleTheme = () => {
    setTheme((current) => {
      const next = current === "light" ? "dark" : "light";
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Keep the in-memory preference even when storage is unavailable.
      }
      return next;
    });
  };

  const closePdfMenu = useCallback((restoreFocus = false) => {
    setPdfMenuOpen(false);
    setPdfMenuStyle(null);
    if (restoreFocus) {
      window.requestAnimationFrame(() => pdfButtonRef.current?.focus());
    }
  }, []);

  const openPdfMenu = useCallback(() => {
    const button = pdfButtonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const width = Math.min(296, window.innerWidth - 24);
    const left = Math.min(
      Math.max(12, rect.right - width),
      Math.max(12, window.innerWidth - width - 12),
    );
    setPdfMenuStyle({ top: rect.bottom + 10, left, width });
    setPdfMenuOpen(true);
    window.requestAnimationFrame(() => pdfMenuItemRefs.current[0]?.focus());
  }, []);

  useEffect(() => {
    if (!pdfMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (pdfMenuRef.current?.contains(target) || pdfButtonRef.current?.contains(target)) return;
      closePdfMenu();
    };
    const handleDismiss = () => closePdfMenu();

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("scroll", handleDismiss, true);
    window.addEventListener("resize", handleDismiss);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("scroll", handleDismiss, true);
      window.removeEventListener("resize", handleDismiss);
    };
  }, [closePdfMenu, pdfMenuOpen]);

  useEffect(() => {
    if (!pdfMenuOpen) return;
    const frame = window.requestAnimationFrame(() => {
      if (!pdfMenuRef.current?.contains(document.activeElement)) {
        pdfMenuItemRefs.current[0]?.focus();
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pdfMenuOpen]);

  const handlePdfMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closePdfMenu(true);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = pdfMenuItemRefs.current.filter((item): item is HTMLButtonElement =>
      Boolean(item && !item.disabled),
    );
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex = 0;
    if (event.key === "End") nextIndex = items.length - 1;
    else if (event.key === "ArrowUp") {
      nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
    } else if (event.key === "ArrowDown") {
      nextIndex = currentIndex < 0 || currentIndex >= items.length - 1 ? 0 : currentIndex + 1;
    }
    items[nextIndex]?.focus();
  };

  const triggerPdfDownload = useCallback(
    (bytes: Uint8Array, kind: ResumePdfKind) => {
      const rawName = data?.next?.metadata.name || data?.profile.name || "简历";
      const safeName =
        [...rawName]
          .filter((character) => character.charCodeAt(0) >= 32)
          .join("")
          .replace(/[\\/:*?"<>|]/g, "-")
          .trim()
          .replace(/\.+$/, "") || "简历";
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
      );
      pdfUrlsRef.current.add(url);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${safeName}-${PDF_KIND_META[kind].suffix}`;
      anchor.rel = "noopener";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    },
    [data],
  );

  const downloadPdf = useCallback(
    async (kind: ResumePdfKind) => {
      closePdfMenu(true);
      const key = keyRef.current;
      if (!key) return;
      const cached = pdfCacheRef.current[kind];
      if (cached) {
        triggerPdfDownload(cached, kind);
        return;
      }

      setPdfDownloading(kind);
      try {
        const documents = await (pdfPromiseRef.current ?? startPdfLoad());
        if (keyRef.current !== key) return;
        const bytes = documents[kind];
        if (!bytes) throw new Error(COPY.pdfFailed);
        triggerPdfDownload(bytes, kind);
        showPdfToast(`${PDF_KIND_META[kind].title}已开始下载`);
      } catch {
        if (keyRef.current === key) showPdfToast(COPY.pdfFailed, true);
      } finally {
        if (keyRef.current === key) setPdfDownloading(null);
      }
    },
    [closePdfMenu, showPdfToast, startPdfLoad, triggerPdfDownload],
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void unlock(keyInput);
  }

  if (phase !== "unlocked" || !data) {
    const busy = phase === "unlocking";
    return (
      <div className="resume-root resume-lock-root" data-sealed-resume="" data-theme={theme}>
        <div className="resume-grid-backdrop" aria-hidden="true" />
        <header className="resume-lock-topbar">
          <a className="resume-brand" href="/" aria-label={`${siteTitle} 首页`}>
            <ResumeMark className="resume-brand-mark" />
            <span>{siteTitle}</span>
          </a>
          <span className="resume-mono-tag">RESUME / SEALED</span>
        </header>

        <main className="resume-lock-main">
          <section className="resume-lock-card" data-resume-locked="" aria-busy={busy}>
            <div className="resume-lock-meta">
              <span>SEALED DOCUMENT</span>
              <span>01 / RESUME</span>
            </div>
            <div className="resume-lock-icon" aria-hidden="true">
              <LockKeyhole />
            </div>
            <p className="resume-lock-kicker">STATIC · AES-256-GCM · WEB CRYPTO</p>
            <h1 className="resume-lock-title">此简历已加密</h1>
            <p className="resume-lock-description">
              这份简历以加密形式保存，仅在当前浏览器中本地解锁。请粘贴分享链接或对应密钥查看，密钥不会上传到服务器。
            </p>

            <form className="resume-lock-form" onSubmit={handleSubmit}>
              <label htmlFor={inputId} className="resume-field-label">
                分享链接或密钥
              </label>
              <div className="resume-key-field">
                <KeyRound className="resume-key-icon" aria-hidden="true" />
                <input
                  ref={inputRef}
                  id={inputId}
                  type={showKey ? "text" : "password"}
                  value={keyInput}
                  onChange={(event) => {
                    setKeyInput(event.target.value);
                    if (error) setError("");
                  }}
                  placeholder="粘贴完整分享链接或 32 字节密钥"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  disabled={busy}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? errorId : undefined}
                />
                <button
                  type="button"
                  className="resume-key-toggle"
                  onClick={() => setShowKey((current) => !current)}
                  aria-label={showKey ? "隐藏密钥" : "显示密钥"}
                  title={showKey ? "隐藏密钥" : "显示密钥"}
                  disabled={busy}
                >
                  {showKey ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </button>
              </div>
              {error ? (
                <p id={errorId} className="resume-lock-error" role="alert">
                  {error}
                </p>
              ) : null}
              <button type="submit" className="resume-button resume-unlock-button" disabled={busy}>
                {busy ? (
                  <>
                    <span className="resume-spinner" aria-hidden="true" />
                    正在解密…
                  </>
                ) : (
                  <>
                    <KeyRound aria-hidden="true" />
                    解锁简历
                  </>
                )}
              </button>
            </form>

            <div className="resume-lock-notes">
              <span>WEB CRYPTO</span>
              <span>AES-256-GCM</span>
              <span>URL FRAGMENT</span>
              <span>ZERO BACKEND</span>
            </div>
          </section>
          <p className="resume-lock-footnote">
            密钥仅保存在当前页面内存中。刷新或锁定后需要重新输入。
          </p>
        </main>
      </div>
    );
  }

  const themeTarget = theme === "light" ? "暗色" : "亮色";
  const pdfStatusText =
    pdfDownloading !== null
      ? "正在准备"
      : pdfState === "loading"
        ? "准备中"
        : pdfState === "ready"
          ? "已就绪"
          : pdfState === "error"
            ? "点击重试"
            : "";
  const showDevTools = process.env.NODE_ENV === "development";
  return (
    <div
      className="resume-root"
      data-sealed-resume=""
      data-theme={theme}
      data-yaml-editor-open={yamlEditorOpen ? "true" : undefined}
      data-yaml-editor-side={yamlEditorOpen ? yamlEditorSide : undefined}
      style={
        {
          "--r-toolbar-height": `${toolbarHeight}px`,
          ...resumeStyleVariables,
        } as CSSProperties
      }
    >
      <div className="resume-grid-backdrop" aria-hidden="true" />
      <header ref={toolbarRef} className="resume-toolbar resume-no-print">
        <div className="resume-toolbar-brand">
          <a className="resume-toolbar-brand-link" href="/" aria-label={`${siteTitle} 首页`}>
            <ResumeMark className="resume-brand-mark" />
            <span className="resume-toolbar-site">{siteTitle}</span>
          </a>
          <span className="resume-toolbar-divider" aria-hidden="true">
            /
          </span>
          <span className="resume-toolbar-status">
            <span className="resume-status-dot" aria-hidden="true" />
            已解密
          </span>
        </div>
        <div className="resume-toolbar-actions">
          <button
            ref={pdfButtonRef}
            type="button"
            className={`resume-toolbar-button resume-pdf-trigger${pdfMenuOpen ? " is-open" : ""}`}
            onClick={() => (pdfMenuOpen ? closePdfMenu() : openPdfMenu())}
            onKeyDown={(event) => {
              if (event.key !== "ArrowDown") return;
              event.preventDefault();
              if (pdfMenuOpen) pdfMenuItemRefs.current[0]?.focus();
              else openPdfMenu();
            }}
            aria-haspopup="menu"
            aria-expanded={pdfMenuOpen}
            aria-controls={pdfMenuOpen ? pdfMenuId : undefined}
            aria-label="下载 PDF"
            title="下载 PDF"
          >
            {pdfDownloading !== null ? (
              <span className="resume-spinner resume-toolbar-spinner" aria-hidden="true" />
            ) : (
              <Download aria-hidden="true" />
            )}
            <span className="resume-toolbar-label">PDF</span>
            <ChevronDown className="resume-pdf-caret" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="resume-toolbar-button"
            onClick={toggleTheme}
            aria-label={`切换到${themeTarget}模式`}
            title={`切换${themeTarget}模式`}
          >
            {theme === "light" ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}
            <span className="resume-toolbar-label">{themeTarget}</span>
          </button>
          <button
            type="button"
            className="resume-toolbar-button"
            onClick={copyShareLink}
            aria-label="复制分享链接"
            title="复制分享链接"
          >
            {shareStatus === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            <span className="resume-toolbar-label">
              {shareStatus === "copied"
                ? "已复制"
                : shareStatus === "failed"
                  ? "复制失败"
                  : "复制分享链接"}
            </span>
          </button>
          <button
            type="button"
            className="resume-toolbar-button resume-toolbar-lock"
            onClick={lock}
            aria-label="锁定简历"
            title="锁定"
          >
            <LockKeyhole aria-hidden="true" />
            <span className="resume-toolbar-label">锁定</span>
          </button>
        </div>
      </header>

      <main className="resume-document-shell">
        <ResumeIconAssetsContext.Provider value={iconAssets}>
          <ResumeDocument
            data={displayData ?? data}
            resolveImage={resolveRenderedImage}
            initialFace={readResumeFaceFromLocation()}
            onFaceChange={handleFaceChange}
            focusPath={yamlPreviewFocus}
          />
        </ResumeIconAssetsContext.Provider>
      </main>

      <div className="resume-toast-region" role="status" aria-live="polite">
        {shareStatus === "copied" ? (
          <span className="resume-toast">分享链接已复制</span>
        ) : shareStatus === "failed" ? (
          <span className="resume-toast is-error">复制失败，请检查浏览器剪贴板权限</span>
        ) : pdfToast ? (
          <span className={`resume-toast${pdfToast.error ? " is-error" : ""}`}>
            {pdfToast.message}
          </span>
        ) : null}
      </div>

      {showDevTools ? (
        <ResumeDevTools
          style={resumeStyle}
          artifact={artifact}
          onStyleChange={handleDevStyleChange}
          onArtifactChange={handleDevArtifactChange}
          onDataChange={handleDevDataChange}
          onPreviewDataChange={handleDevPreviewDataChange}
          onPreviewFocusChange={setYamlPreviewFocus}
          onYamlEditorOpenChange={handleYamlEditorOpenChange}
          yamlEditorSide={yamlEditorSide}
          onYamlEditorSideChange={setYamlEditorSide}
        />
      ) : null}

      {pdfMenuOpen && pdfMenuStyle && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={pdfMenuRef}
              id={pdfMenuId}
              className="resume-pdf-menu"
              data-theme={theme}
              style={pdfMenuStyle}
              role="menu"
              aria-label="下载 PDF"
              onKeyDown={handlePdfMenuKeyDown}
            >
              <div className="resume-pdf-menu-head">
                <span>PDF EXPORT</span>
                <span className="resume-pdf-menu-state">{pdfStatusText}</span>
              </div>
              {PDF_KINDS.map((kind, index) => {
                const meta = PDF_KIND_META[kind];
                const downloading = pdfDownloading === kind;
                return (
                  <button
                    key={kind}
                    ref={(node) => {
                      pdfMenuItemRefs.current[index] = node;
                    }}
                    type="button"
                    role="menuitem"
                    className="resume-pdf-menu-item"
                    onClick={() => void downloadPdf(kind)}
                  >
                    <span className="resume-pdf-menu-icon" aria-hidden="true">
                      {downloading ? (
                        <span className="resume-spinner" />
                      ) : kind === "a4" ? (
                        <FileDown />
                      ) : (
                        <FileText />
                      )}
                    </span>
                    <span className="resume-pdf-menu-copy">
                      <strong>{meta.title}</strong>
                      <span>{meta.description}</span>
                    </span>
                    <Download className="resume-pdf-menu-action" aria-hidden="true" />
                  </button>
                );
              })}
              <p className={`resume-pdf-menu-note${pdfState === "error" ? " is-error" : ""}`}>
                {pdfState === "error"
                  ? "PDF 尚未就绪，点击任意版本可重试。"
                  : "构建时预生成，解锁后仅在本地内存中解密。"}
              </p>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function parseKey(rawValue: string) {
  let candidate = rawValue.trim();
  if (/^https?:\/\//i.test(candidate)) {
    try {
      candidate = new URL(candidate).hash;
    } catch {
      return null;
    }
  }
  candidate = candidate.trim();
  if (candidate.startsWith("#")) candidate = candidate.slice(1);
  if (candidate.startsWith("key=")) candidate = candidate.slice(4);
  if (!/^[A-Za-z0-9_-]{43}$/.test(candidate)) return null;

  try {
    return decodeBase64Url(candidate).byteLength === 32 ? candidate : null;
  } catch {
    return null;
  }
}

function readResumeFaceFromLocation(): ResumeFace | undefined {
  if (typeof window === "undefined") return undefined;
  const value = new URLSearchParams(window.location.search).get("view")?.trim().toLowerCase();
  if (value === "02" || value === "2" || value === "certificates") return "certificates";
  if (value === "01" || value === "1" || value === "resume") return "resume";
  return undefined;
}

function syncResumeFaceToLocation(face: ResumeFace) {
  const url = new URL(window.location.href);
  url.searchParams.set("view", face === "certificates" ? "02" : "01");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

function readArtifact(value: unknown): ResumeArtifact | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const artifact = (value as { artifact?: unknown }).artifact;
  if (!artifact || typeof artifact !== "object" || Array.isArray(artifact)) return null;
  const record = artifact as Record<string, unknown>;
  if (
    typeof record.artifactId !== "string" ||
    typeof record.buildId !== "string" ||
    typeof record.ciphertextUrl !== "string"
  ) {
    return null;
  }
  return {
    artifactId: record.artifactId,
    buildId: record.buildId,
    ciphertextUrl: record.ciphertextUrl,
  };
}

async function loadResumePdfDocuments(
  key: string,
  resumeArtifact: ResumeArtifact,
  signal: AbortSignal,
): Promise<PdfCache> {
  const artifact = await fetchResumePdfArtifact(resumeArtifact, signal);
  const entries = await Promise.all(
    artifact.documents.map(async (document) => {
      const response = await fetch(document.ciphertextUrl, {
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal,
      });
      if (!response.ok) throw new Error(COPY.pdfFailed);
      const envelope = new Uint8Array(await response.arrayBuffer());
      const decrypted = await decryptPageBytes(envelope, key, {
        pageId: document.artifactId,
        buildId: document.buildId,
      });
      if (decrypted.byteLength !== document.bytes) throw new Error(COPY.pdfFailed);
      if (new TextDecoder("ascii").decode(decrypted.subarray(0, 5)) !== "%PDF-") {
        throw new Error(COPY.pdfFailed);
      }
      return [document.kind, decrypted] as const;
    }),
  );
  return Object.fromEntries(entries);
}

async function fetchResumePdfArtifact(
  resumeArtifact: ResumeArtifact,
  signal: AbortSignal,
): Promise<ResumePdfArtifact> {
  const isDevelopment = process.env.NODE_ENV === "development";
  const attempts = isDevelopment ? 12 : 1;
  const endpoint = isDevelopment ? "/api/dev-resume/pdf/" : "/resume-pdf-artifact.json";
  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    try {
      const response = await fetch(endpoint, {
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal,
      });
      if (response.ok) {
        const artifact = readPdfArtifact(await response.json(), resumeArtifact);
        if (artifact) return artifact;
      }
      lastError = new Error(COPY.pdfFailed);
    } catch (error) {
      if (signal.aborted) throw error;
      lastError = error;
    }
    if (attempt < attempts - 1) {
      await abortableDelay(450 + attempt * 90, signal);
    }
  }

  throw lastError instanceof Error ? lastError : new Error(COPY.pdfFailed);
}

function abortableDelay(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolveDelay, rejectDelay) => {
    if (signal.aborted) {
      rejectDelay(new DOMException("Aborted", "AbortError"));
      return;
    }
    const handleAbort = () => {
      window.clearTimeout(timer);
      rejectDelay(new DOMException("Aborted", "AbortError"));
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", handleAbort);
      resolveDelay();
    }, milliseconds);
    signal.addEventListener("abort", handleAbort, { once: true });
  });
}

function readPdfArtifact(value: unknown, resumeArtifact: ResumeArtifact): ResumePdfArtifact | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (
    record.version !== 1 ||
    record.resumeArtifactId !== resumeArtifact.artifactId ||
    record.resumeBuildId !== resumeArtifact.buildId ||
    !Array.isArray(record.documents)
  ) {
    return null;
  }

  const documents: ResumePdfDocument[] = [];
  const seen = new Set<ResumePdfKind>();
  for (const candidate of record.documents) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
    const document = candidate as Record<string, unknown>;
    if (typeof document.kind !== "string" || !PDF_KINDS.includes(document.kind as ResumePdfKind)) {
      return null;
    }
    const kind = document.kind as ResumePdfKind;
    if (seen.has(kind)) return null;
    if (
      typeof document.artifactId !== "string" ||
      typeof document.buildId !== "string" ||
      document.contentType !== "application/pdf" ||
      typeof document.bytes !== "number" ||
      !Number.isInteger(document.bytes) ||
      document.bytes <= 0 ||
      typeof document.ciphertextUrl !== "string" ||
      !document.ciphertextUrl.startsWith("/sealed-resume-pdf/v1/") ||
      document.ciphertextUrl.includes("..") ||
      typeof document.ciphertextHash !== "string" ||
      !/^[a-f0-9]{64}$/.test(document.ciphertextHash)
    ) {
      return null;
    }
    seen.add(kind);
    documents.push({
      kind,
      artifactId: document.artifactId,
      buildId: document.buildId,
      contentType: "application/pdf",
      bytes: document.bytes,
      ciphertextUrl: document.ciphertextUrl,
      ciphertextHash: document.ciphertextHash,
    });
  }
  if (PDF_KINDS.some((kind) => !seen.has(kind))) return null;

  return {
    version: 1,
    resumeArtifactId: resumeArtifact.artifactId,
    resumeBuildId: resumeArtifact.buildId,
    documents,
  };
}
