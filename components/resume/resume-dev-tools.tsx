"use client";

import { FileCode2, RefreshCw, RotateCcw, Save, SlidersHorizontal, Type, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ResumeArtifact } from "@/lib/resume-artifact";
import type { ResumeDocumentData } from "@/lib/resume-model.mjs";
import {
  createDefaultResumeStyle,
  normalizeResumeStyle,
  type ResumeFontFamilyStyle,
  type ResumeFontSizeStyle,
  type ResumeLineHeightStyle,
  type ResumeNextStyle,
  resumeStylesEqual,
  updateResumeStyleYaml,
} from "@/lib/resume-style.mjs";
import { ResumeEditor, type ResumeEditorSaveResult, type ResumeEditorSide } from "./resume-editor";
import { ResumeFontControls } from "./resume-font-controls";
import { ResumeStyleSliders } from "./resume-style-sliders";

type SourceStatus = "idle" | "loading" | "ready" | "error";
type SaveState = "idle" | "dirty" | "saving" | "reencrypting" | "saved" | "error";
type DevPanel = "style" | "fonts";

interface OpenPanelState {
  panel: DevPanel;
  closing: boolean;
}

export function ResumeDevTools({
  style,
  artifact,
  onStyleChange,
  onArtifactChange,
  onDataChange,
  onPreviewDataChange,
  onPreviewFocusChange,
  onYamlEditorOpenChange,
  yamlEditorSide,
  onYamlEditorSideChange,
}: {
  style: ResumeNextStyle;
  artifact: ResumeArtifact;
  onStyleChange: (style: ResumeNextStyle) => void;
  onArtifactChange: (artifact: ResumeArtifact) => void;
  onDataChange: (data: ResumeDocumentData) => void;
  onPreviewDataChange: (data: ResumeDocumentData | null) => void;
  onPreviewFocusChange: (path: string | null) => void;
  onYamlEditorOpenChange: (open: boolean) => void;
  yamlEditorSide: ResumeEditorSide;
  onYamlEditorSideChange: (side: ResumeEditorSide) => void;
}) {
  const [openPanel, setOpenPanel] = useState<OpenPanelState | null>(null);
  const [yamlEditorOpen, setYamlEditorOpen] = useState(false);
  const [sourceStatus, setSourceStatus] = useState<SourceStatus>("idle");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const panelId = useId();
  const closeTimerRef = useRef<number | null>(null);
  const pendingPanelRef = useRef<DevPanel | null>(null);
  const finishPanelCloseRef = useRef<() => void>(() => undefined);
  const sourceYamlRef = useRef("");
  const revisionRef = useRef("");
  const styleRef = useRef(normalizeResumeStyle(style));
  const sourceStyleRef = useRef(normalizeResumeStyle(style));
  const sourceStatusRef = useRef<SourceStatus>("idle");
  const saveStateRef = useRef<SaveState>("idle");
  const saveTokenRef = useRef(0);
  const artifactBuildIdRef = useRef(artifact.buildId);
  artifactBuildIdRef.current = artifact.buildId;

  const updateSourceStatus = useCallback((next: SourceStatus) => {
    sourceStatusRef.current = next;
    setSourceStatus(next);
  }, []);

  const updateSaveState = useCallback((next: SaveState) => {
    saveStateRef.current = next;
    setSaveState(next);
  }, []);

  useEffect(() => {
    styleRef.current = normalizeResumeStyle(style);
  }, [style]);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current === null) return;
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }, []);

  useEffect(
    () => () => {
      clearCloseTimer();
      saveTokenRef.current += 1;
    },
    [clearCloseTimer],
  );

  const loadSource = useCallback(async () => {
    const token = saveTokenRef.current + 1;
    saveTokenRef.current = token;
    updateSourceStatus("loading");
    updateSaveState("idle");
    setErrorMessage("");

    try {
      const response = await fetch("/api/dev-resume/?file=resume", {
        cache: "no-store",
        credentials: "same-origin",
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(readErrorMessage(body) || "无法读取 content/resume.yaml");
      }
      const snapshot = readDevResumeSnapshot(body);
      if (!snapshot) {
        throw new Error("content/resume.yaml 当前无法解析，请先在编辑器中修复 YAML");
      }
      if (token !== saveTokenRef.current) return;
      sourceYamlRef.current = snapshot.yaml;
      revisionRef.current = snapshot.revision;
      styleRef.current = snapshot.style;
      sourceStyleRef.current = snapshot.style;
      onStyleChange(snapshot.style);
      updateSourceStatus("ready");
    } catch (error) {
      if (token !== saveTokenRef.current) return;
      updateSourceStatus("error");
      setErrorMessage(error instanceof Error ? error.message : "无法读取 content/resume.yaml");
    }
  }, [onStyleChange, updateSaveState, updateSourceStatus]);

  const saveCurrent = useCallback(async () => {
    if (sourceStatusRef.current !== "ready") return;
    const sourceYaml = sourceYamlRef.current;
    const expectedRevision = revisionRef.current;
    if (!sourceYaml || !expectedRevision) return;
    const savedStyle = normalizeResumeStyle(styleRef.current);
    const yaml = updateResumeStyleYaml(sourceYaml, savedStyle);
    const beforeBuildId = artifactBuildIdRef.current;
    const token = saveTokenRef.current + 1;
    saveTokenRef.current = token;
    updateSaveState("saving");
    setErrorMessage("");

    try {
      const response = await fetch("/api/dev-resume/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ file: "resume", yaml, revision: expectedRevision }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (token !== saveTokenRef.current) return;
      if (response.status === 409) {
        updateSaveState("error");
        setErrorMessage("content/resume.yaml 已在别处修改，请重新载入后再调整。");
        return;
      }
      if (!response.ok) {
        throw new Error(readErrorMessage(body) || "保存 content/resume.yaml 失败");
      }
      const nextRevision = readRevision(body);
      if (!nextRevision) throw new Error("保存响应缺少文件版本。");
      sourceYamlRef.current = yaml;
      sourceStyleRef.current = savedStyle;
      revisionRef.current = nextRevision;
      updateSaveState("reencrypting");

      const nextArtifact = await waitForResumeArtifact(beforeBuildId, token, saveTokenRef);
      if (token !== saveTokenRef.current) return;
      if (nextArtifact) onArtifactChange(nextArtifact);
      else setErrorMessage("样式已写入 content/resume.yaml，但尚未检测到重新加密完成。");
      updateSaveState("saved");
    } catch (error) {
      if (token !== saveTokenRef.current) return;
      updateSaveState("error");
      setErrorMessage(error instanceof Error ? error.message : "保存 content/resume.yaml 失败");
    }
  }, [onArtifactChange, updateSaveState]);

  const handleYamlEditorClose = useCallback(() => {
    setYamlEditorOpen(false);
    onPreviewDataChange(null);
    onYamlEditorOpenChange(false);
  }, [onPreviewDataChange, onYamlEditorOpenChange]);

  const handleEditorSaved = useCallback(
    (result: ResumeEditorSaveResult) => {
      saveTokenRef.current += 1;
      if (result.file === "resume") {
        const savedStyle = normalizeResumeStyle(result.data.next?.style);
        sourceYamlRef.current = result.yaml;
        revisionRef.current = result.revision;
        styleRef.current = savedStyle;
        sourceStyleRef.current = savedStyle;
        onStyleChange(savedStyle);
        updateSourceStatus("ready");
        updateSaveState("idle");
        setErrorMessage("");
      }
      onPreviewDataChange(null);
      onDataChange(result.data);
      if (result.artifact) {
        artifactBuildIdRef.current = result.artifact.buildId;
        onArtifactChange(result.artifact);
      }
    },
    [
      onArtifactChange,
      onDataChange,
      onPreviewDataChange,
      onStyleChange,
      updateSaveState,
      updateSourceStatus,
    ],
  );

  function openYamlEditor() {
    if (saveStateRef.current === "saving" || saveStateRef.current === "reencrypting") return;
    clearCloseTimer();
    pendingPanelRef.current = null;
    setOpenPanel(null);
    setYamlEditorOpen(true);
    onPreviewDataChange(null);
    onYamlEditorOpenChange(true);
  }

  function openPanelView(panel: DevPanel) {
    pendingPanelRef.current = null;
    clearCloseTimer();
    setOpenPanel((current) =>
      current && !current.closing && current.panel === panel ? current : { panel, closing: false },
    );
    if (sourceStatusRef.current !== "ready" || saveStateRef.current === "error") {
      void loadSource();
    }
  }

  function closePanelView() {
    if (openPanel?.closing) return;
    clearCloseTimer();
    setOpenPanel((current) =>
      current && !current.closing ? { ...current, closing: true } : current,
    );
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      finishPanelCloseRef.current();
    }, 240);
  }

  function finishPanelClose() {
    if (!openPanel?.closing) return;
    clearCloseTimer();
    const pending = pendingPanelRef.current;
    pendingPanelRef.current = null;
    if (pending) {
      setOpenPanel({ panel: pending, closing: false });
      if (sourceStatusRef.current !== "ready" || saveStateRef.current === "error") {
        void loadSource();
      }
      return;
    }
    setOpenPanel(null);
  }
  finishPanelCloseRef.current = finishPanelClose;

  function togglePanel(panel: DevPanel) {
    if (openPanel?.panel === panel) {
      if (openPanel.closing) openPanelView(panel);
      else closePanelView();
      return;
    }
    if (openPanel) {
      pendingPanelRef.current = panel;
      if (!openPanel.closing) closePanelView();
      return;
    }
    openPanelView(panel);
  }

  function applyStyleUpdate(update: (current: ResumeNextStyle) => ResumeNextStyle) {
    if (
      sourceStatusRef.current !== "ready" ||
      saveStateRef.current === "error" ||
      saveStateRef.current === "saving" ||
      saveStateRef.current === "reencrypting"
    ) {
      return;
    }
    const nextStyle = normalizeResumeStyle(update(styleRef.current));
    if (resumeStylesEqual(nextStyle, styleRef.current)) return;
    styleRef.current = nextStyle;
    onStyleChange(nextStyle);
    updateSaveState(resumeStylesEqual(nextStyle, sourceStyleRef.current) ? "idle" : "dirty");
    setErrorMessage((current) => (current ? "" : current));
  }

  function updatePageWidth(value: number) {
    const pageWidth = Math.round(value);
    applyStyleUpdate((current) => ({ ...current, pageWidth }));
  }

  function updateLineHeight(key: keyof ResumeLineHeightStyle, value: number) {
    const rounded = Math.round(value * 100) / 100;
    applyStyleUpdate((current) => ({
      ...current,
      lineHeight: { ...current.lineHeight, [key]: rounded },
    }));
  }

  function updateEntryInfo(value: number) {
    const rounded = Math.round(value * 100) / 100;
    applyStyleUpdate((current) => ({
      ...current,
      lineHeight: { ...current.lineHeight, meta: rounded, entryTitle: rounded },
    }));
  }

  function resetStyle() {
    const defaults = createDefaultResumeStyle();
    applyStyleUpdate((current) => ({
      ...current,
      pageWidth: defaults.pageWidth,
      lineHeight: { ...defaults.lineHeight },
    }));
  }

  function updateFontFamily(key: keyof ResumeFontFamilyStyle, value: string) {
    applyStyleUpdate((current) => ({
      ...current,
      fontFamily: { ...current.fontFamily, [key]: value },
    }));
  }

  function updateFontSize(key: keyof ResumeFontSizeStyle, value: number) {
    const fontSizeValue = Math.round(value);
    applyStyleUpdate((current) => ({
      ...current,
      fontSize: { ...current.fontSize, [key]: fontSizeValue },
    }));
  }

  function resetFonts() {
    const defaults = createDefaultResumeStyle();
    applyStyleUpdate((current) => ({
      ...current,
      fontFamily: { ...defaults.fontFamily },
      fontSize: { ...defaults.fontSize },
    }));
  }

  const busy = saveState === "saving" || saveState === "reencrypting";
  const controlsDisabled = sourceStatus !== "ready" || saveState === "error" || busy;
  const canSave = sourceStatus === "ready" && saveState === "dirty";
  const sourceHasError = sourceStatus === "error" || saveState === "error";
  const statusText = describeDevStatus(sourceStatus, saveState);
  const activePanel = openPanel?.panel ?? null;
  const panelClosing = openPanel?.closing ?? false;
  const fontsPanelActive = activePanel === "fonts" && !panelClosing;
  const stylePanelActive = activePanel === "style" && !panelClosing;

  return (
    <div className="resume-dev-tools" data-resume-dev-tools="">
      {openPanel ? (
        <section
          key={openPanel.panel}
          id={panelId}
          className={`resume-dev-style-panel${
            openPanel.panel === "fonts" ? " resume-dev-font-panel" : ""
          }${openPanel.closing ? " is-closing" : ""}`}
          aria-label={openPanel.panel === "fonts" ? "字体与字号设置" : "版式与间距滑块"}
          onKeyDown={(event) => {
            if (event.key === "Escape") closePanelView();
          }}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) finishPanelClose();
          }}
        >
          <header className="resume-dev-style-head">
            <div>
              <p className="resume-dev-style-title">
                {openPanel.panel === "fonts" ? (
                  <Type aria-hidden="true" />
                ) : (
                  <SlidersHorizontal aria-hidden="true" />
                )}
                {openPanel.panel === "fonts" ? "字体与字号" : "版式与间距"}
              </p>
              <p className="resume-dev-style-status" role="status" aria-live="polite">
                {statusText}
              </p>
            </div>
            <div className="resume-dev-style-actions">
              <button
                type="button"
                className="resume-dev-style-button is-primary"
                onClick={() => void saveCurrent()}
                disabled={!canSave}
                title="保存到 content/resume.yaml"
              >
                <Save aria-hidden="true" />
                {saveState === "reencrypting"
                  ? "加密中…"
                  : saveState === "saving"
                    ? "保存中…"
                    : "保存"}
              </button>
              <button
                type="button"
                className="resume-dev-style-button"
                onClick={openPanel.panel === "fonts" ? resetFonts : resetStyle}
                disabled={controlsDisabled}
                title={
                  openPanel.panel === "fonts"
                    ? "恢复默认中英文字体与全部字号"
                    : "恢复默认页面宽度与行高"
                }
              >
                <RotateCcw aria-hidden="true" />
                默认
              </button>
              <button
                type="button"
                className="resume-dev-style-icon-button"
                onClick={closePanelView}
                aria-label={openPanel.panel === "fonts" ? "关闭字体字号" : "关闭间距滑块"}
                title="关闭"
              >
                <X aria-hidden="true" />
              </button>
            </div>
          </header>
          {errorMessage ? (
            <div className="resume-dev-style-error" role="alert">
              <span>{errorMessage}</span>
              {sourceHasError ? (
                <button
                  type="button"
                  className="resume-dev-style-button"
                  onClick={() => void loadSource()}
                >
                  <RefreshCw aria-hidden="true" />
                  重新载入
                </button>
              ) : null}
            </div>
          ) : null}
          {openPanel.panel === "fonts" ? (
            <ResumeFontControls
              style={style}
              disabled={controlsDisabled}
              onChangeFontFamily={updateFontFamily}
              onChangeFontSize={updateFontSize}
            />
          ) : (
            <ResumeStyleSliders
              style={style}
              disabled={controlsDisabled}
              onChangePageWidth={updatePageWidth}
              onChangeLineHeight={updateLineHeight}
              onChangeEntryInfo={updateEntryInfo}
            />
          )}
          <p className="resume-dev-style-note">
            {openPanel.panel === "fonts"
              ? "仅开发环境 · 修改先实时预览 · 点击保存后写入并重新加密 · A4 保持紧凑"
              : "仅开发环境 · 点击保存后写入并重新加密 · A4 保持紧凑"}
          </p>
        </section>
      ) : null}
      <div className="resume-dev-dock">
        <button
          type="button"
          className={`resume-dev-fab${yamlEditorOpen ? " is-active" : ""}`}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            openYamlEditor();
          }}
          disabled={busy}
          aria-haspopup="dialog"
          aria-expanded={yamlEditorOpen}
          title="在弹窗中编辑 content/resume.yaml"
        >
          <FileCode2 aria-hidden="true" />
          <span>编辑 YAML</span>
        </button>
        <button
          type="button"
          className={`resume-dev-fab${fontsPanelActive ? " is-active" : ""}`}
          onClick={() => togglePanel("fonts")}
          aria-expanded={fontsPanelActive}
          aria-controls={activePanel === "fonts" ? panelId : undefined}
          title="调整中英文字体与各项字号"
        >
          <Type aria-hidden="true" />
          <span>字体字号</span>
        </button>
        <button
          type="button"
          className={`resume-dev-fab${stylePanelActive ? " is-active" : ""}`}
          onClick={() => togglePanel("style")}
          aria-expanded={stylePanelActive}
          aria-controls={activePanel === "style" ? panelId : undefined}
          title="调整页面宽度与行间距"
        >
          <SlidersHorizontal aria-hidden="true" />
          <span>间距滑块</span>
        </button>
      </div>
      {yamlEditorOpen ? (
        <ResumeEditor
          mode="modal"
          initialFile="resume"
          side={yamlEditorSide}
          onSideChange={onYamlEditorSideChange}
          onClose={handleYamlEditorClose}
          onClosing={() => onYamlEditorOpenChange(false)}
          onFocusPathChange={onPreviewFocusChange}
          onSaved={handleEditorSaved}
          onDraftChange={onPreviewDataChange}
        />
      ) : null}
    </div>
  );
}

function describeDevStatus(sourceStatus: SourceStatus, saveState: SaveState) {
  if (sourceStatus === "loading") return "读取 content/resume.yaml…";
  if (sourceStatus === "error") return "配置读取失败";
  if (saveState === "dirty") return "有未保存修改，点击保存写入 content/resume.yaml";
  if (saveState === "saving") return "保存中…";
  if (saveState === "reencrypting") return "正在重新加密…";
  if (saveState === "saved") return "已写入 content/resume.yaml";
  if (saveState === "error") return "保存未完成";
  return "调整后点击保存写入 content/resume.yaml";
}

function readDevResumeSnapshot(value: unknown): {
  yaml: string;
  revision: string;
  style: ResumeNextStyle;
} | null {
  const record = readObject(value);
  if (!record || typeof record.yaml !== "string" || typeof record.revision !== "string") {
    return null;
  }
  const nextData = readObject(record.nextData);
  if (!nextData) return null;
  return {
    yaml: record.yaml,
    revision: record.revision,
    style: normalizeResumeStyle(nextData.style),
  };
}

function readResumeArtifact(value: unknown): ResumeArtifact | null {
  const record = readObject(value);
  if (!record) return null;
  const candidate = readObject(record.artifact) ?? record;
  if (
    typeof candidate.artifactId !== "string" ||
    typeof candidate.buildId !== "string" ||
    typeof candidate.ciphertextUrl !== "string"
  ) {
    return null;
  }
  return {
    artifactId: candidate.artifactId,
    buildId: candidate.buildId,
    ciphertextUrl: candidate.ciphertextUrl,
  };
}

async function waitForResumeArtifact(
  beforeBuildId: string,
  token: number,
  tokenRef: { current: number },
): Promise<ResumeArtifact | null> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await new Promise((resolve) => window.setTimeout(resolve, 400));
    if (token !== tokenRef.current) return null;
    try {
      const response = await fetch("/api/dev-resume/?file=resume", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!response.ok) continue;
      const artifact = readResumeArtifact(await response.json());
      if (artifact && artifact.buildId !== beforeBuildId) return artifact;
    } catch {
      // The watcher can briefly hold the manifest while rewriting it.
    }
  }
  return null;
}

function readObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readRevision(value: unknown) {
  const record = readObject(value);
  return typeof record?.revision === "string" ? record.revision : null;
}

function readErrorMessage(value: unknown) {
  const record = readObject(value);
  return typeof record?.error === "string" ? record.error : null;
}
