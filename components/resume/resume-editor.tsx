"use client";

import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Code2,
  FileText,
  Redo2,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  TriangleAlert,
  Undo2,
  X,
} from "lucide-react";
import {
  type CSSProperties,
  type AnimationEvent as ReactAnimationEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  isResumeEditorFile,
  type ResumeArtifact,
  type ResumeEditorFile,
} from "@/lib/resume-artifact";
import { toggleYamlComment } from "@/lib/resume-comment.mjs";
import { indentYamlSelection } from "@/lib/resume-indent.mjs";
import {
  collectResumeImages,
  type ResumeDocumentData,
  type ResumeNextData,
} from "@/lib/resume-model.mjs";
import { tryParseResumeNextYaml, tryParseResumeYaml } from "@/lib/resume-source.mjs";
import {
  buildResumeStyleVariables,
  createDefaultResumeStyle,
  normalizeResumeStyle,
  RESUME_STYLE_LIMITS,
  type ResumeLineHeightStyle,
  type ResumeNextStyle,
  resumeStylesEqual,
  updateResumeStyleYaml,
} from "@/lib/resume-style.mjs";
import { resolveResumeYamlPath } from "@/lib/resume-yaml-path.mjs";
import { ResumeDocument } from "./resume-document";
import { ResumeMark } from "./resume-mark";
import { ResumeStyleSliders } from "./resume-style-sliders";

type EditorStatus = "loading" | "idle" | "saving" | "reencrypting" | "ready" | "error" | "conflict";
export type ResumeEditorSide = "left" | "right";

interface EditorSnapshot {
  file: ResumeEditorFile;
  yaml: string;
  revision: string;
  artifact: ResumeArtifact | null;
  certificatesData: ResumeDocumentData | null;
  nextData: ResumeNextData | null;
  variables: Record<string, string>;
}

interface PreviewContext {
  certificatesData: ResumeDocumentData | null;
  nextData: ResumeNextData | null;
  variables: Record<string, string>;
}

interface PreviewSummary {
  sections: number;
  certificates: number;
  images: number;
}

interface EditorHistorySnapshot {
  yaml: string;
  selectionStart: number;
  selectionEnd: number;
}

type EditorEditKind = "typing" | "style" | "command";

const EMPTY_SUMMARY: PreviewSummary = { sections: 0, certificates: 0, images: 0 };
const EDITOR_FILES: ResumeEditorFile[] = ["resume", "certificates"];
const HISTORY_LIMIT = 200;
const HISTORY_COALESCE_MS = 700;
const SOURCE_FILES: Record<ResumeEditorFile, string> = {
  resume: "content/resume.yaml",
  certificates: "content/certificates.yaml",
};

export interface ResumeEditorSaveResult {
  file: ResumeEditorFile;
  yaml: string;
  revision: string;
  data: ResumeDocumentData;
  variables: Record<string, string>;
  artifact: ResumeArtifact | null;
}

export function ResumeEditor({
  initialFile = "resume",
  mode = "page",
  side = "right",
  onSideChange,
  onClose,
  onClosing,
  onFocusPathChange,
  onSaved,
  onDraftChange,
}: {
  initialFile?: ResumeEditorFile;
  mode?: "page" | "modal";
  side?: ResumeEditorSide;
  onSideChange?: (side: ResumeEditorSide) => void;
  onClose?: () => void;
  onClosing?: () => void;
  onFocusPathChange?: (path: string | null) => void;
  onSaved?: (result: ResumeEditorSaveResult) => void;
  onDraftChange?: (data: ResumeDocumentData) => void;
}) {
  const [activeFile, setActiveFile] = useState<ResumeEditorFile>(initialFile);
  const [yaml, setYaml] = useState("");
  const [savedYaml, setSavedYaml] = useState("");
  const [revision, setRevision] = useState("");
  const [artifact, setArtifact] = useState<ResumeArtifact | null>(null);
  const [previewContext, setPreviewContext] = useState<PreviewContext>({
    certificatesData: null,
    nextData: null,
    variables: {},
  });
  const [status, setStatus] = useState<EditorStatus>("loading");
  const [saveError, setSaveError] = useState("");
  const [issues, setIssues] = useState<string[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [previewData, setPreviewData] = useState<ResumeDocumentData | null>(null);
  const [previewSummary, setPreviewSummary] = useState<PreviewSummary>(EMPTY_SUMMARY);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [previewHeight, setPreviewHeight] = useState<number | null>(null);
  const [conflict, setConflict] = useState<{ yaml: string; revision: string } | null>(null);
  const [historyState, setHistoryState] = useState({ undo: 0, redo: 0 });
  const [closing, setClosing] = useState(false);
  const [focusPath, setFocusPath] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const loadRef = useRef<(file: ResumeEditorFile) => Promise<void>>(async () => undefined);
  const saveRef = useRef<() => Promise<void>>(async () => undefined);
  const undoRef = useRef<() => void>(() => undefined);
  const redoRef = useRef<() => void>(() => undefined);
  const undoStackRef = useRef<EditorHistorySnapshot[]>([]);
  const redoStackRef = useRef<EditorHistorySnapshot[]>([]);
  const lastEditRef = useRef<{ kind: EditorEditKind; at: number } | null>(null);
  const beforeInputRef = useRef<EditorHistorySnapshot | null>(null);
  const yamlRef = useRef(yaml);
  const previewSourceYamlRef = useRef("");
  const resumeStyleRef = useRef<ResumeNextStyle>(normalizeResumeStyle(undefined));
  const saveTokenRef = useRef(0);
  const mountedRef = useRef(true);
  const closingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const initialFocusRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const onClosingRef = useRef(onClosing);
  const onFocusPathChangeRef = useRef(onFocusPathChange);
  const onSavedRef = useRef(onSaved);
  const onDraftChangeRef = useRef(onDraftChange);
  const activeFileRef = useRef(activeFile);
  const focusPathRef = useRef<string | null>(null);
  const focusFrameRef = useRef<number | null>(null);
  const titleId = useId();
  activeFileRef.current = activeFile;
  onCloseRef.current = onClose;
  onClosingRef.current = onClosing;
  onFocusPathChangeRef.current = onFocusPathChange;
  onSavedRef.current = onSaved;
  onDraftChangeRef.current = onDraftChange;
  yamlRef.current = yaml;

  const dirty = yaml !== savedYaml;
  const sourcePath = SOURCE_FILES[activeFile];
  const yamlBytes = useMemo(() => new TextEncoder().encode(yaml).byteLength, [yaml]);
  const imageVersion = (artifact?.buildId ?? revision) || "draft";
  const lineNumbers = useMemo(
    () => (yaml ? yaml.split("\n").map((_, index) => String(index + 1)) : []),
    [yaml],
  );
  const resumeStyle = useMemo(() => normalizeResumeStyle(previewData?.next?.style), [previewData]);
  const editorStyle = useMemo(
    () =>
      ({
        ...buildResumeStyleVariables(resumeStyle),
        "--resume-preview-zoom": String(previewZoom),
        "--resume-preview-height": previewHeight === null ? "100%" : `${previewHeight}px`,
      }) as CSSProperties,
    [previewHeight, previewZoom, resumeStyle],
  );

  const emitFocusPath = useCallback((nextPath: string | null) => {
    if (focusPathRef.current === nextPath) return;
    focusPathRef.current = nextPath;
    setFocusPath(nextPath);
    onFocusPathChangeRef.current?.(nextPath);
  }, []);

  const cancelFocusSync = useCallback(() => {
    if (focusFrameRef.current === null) return;
    window.cancelAnimationFrame(focusFrameRef.current);
    focusFrameRef.current = null;
  }, []);

  const syncFocusFromTextarea = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea || activeFileRef.current !== "resume") {
      emitFocusPath(null);
      return;
    }
    const offset =
      textarea.selectionDirection === "backward" ? textarea.selectionStart : textarea.selectionEnd;
    emitFocusPath(resolveResumeYamlPath(yamlRef.current, offset));
  }, [emitFocusPath]);

  const scheduleFocusSync = useCallback(() => {
    if (focusFrameRef.current !== null) return;
    focusFrameRef.current = window.requestAnimationFrame(() => {
      focusFrameRef.current = null;
      syncFocusFromTextarea();
    });
  }, [syncFocusFromTextarea]);

  useEffect(() => {
    resumeStyleRef.current = resumeStyle;
  }, [resumeStyle]);

  const resolvePreviewImage = useCallback(
    (source: string) => {
      if (/^data:/i.test(source)) return source;
      return `/api/dev-resume/asset/?path=${encodeURIComponent(source)}&v=${encodeURIComponent(imageVersion)}`;
    },
    [imageVersion],
  );

  const syncHistoryState = useCallback(() => {
    setHistoryState({
      undo: undoStackRef.current.length,
      redo: redoStackRef.current.length,
    });
  }, []);

  const resetHistory = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    lastEditRef.current = null;
    beforeInputRef.current = null;
    syncHistoryState();
  }, [syncHistoryState]);

  const applySnapshot = useCallback(
    (snapshot: EditorSnapshot, nextStatus: EditorStatus) => {
      const nextContext = {
        certificatesData: snapshot.certificatesData,
        nextData: snapshot.nextData,
        variables: snapshot.variables,
      };
      setPreviewContext(nextContext);
      yamlRef.current = snapshot.yaml;
      setYaml(snapshot.yaml);
      setSavedYaml(snapshot.yaml);
      setRevision(snapshot.revision);
      setArtifact(snapshot.artifact);
      setConflict(null);
      setSaveError("");
      setIssues([]);
      resetHistory();
      cancelFocusSync();
      emitFocusPath(null);
      const parsed = parseEditorYaml(snapshot.file, snapshot.yaml, nextContext);
      if (parsed.ok) {
        setPreviewData(parsed.data);
        if (snapshot.file === "resume") {
          resumeStyleRef.current = normalizeResumeStyle(parsed.data.next?.style);
          previewSourceYamlRef.current = snapshot.yaml;
        }
        setParseErrors([]);
        setPreviewSummary(summarize(parsed.data));
      } else {
        setParseErrors(parsed.errors);
      }
      setStatus(nextStatus);
    },
    [cancelFocusSync, emitFocusPath, resetHistory],
  );

  const load = useCallback(
    async (confirmDiscard: boolean, targetFile: ResumeEditorFile = activeFileRef.current) => {
      if (confirmDiscard && yaml !== savedYaml && !window.confirm("放弃未保存的更改并重新载入？")) {
        return;
      }

      saveTokenRef.current += 1;
      setStatus("loading");
      setSaveError("");
      setIssues([]);
      setConflict(null);

      try {
        const response = await fetch(devResumeUrl(targetFile), { cache: "no-store" });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(readErrorMessage(body) || `无法读取 ${SOURCE_FILES[targetFile]}`);
        }
        const snapshot = readSnapshot(body);
        if (!snapshot) throw new Error("开发接口返回了无效的简历数据");
        if (!mountedRef.current || activeFileRef.current !== targetFile) return;
        applySnapshot(snapshot, "idle");
      } catch (error) {
        if (!mountedRef.current || activeFileRef.current !== targetFile) return;
        setSaveError(error instanceof Error ? error.message : "无法读取简历源文件");
        setStatus("error");
      }
    },
    [applySnapshot, savedYaml, yaml],
  );

  const save = useCallback(
    async (override?: { yaml: string; revision: string }) => {
      const file = activeFile;
      const targetYaml = override?.yaml ?? yamlRef.current;
      const expectedRevision = override?.revision ?? revision;
      const local = parseEditorYaml(file, targetYaml, previewContext);
      if (!local.ok) {
        setParseErrors(local.errors);
        return;
      }
      if (!expectedRevision) {
        setSaveError("尚未取得当前文件版本，请先重新载入。");
        setStatus("error");
        return;
      }

      const token = saveTokenRef.current + 1;
      saveTokenRef.current = token;
      const beforeBuildId = artifact?.buildId ?? null;
      setStatus("saving");
      setSaveError("");
      setIssues([]);
      setConflict(null);

      try {
        const response = await fetch("/api/dev-resume/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file, yaml: targetYaml, revision: expectedRevision }),
        });
        const body: unknown = await response.json().catch(() => null);

        if (response.status === 409 && readCode(body) === "conflict") {
          const nextConflict = readConflict(body);
          if (nextConflict) {
            setConflict(nextConflict);
            setStatus("conflict");
            return;
          }
        }

        if (!response.ok) {
          const nextIssues = readIssues(body);
          setIssues(nextIssues);
          setSaveError(readErrorMessage(body) || "保存失败");
          setStatus("error");
          return;
        }

        const nextRevision = readRevision(body);
        if (!nextRevision) {
          setSaveError("保存响应缺少文件版本。");
          setStatus("error");
          return;
        }

        if (!mountedRef.current || token !== saveTokenRef.current) return;
        const variables = readVariables(body);
        const nextPreviewContext = {
          certificatesData: local.updatedCertificatesData ?? previewContext.certificatesData,
          nextData: local.updatedNextData ?? previewContext.nextData,
          variables: file === "resume" && variables ? variables : previewContext.variables,
        };
        setPreviewContext(nextPreviewContext);
        setRevision(nextRevision);
        setSavedYaml(targetYaml);
        setPreviewData(local.data);
        if (file === "resume") {
          resumeStyleRef.current = normalizeResumeStyle(local.data.next?.style);
          previewSourceYamlRef.current = targetYaml;
        }
        setParseErrors([]);
        setPreviewSummary(summarize(local.data));
        setIssues([]);
        const nextArtifact = readArtifact(body);
        if (nextArtifact) setArtifact(nextArtifact);
        onSavedRef.current?.({
          file,
          yaml: targetYaml,
          revision: nextRevision,
          data: local.data,
          variables: nextPreviewContext.variables,
          artifact: nextArtifact,
        });
        setStatus("reencrypting");

        const readyArtifact = await waitForReencryption(beforeBuildId, token, saveTokenRef, file);
        if (!mountedRef.current || token !== saveTokenRef.current) return;
        if (readyArtifact) {
          setArtifact(readyArtifact);
          setStatus("ready");
          onSavedRef.current?.({
            file,
            yaml: targetYaml,
            revision: nextRevision,
            data: local.data,
            variables: nextPreviewContext.variables,
            artifact: readyArtifact,
          });
        } else {
          setSaveError(
            "文件已保存，但尚未检测到重新加密完成。请确认正在通过 pnpm dev 启动开发服务器。",
          );
          setStatus("error");
        }
      } catch (error) {
        if (!mountedRef.current || token !== saveTokenRef.current) return;
        setSaveError(error instanceof Error ? error.message : "保存失败");
        setStatus("error");
      }
    },
    [activeFile, artifact, previewContext, revision],
  );

  const captureHistorySnapshot = useCallback((): EditorHistorySnapshot => {
    const textarea = textareaRef.current;
    const currentYaml = yamlRef.current;
    return {
      yaml: currentYaml,
      selectionStart: textarea?.selectionStart ?? currentYaml.length,
      selectionEnd: textarea?.selectionEnd ?? currentYaml.length,
    };
  }, []);

  const restoreHistorySnapshot = useCallback(
    (snapshot: EditorHistorySnapshot) => {
      yamlRef.current = snapshot.yaml;
      setYaml(snapshot.yaml);
      setStatus((current) => (current === "error" ? "idle" : current));
      setSaveError("");
      setIssues([]);
      window.requestAnimationFrame(() => {
        const textarea = textareaRef.current;
        if (!textarea) return;
        textarea.focus();
        textarea.setSelectionRange(snapshot.selectionStart, snapshot.selectionEnd);
        syncFocusFromTextarea();
      });
    },
    [syncFocusFromTextarea],
  );

  const undoEdit = useCallback(() => {
    const target = undoStackRef.current.pop();
    if (!target) return;
    redoStackRef.current.push(captureHistorySnapshot());
    lastEditRef.current = null;
    beforeInputRef.current = null;
    restoreHistorySnapshot(target);
    syncHistoryState();
  }, [captureHistorySnapshot, restoreHistorySnapshot, syncHistoryState]);

  const redoEdit = useCallback(() => {
    const target = redoStackRef.current.pop();
    if (!target) return;
    undoStackRef.current.push(captureHistorySnapshot());
    lastEditRef.current = null;
    beforeInputRef.current = null;
    restoreHistorySnapshot(target);
    syncHistoryState();
  }, [captureHistorySnapshot, restoreHistorySnapshot, syncHistoryState]);

  loadRef.current = (file) => load(false, file);
  saveRef.current = () => save();
  undoRef.current = undoEdit;
  redoRef.current = redoEdit;

  useEffect(() => {
    mountedRef.current = true;
    void loadRef.current(activeFile);
  }, [activeFile]);

  useEffect(
    () => () => {
      mountedRef.current = false;
      saveTokenRef.current += 1;
      if (focusFrameRef.current !== null) {
        window.cancelAnimationFrame(focusFrameRef.current);
        focusFrameRef.current = null;
      }
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    if (status === "loading") return;
    const timer = window.setTimeout(() => {
      const parsed = parseEditorYaml(activeFile, yaml, previewContext);
      if (parsed.ok) {
        setPreviewData(parsed.data);
        if (activeFile === "resume") {
          resumeStyleRef.current = normalizeResumeStyle(parsed.data.next?.style);
          previewSourceYamlRef.current = yaml;
        }
        setPreviewSummary(summarize(parsed.data));
        setParseErrors([]);
      } else {
        setParseErrors(parsed.errors);
      }
    }, 160);
    return () => window.clearTimeout(timer);
  }, [activeFile, previewContext, status, yaml]);

  useEffect(() => {
    if (mode !== "modal" || !previewData) return;
    onDraftChangeRef.current?.(previewData);
  }, [mode, previewData]);

  useEffect(() => {
    const scroll = previewScrollRef.current;
    if (!scroll) return;

    const updateZoom = () => {
      if (window.matchMedia("(max-width: 900px)").matches) {
        setPreviewZoom((current) => (current === 1 ? current : 1));
        setPreviewHeight(null);
        return;
      }
      const available = Math.max(320, scroll.clientWidth - 12);
      const designWidth = RESUME_STYLE_LIMITS.pageWidth.max + 80;
      const next = Math.min(1, available / designWidth);
      const nextHeight =
        scroll.clientHeight > 0
          ? Math.max(320, Math.floor(scroll.clientHeight / Math.max(next, 0.1)))
          : null;
      setPreviewZoom((current) =>
        Math.abs(current - next) < 0.001 ? current : Number(next.toFixed(4)),
      );
      setPreviewHeight((current) => (current === nextHeight ? current : nextHeight));
    };

    updateZoom();
    window.addEventListener("resize", updateZoom);
    if (typeof ResizeObserver === "undefined") {
      return () => window.removeEventListener("resize", updateZoom);
    }
    const observer = new ResizeObserver(updateZoom);
    observer.observe(scroll);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateZoom);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const modifier = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (modifier && key === "s") {
        event.preventDefault();
        void saveRef.current();
        return;
      }
      if (!modifier || event.altKey || event.defaultPrevented) return;
      if (key !== "z" && key !== "y") return;
      if (event.target instanceof HTMLTextAreaElement) return;
      event.preventDefault();
      if (key === "y" || event.shiftKey) {
        redoRef.current();
      } else {
        undoRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  const busy = status === "saving" || status === "reencrypting";
  const canSave = dirty && !busy && status !== "loading" && !conflict && parseErrors.length === 0;
  const canUndo = historyState.undo > 0;
  const canRedo = historyState.redo > 0;
  const statusLabel = describeStatus(status, dirty, parseErrors.length);
  const modalSide: ResumeEditorSide = side;
  const styleControlsDisabled =
    activeFile !== "resume" ||
    status === "loading" ||
    busy ||
    parseErrors.length > 0 ||
    conflict !== null ||
    !previewData;

  const finishClose = useCallback(() => {
    if (!closingRef.current) return;
    closingRef.current = false;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    onCloseRef.current?.();
  }, []);

  const requestClose = useCallback(() => {
    if (
      !onCloseRef.current ||
      closingRef.current ||
      status === "saving" ||
      status === "reencrypting"
    ) {
      return;
    }
    if (dirty && !window.confirm("放弃未保存的更改并关闭编辑器？")) return;
    cancelFocusSync();
    emitFocusPath(null);
    closingRef.current = true;
    setClosing(true);
    onClosingRef.current?.();
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      finishClose();
    }, 240);
  }, [cancelFocusSync, dirty, emitFocusPath, finishClose, status]);

  useEffect(() => {
    if (mode !== "modal") return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const desktopSplit = window.matchMedia("(min-width: 1320px)");
    const syncBodyScroll = () => {
      document.body.style.overflow = desktopSplit.matches ? previousOverflow : "hidden";
    };
    syncBodyScroll();
    desktopSplit.addEventListener("change", syncBodyScroll);
    return () => {
      desktopSplit.removeEventListener("change", syncBodyScroll);
      document.body.style.overflow = previousOverflow;
      window.requestAnimationFrame(() => {
        if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
      });
    };
  }, [mode]);

  useEffect(() => {
    if (mode !== "modal" || status === "loading" || initialFocusRef.current) return;
    initialFocusRef.current = true;
    const frame = window.requestAnimationFrame(() => {
      textareaRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [mode, status]);

  useEffect(() => {
    if (mode !== "modal") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      requestClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mode, requestClose]);

  function recordHistory(kind: EditorEditKind, snapshot: EditorHistorySnapshot) {
    const now = Date.now();
    const last = lastEditRef.current;
    const shouldCoalesce =
      kind !== "command" && last?.kind === kind && now - last.at < HISTORY_COALESCE_MS;
    if (!shouldCoalesce) {
      undoStackRef.current.push(snapshot);
      if (undoStackRef.current.length > HISTORY_LIMIT) undoStackRef.current.shift();
    }
    redoStackRef.current = [];
    lastEditRef.current = { kind, at: now };
    syncHistoryState();
  }

  function recordCurrentHistory(kind: EditorEditKind) {
    const textarea = textareaRef.current;
    const currentYaml = yamlRef.current;
    beforeInputRef.current = null;
    recordHistory(kind, {
      yaml: currentYaml,
      selectionStart: textarea?.selectionStart ?? currentYaml.length,
      selectionEnd: textarea?.selectionEnd ?? currentYaml.length,
    });
  }

  function applyEditorEdit(
    next: { value: string; selectionStart: number; selectionEnd: number },
    restoreSelection = true,
  ) {
    if (next.value === yamlRef.current) return false;
    recordCurrentHistory("command");
    yamlRef.current = next.value;
    setYaml(next.value);
    scheduleFocusSync();
    if (status === "error") {
      setStatus("idle");
      setSaveError("");
    }
    if (issues.length > 0) setIssues([]);
    if (restoreSelection) {
      window.requestAnimationFrame(() => {
        const textarea = textareaRef.current;
        if (!textarea) return;
        textarea.focus();
        textarea.setSelectionRange(next.selectionStart, next.selectionEnd);
        syncFocusFromTextarea();
      });
    }
    return true;
  }

  function applyResumeStyleUpdate(
    update: (current: ResumeNextStyle) => ResumeNextStyle,
    commit = false,
  ) {
    if (
      activeFile !== "resume" ||
      status === "loading" ||
      status === "saving" ||
      status === "reencrypting" ||
      parseErrors.length > 0 ||
      conflict !== null ||
      !previewData
    ) {
      return;
    }
    let currentStyle = resumeStyleRef.current;
    if (yamlRef.current !== previewSourceYamlRef.current) {
      const parsed = tryParseResumeNextYaml(yamlRef.current, SOURCE_FILES.resume, {
        env: previewContext.variables,
        strictEnv: false,
      });
      if (!parsed.ok) return;
      currentStyle = normalizeResumeStyle(parsed.data.style);
      previewSourceYamlRef.current = yamlRef.current;
    }
    const nextStyle = normalizeResumeStyle(update(currentStyle));
    if (!commit && resumeStylesEqual(nextStyle, currentStyle)) return;
    resumeStyleRef.current = nextStyle;
    setPreviewData((current) =>
      current?.next ? { ...current, next: { ...current.next, style: nextStyle } } : current,
    );
    if (commit) commitResumeStyle(nextStyle);
  }

  function commitResumeStyle(nextStyle = resumeStyleRef.current) {
    if (
      activeFile !== "resume" ||
      status === "loading" ||
      status === "saving" ||
      status === "reencrypting" ||
      parseErrors.length > 0 ||
      conflict !== null ||
      !previewData
    ) {
      return;
    }
    const currentYaml = yamlRef.current;
    const nextYaml = updateResumeStyleYaml(currentYaml, nextStyle);
    previewSourceYamlRef.current = nextYaml;
    if (nextYaml === currentYaml) return;

    recordCurrentHistory("style");
    yamlRef.current = nextYaml;
    setYaml(nextYaml);
    if (status === "error") {
      setStatus("idle");
      setSaveError("");
    }
    if (issues.length > 0) setIssues([]);
  }

  function updatePageWidth(value: number) {
    const pageWidth = Math.round(value);
    applyResumeStyleUpdate((current) => ({ ...current, pageWidth }));
  }

  function updateLineHeight(key: keyof ResumeLineHeightStyle, value: number) {
    const rounded = Math.round(value * 100) / 100;
    applyResumeStyleUpdate((current) => ({
      ...current,
      lineHeight: { ...current.lineHeight, [key]: rounded },
    }));
  }

  function updateEntryInfo(value: number) {
    const rounded = Math.round(value * 100) / 100;
    applyResumeStyleUpdate((current) => ({
      ...current,
      lineHeight: { ...current.lineHeight, meta: rounded, entryTitle: rounded },
    }));
  }

  function resetResumeStyle() {
    const defaults = createDefaultResumeStyle();
    applyResumeStyleUpdate(
      (current) => ({
        ...current,
        pageWidth: defaults.pageWidth,
        lineHeight: { ...defaults.lineHeight },
      }),
      true,
    );
  }

  function toggleResumeEditorSide() {
    onSideChange?.(modalSide === "right" ? "left" : "right");
  }

  function switchFile(nextFile: ResumeEditorFile) {
    if (nextFile === activeFile) return;
    if (dirty && !window.confirm("放弃未保存的更改并切换文件？")) return;

    cancelFocusSync();
    emitFocusPath(null);
    if (mode === "page") {
      const url = new URL(window.location.href);
      url.searchParams.set("file", nextFile);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}`);
    }
    setActiveFile(nextFile);
    setYaml("");
    setSavedYaml("");
    setRevision("");
    setPreviewData(null);
    setPreviewSummary(EMPTY_SUMMARY);
    setParseErrors([]);
    setIssues([]);
    setConflict(null);
    setSaveError("");
    yamlRef.current = "";
    resetHistory();
    setStatus("loading");
  }

  function handleTextareaKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    const modifier = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (modifier && !event.altKey && key === "z") {
      event.preventDefault();
      if (event.shiftKey) {
        redoEdit();
      } else {
        undoEdit();
      }
      return;
    }
    if (modifier && !event.altKey && key === "y") {
      event.preventDefault();
      redoEdit();
      return;
    }
    if (
      modifier &&
      !event.altKey &&
      !event.shiftKey &&
      (event.key === "/" || event.code === "Slash")
    ) {
      event.preventDefault();
      const textarea = event.currentTarget;
      applyEditorEdit(toggleYamlComment(yaml, textarea.selectionStart, textarea.selectionEnd));
      return;
    }
    if (event.key === "Tab" && !modifier && !event.altKey) {
      event.preventDefault();
      const textarea = event.currentTarget;
      applyEditorEdit(
        indentYamlSelection(yaml, textarea.selectionStart, textarea.selectionEnd, event.shiftKey),
      );
    }
  }

  function handleModalKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      if (event.defaultPrevented) return;
      event.preventDefault();
      requestClose();
      return;
    }
    if (event.key !== "Tab" || event.defaultPrevented) return;
    const shell = shellRef.current;
    if (!shell) return;
    const focusable = Array.from(
      shell.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter(
      (element) =>
        element.getAttribute("aria-hidden") !== "true" && element.getClientRects().length > 0,
    );
    if (focusable.length === 0) {
      event.preventDefault();
      shell.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !shell.contains(active)) {
        event.preventDefault();
        last.focus();
      }
      return;
    }
    if (active === last || !shell.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleModalAnimationEnd(event: ReactAnimationEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget && closingRef.current) finishClose();
  }

  const editorRoot = (
    <div
      className={`resume-root resume-editor-root${mode === "modal" ? " resume-editor-modal" : ""}`}
      data-theme="light"
      style={editorStyle}
    >
      <header className="resume-editor-topbar">
        <div className="resume-editor-brand">
          <ResumeMark className="resume-brand-mark" />
          <div>
            <p id={titleId} className="resume-editor-title">
              简历编辑台
            </p>
            <p className="resume-editor-subtitle">{sourcePath}</p>
          </div>
          <span className="resume-dev-badge">LOCAL DEV</span>
        </div>
        <div className="resume-editor-topbar-actions">
          <span className={`resume-editor-status is-${status}`} role="status" aria-live="polite">
            <span className="resume-status-dot" aria-hidden="true" />
            {statusLabel}
          </span>
          {mode === "modal" ? (
            <>
              <button
                type="button"
                className="resume-editor-close resume-editor-swap"
                onClick={toggleResumeEditorSide}
                aria-label={`将 YAML 编辑弹窗切换到${modalSide === "right" ? "左侧" : "右侧"}`}
                title={`切换到${modalSide === "right" ? "左侧" : "右侧"}（交换编辑器与页面卡片位置）`}
              >
                <ArrowLeftRight aria-hidden="true" />
              </button>
              <button
                type="button"
                className="resume-editor-close"
                onClick={requestClose}
                disabled={busy}
                aria-label="关闭 YAML 编辑器"
                title={busy ? "正在保存并重新加密，请稍候" : "关闭 (Esc)"}
              >
                <X aria-hidden="true" />
              </button>
            </>
          ) : (
            <a href="/resume/" target="_blank" rel="noreferrer" className="resume-editor-link">
              <ArrowLeft aria-hidden="true" />
              查看加密页
            </a>
          )}
        </div>
      </header>

      <main className="resume-editor-layout">
        <section className="resume-editor-pane" aria-label="YAML 源码编辑">
          <div className="resume-editor-pane-head">
            <div className="resume-editor-files" role="tablist" aria-label="选择简历源文件">
              {EDITOR_FILES.map((file) => (
                <button
                  key={file}
                  type="button"
                  role="tab"
                  aria-selected={activeFile === file}
                  className={`resume-editor-file${activeFile === file ? " is-active" : ""}`}
                  title={SOURCE_FILES[file]}
                  onClick={() => switchFile(file)}
                  disabled={busy}
                >
                  <FileText aria-hidden="true" />
                  <span>{SOURCE_FILES[file].replace(/^content\//, "")}</span>
                </button>
              ))}
            </div>
            <div className="resume-editor-pane-actions">
              <div className="resume-editor-history">
                <button
                  type="button"
                  className="resume-editor-icon-button"
                  onClick={undoEdit}
                  disabled={!canUndo || busy}
                  aria-label="撤销"
                  title="撤销 (⌘Z / Ctrl+Z)"
                >
                  <Undo2 aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="resume-editor-icon-button"
                  onClick={redoEdit}
                  disabled={!canRedo || busy}
                  aria-label="重做"
                  title="重做 (⇧⌘Z / Ctrl+Y)"
                >
                  <Redo2 aria-hidden="true" />
                </button>
              </div>
              <button
                type="button"
                className="resume-editor-button"
                onClick={() => void load(true)}
                disabled={busy}
              >
                <RotateCcw aria-hidden="true" />
                重新载入
              </button>
              <button
                type="button"
                className="resume-editor-button is-primary"
                onClick={() => void save()}
                disabled={!canSave}
              >
                <Save aria-hidden="true" />
                {status === "saving" ? "保存中…" : "保存"}
              </button>
            </div>
          </div>

          <label htmlFor="resume-yaml-editor" className="resume-visually-hidden">
            简历 YAML 源码
          </label>
          <div className="resume-editor-code-wrap">
            <div ref={gutterRef} className="resume-editor-gutter" aria-hidden="true">
              {lineNumbers.map((lineNumber) => (
                <span key={lineNumber}>{lineNumber}</span>
              ))}
            </div>
            <textarea
              ref={textareaRef}
              id="resume-yaml-editor"
              className="resume-editor-textarea"
              value={yaml}
              onBeforeInput={(event) => {
                beforeInputRef.current = {
                  yaml,
                  selectionStart: event.currentTarget.selectionStart,
                  selectionEnd: event.currentTarget.selectionEnd,
                };
              }}
              onChange={(event) => {
                const nextYaml = event.currentTarget.value;
                if (nextYaml === yaml) return;
                const pending = beforeInputRef.current;
                beforeInputRef.current = null;
                const beforeSnapshot: EditorHistorySnapshot =
                  pending && pending.yaml === yaml
                    ? pending
                    : { yaml, ...findPreviousSelection(yaml, nextYaml) };
                recordHistory("typing", beforeSnapshot);
                yamlRef.current = nextYaml;
                setYaml(nextYaml);
                scheduleFocusSync();
                if (status === "error") {
                  setStatus("idle");
                  setSaveError("");
                }
                if (issues.length > 0) setIssues([]);
              }}
              onKeyDown={handleTextareaKeyDown}
              onKeyUp={scheduleFocusSync}
              onClick={scheduleFocusSync}
              onSelect={scheduleFocusSync}
              onBlur={() => {
                lastEditRef.current = null;
                beforeInputRef.current = null;
              }}
              onScroll={(event) => {
                if (gutterRef.current) {
                  gutterRef.current.scrollTop = event.currentTarget.scrollTop;
                }
              }}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              placeholder={status === "loading" ? `正在载入 ${sourcePath}…` : ""}
              readOnly={status === "loading"}
              aria-describedby="resume-editor-hint"
            />
          </div>

          {conflict ? (
            <div className="resume-editor-banner is-warning" role="alert">
              <TriangleAlert aria-hidden="true" />
              <div>
                <p>文件已在别处被修改。请选择载入磁盘版本，或用当前内容覆盖保存。</p>
                <div className="resume-editor-banner-actions">
                  <button
                    type="button"
                    className="resume-editor-button"
                    onClick={() => {
                      if (!conflict) return;
                      saveTokenRef.current += 1;
                      applySnapshot(
                        {
                          file: activeFile,
                          yaml: conflict.yaml,
                          revision: conflict.revision,
                          artifact,
                          certificatesData: previewContext.certificatesData,
                          nextData: previewContext.nextData,
                          variables: previewContext.variables,
                        },
                        "idle",
                      );
                    }}
                  >
                    载入磁盘版本
                  </button>
                  <button
                    type="button"
                    className="resume-editor-button is-primary"
                    onClick={() => void save({ yaml, revision: conflict.revision })}
                  >
                    覆盖保存
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {saveError ? (
            <div className="resume-editor-banner is-error" role="alert">
              <TriangleAlert aria-hidden="true" />
              <p>{saveError}</p>
            </div>
          ) : null}

          {(issues.length > 0 || parseErrors.length > 0) && (
            <div className="resume-editor-banner is-error" role="alert">
              <TriangleAlert aria-hidden="true" />
              <div>
                <p>YAML 校验失败</p>
                <ul>
                  {(issues.length > 0 ? issues : parseErrors).map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <div className="resume-editor-foot" id="resume-editor-hint">
            <span>
              <Code2 aria-hidden="true" />
              {yaml.split("\n").length} 行 · {(yamlBytes / 1024).toFixed(1)} KB · Tab/Shift+Tab 缩进
              · Ctrl/⌘ + / 注释
            </span>
            <span>
              <ShieldCheck aria-hidden="true" />
              {mode === "modal"
                ? "有效 YAML 实时同步到页面卡片 · 样式更改点击保存后写入配置"
                : "保存后由外层 preparer 重新加密；密钥不会传入 Next.js"}
            </span>
          </div>
        </section>

        {mode === "page" ? (
          <section className="resume-editor-preview-pane" aria-label="实时预览">
            <div className="resume-editor-preview-head">
              <div>
                <p className="resume-editor-preview-title">实时预览</p>
                <p className="resume-editor-preview-meta">
                  {previewSummary.sections} 个章节 · {previewSummary.certificates} 张证书 ·{" "}
                  {previewSummary.images} 张图片
                </p>
              </div>
              <div className="resume-editor-preview-state">
                {parseErrors.length > 0 ? (
                  <>
                    <TriangleAlert aria-hidden="true" />
                    显示上次有效内容
                  </>
                ) : (
                  <>
                    <Check aria-hidden="true" />
                    实时同步
                  </>
                )}
              </div>
            </div>
            {activeFile === "resume" ? (
              <section className="resume-editor-style-panel" aria-label="版式滑块">
                <div className="resume-editor-style-head">
                  <div className="resume-editor-style-heading">
                    <p className="resume-editor-style-title">
                      <SlidersHorizontal aria-hidden="true" />
                      版式滑块
                    </p>
                    <p className="resume-editor-style-hint">
                      {parseErrors.length > 0 ? (
                        "修复 YAML 后可调整版式"
                      ) : (
                        <>
                          实时预览 · 点击顶部“保存”写入 <code>content/resume.yaml</code> · A4
                          保持紧凑
                        </>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="resume-editor-button resume-editor-style-reset"
                    onClick={resetResumeStyle}
                    disabled={styleControlsDisabled}
                    title="恢复默认页面宽度与行高"
                  >
                    <RotateCcw aria-hidden="true" />
                    默认
                  </button>
                </div>
                <ResumeStyleSliders
                  style={resumeStyle}
                  disabled={styleControlsDisabled}
                  onChangePageWidth={updatePageWidth}
                  onChangeLineHeight={updateLineHeight}
                  onChangeEntryInfo={updateEntryInfo}
                  onCommit={commitResumeStyle}
                />
              </section>
            ) : null}
            <div ref={previewScrollRef} className="resume-editor-preview-scroll">
              {previewData ? (
                <div className="resume-document-shell resume-editor-preview-shell">
                  <ResumeDocument
                    data={previewData}
                    resolveImage={resolvePreviewImage}
                    focusPath={focusPath}
                  />
                </div>
              ) : (
                <div className="resume-editor-empty">
                  <p>{status === "loading" ? "正在载入预览…" : "修正 YAML 后将在此显示预览。"}</p>
                </div>
              )}
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );

  if (mode === "modal") {
    if (typeof document === "undefined") return null;
    return createPortal(
      <div
        className={`resume-yaml-modal${closing ? " is-closing" : ""}`}
        data-resume-yaml-modal=""
        data-side={modalSide}
      >
        <div className="resume-yaml-modal-scrim" onClick={requestClose} aria-hidden="true" />
        <div
          ref={shellRef}
          className="resume-yaml-modal-shell"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          onKeyDown={handleModalKeyDown}
          onAnimationEnd={handleModalAnimationEnd}
        >
          {editorRoot}
        </div>
      </div>,
      document.body,
    );
  }

  return editorRoot;
}

async function waitForReencryption(
  beforeBuildId: string | null,
  token: number,
  tokenRef: { current: number },
  file: ResumeEditorFile,
): Promise<ResumeArtifact | null> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await delay(400);
    if (token !== tokenRef.current) return null;
    try {
      const response = await fetch(devResumeUrl(file), { cache: "no-store" });
      if (!response.ok) continue;
      const body: unknown = await response.json();
      const nextArtifact = readArtifact(body);
      if (nextArtifact && nextArtifact.buildId !== beforeBuildId) return nextArtifact;
    } catch {
      // The watcher can briefly hold the manifest while rewriting it.
    }
  }
  return null;
}

function delay(ms: number) {
  return new Promise((resolveDelay) => window.setTimeout(resolveDelay, ms));
}

function devResumeUrl(file: ResumeEditorFile) {
  return `/api/dev-resume/?file=${encodeURIComponent(file)}`;
}

type EditorPreviewParse =
  | {
      ok: true;
      data: ResumeDocumentData;
      updatedCertificatesData?: ResumeDocumentData;
      updatedNextData?: ResumeNextData;
    }
  | { ok: false; errors: string[] };

function parseEditorYaml(
  file: ResumeEditorFile,
  yaml: string,
  context: PreviewContext,
): EditorPreviewParse {
  if (file === "resume") {
    const parsed = tryParseResumeNextYaml(yaml, SOURCE_FILES[file], {
      env: context.variables,
      strictEnv: false,
    });
    if (!parsed.ok) return { ok: false, errors: parsed.errors };
    return {
      ok: true,
      data: {
        ...(context.certificatesData ?? fallbackCertificatesDocument(parsed.data)),
        next: parsed.data,
      },
      updatedNextData: parsed.data,
    };
  }

  const parsed = tryParseResumeYaml(yaml, SOURCE_FILES[file]);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  return {
    ok: true,
    data: context.nextData ? { ...parsed.data, next: context.nextData } : parsed.data,
    updatedCertificatesData: parsed.data,
  };
}

function fallbackCertificatesDocument(next: ResumeNextData): ResumeDocumentData {
  return {
    profile: {
      name: next.metadata.name,
      role: "",
      focus: [],
      links: [],
    },
    certificates: [],
    footer: {},
  };
}

function summarize(data: ResumeDocumentData): PreviewSummary {
  return {
    sections: data.next?.sections.length ?? 0,
    certificates: data.certificates.length,
    images: new Set(collectResumeImages(data)).size,
  };
}

function findPreviousSelection(before: string, after: string) {
  let prefix = 0;
  const maxPrefix = Math.min(before.length, after.length);
  while (prefix < maxPrefix && before[prefix] === after[prefix]) prefix += 1;

  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  return { selectionStart: prefix, selectionEnd: before.length - suffix };
}

function describeStatus(status: EditorStatus, dirty: boolean, parseErrorCount: number) {
  if (status === "loading") return "载入中…";
  if (status === "saving") return "保存中…";
  if (status === "reencrypting") return "正在重新加密…";
  if (status === "conflict") return "版本冲突";
  if (status === "error") return "需要处理";
  if (parseErrorCount > 0) return "YAML 有误";
  if (dirty) return "未保存更改";
  if (status === "ready") return "已保存并重新加密";
  return "已保存";
}

function readSnapshot(value: unknown): EditorSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (
    !isResumeEditorFile(record.file) ||
    typeof record.yaml !== "string" ||
    typeof record.revision !== "string"
  ) {
    return null;
  }
  return {
    file: record.file,
    yaml: record.yaml,
    revision: record.revision,
    artifact: readArtifact(record),
    certificatesData: readObject(record.certificatesData) as ResumeDocumentData | null,
    nextData: readObject(record.nextData) as ResumeNextData | null,
    variables: readVariables(record) ?? {},
  };
}

function readObject(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readVariables(value: unknown): Record<string, string> | null {
  const record = readObject(value);
  const candidate = record ? readObject(record.variables) : null;
  if (!candidate) return null;
  const entries = Object.entries(candidate).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  );
  return Object.fromEntries(entries);
}

function readArtifact(value: unknown): ResumeArtifact | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = (value as { artifact?: unknown }).artifact ?? value;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
  const record = candidate as Record<string, unknown>;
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

function readRevision(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const revision = (value as { revision?: unknown }).revision;
  return typeof revision === "string" ? revision : null;
}

function readConflict(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.yaml !== "string" || typeof record.revision !== "string") return null;
  return { yaml: record.yaml, revision: record.revision };
}

function readIssues(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const issues = (value as { issues?: unknown }).issues;
  return Array.isArray(issues)
    ? issues.filter((issue): issue is string => typeof issue === "string")
    : [];
}

function readErrorMessage(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const error = (value as { error?: unknown }).error;
  return typeof error === "string" ? error : null;
}

function readCode(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const code = (value as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}
