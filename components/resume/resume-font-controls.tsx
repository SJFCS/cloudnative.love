"use client";

import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Minus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import {
  type FocusEvent as ReactFocusEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { readResumeFontCache, writeResumeFontCache } from "@/lib/resume-font-cache.mjs";
import { readResumeFontExclusions, writeResumeFontExclusions } from "@/lib/resume-font-exclusions";
import {
  filterResumeFontOptionsByPdfSafety,
  type ResumeFontInspection,
} from "@/lib/resume-font-inspection.mjs";
import {
  buildResumeFontStack,
  createResumeFontOption,
  RESUME_FONT_CATEGORY_OPTIONS,
  RESUME_FONT_KEYS,
  RESUME_FONT_PRESETS,
  RESUME_FONT_SCRIPT_OPTIONS,
  RESUME_STYLE_LIMITS,
  type ResumeFontCategory,
  type ResumeFontFamilyStyle,
  type ResumeFontOption,
  type ResumeFontScript,
  type ResumeFontSizeStyle,
  type ResumeNextStyle,
} from "@/lib/resume-style.mjs";
import {
  describeLocalFontError,
  getLocalFontsPermissionState,
  inspectInstalledFontFamily,
  type LocalFontData,
  loadInstalledResumeFonts,
  supportsLocalFonts,
} from "./resume-local-fonts";
import { StyleRange } from "./resume-style-sliders";

type FontSizeKey = keyof ResumeFontSizeStyle;
type FontTarget = keyof ResumeFontFamilyStyle;
type FontSourceFilter = "installed" | "preset" | "all";
type FontCategoryFilter = "all" | ResumeFontCategory;
type FontScriptFilter = "all" | ResumeFontScript;
type FontPdfFilter = "all" | "safe";
type InstalledFontsStatus = "idle" | "loading" | "loaded" | "unsupported" | "error";
type ExcludedFamiliesState = Readonly<Record<FontTarget, ReadonlySet<string>>>;

const FONT_PAGE_SIZE = 60;
const FONT_INSPECTION_BATCH_SIZE = 24;
const COPY_FEEDBACK_DURATION_MS = 1800;
function getFontFamilyKey(family: string) {
  return family.toLocaleLowerCase();
}
function readStoredExcludedFamilies(): ExcludedFamiliesState {
  const stored = readResumeFontExclusions();
  return {
    zh: new Set(stored.zh),
    en: new Set(stored.en),
  };
}
function sanitizeCopyCell(value: string) {
  return value.replace(/[\t\r\n]+/g, " ").trim();
}
async function writeClipboardText(text: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // Fall back to execCommand below when clipboard permission is unavailable.
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    if (!document.execCommand("copy")) throw new Error("Copy command failed");
  } finally {
    textarea.remove();
  }
}
const FONT_SCRIPT_FILTERS: ReadonlyArray<{ id: FontScriptFilter; label: string }> = [
  { id: "all", label: "全部" },
  ...RESUME_FONT_SCRIPT_OPTIONS.filter(
    (option): option is { id: ResumeFontScript; label: string } => option.id !== "all",
  ),
];
const FONT_CATEGORY_FILTERS: ReadonlyArray<{ id: FontCategoryFilter; label: string }> = [
  { id: "all", label: "全部" },
  ...RESUME_FONT_CATEGORY_OPTIONS,
];

interface FontSizeGroup {
  title: string;
  description: string;
  items: ReadonlyArray<{ key: FontSizeKey; label: string; hint: string }>;
}

const FONT_SIZE_GROUPS: ReadonlyArray<FontSizeGroup> = [
  {
    title: "标题与条目",
    description: "姓名与标题层级",
    items: [
      { key: "name", label: "姓名", hint: "简历顶部的姓名主标题" },
      { key: "sectionTitle", label: "栏目标题", hint: "教育背景、专业技能、工作经历等栏目标题" },
      { key: "entryTitle", label: "条目标题", hint: "学校、公司、项目等条目标题" },
      { key: "entrySubtitle", label: "条目副标题", hint: "专业、职位、角色等条目标题附属信息" },
      { key: "entryDate", label: "条目日期", hint: "经历、项目等条目的起止时间" },
    ],
  },
  {
    title: "正文与列表",
    description: "正文、说明与列表",
    items: [
      { key: "body", label: "条目正文", hint: "条目标题下方的描述段落" },
      { key: "description", label: "说明文字", hint: "章节说明、个人简介、页脚说明与空状态文案" },
      { key: "list", label: "列表内容", hint: "技能、成果与经历列表项" },
      { key: "closing", label: "结尾文字", hint: "简历末尾的致谢文字" },
    ],
  },
  {
    title: "辅助信息",
    description: "顶部信息",
    items: [
      { key: "meta", label: "顶部信息", hint: "年龄、电话、邮箱、GitHub、博客等顶部辅助信息" },
    ],
  },
];

const FONT_SIZE_ITEMS = FONT_SIZE_GROUPS.flatMap((group) => group.items);

const FONT_SIZE_SELECTORS: Record<FontSizeKey, string> = {
  name: ".resume-next-name, .resume-name",
  meta: ".resume-next-meta",
  sectionTitle:
    ".resume-history-title, .resume-wall-title, .resume-empty-title, .resume-next-empty-title, .resume-role",
  entryTitle: ".resume-entry-title",
  entrySubtitle: ".resume-entry-subtitle",
  entryDate: ".resume-entry-date",
  body: ".resume-entry-description",
  description:
    ".resume-history-description, .resume-intro, .resume-wall-description, .resume-footer-note, .resume-empty-copy, .resume-next-empty-copy p:not(.resume-next-empty-title)",
  list: ".resume-highlights li:not(.resume-bullet-group), .resume-bullet-label",
  closing: ".resume-next-closing",
};

export function ResumeFontControls({
  style,
  disabled = false,
  onChangeFontFamily,
  onChangeFontSize,
}: {
  style: ResumeNextStyle;
  disabled?: boolean;
  onChangeFontFamily: (key: keyof ResumeFontFamilyStyle, value: string) => void;
  onChangeFontSize: (key: FontSizeKey, value: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fontListRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  const hasLoadedInstalledFontsRef = useRef(false);
  const fontLoadVersionRef = useRef(0);
  const fontFacesRef = useRef<Map<string, LocalFontData[]>>(new Map());
  const fontInspectionCacheRef = useRef<Map<string, Promise<ResumeFontInspection>>>(new Map());
  const copyFeedbackTimerRef = useRef<number | null>(null);
  const hasInstalledFontDataRef = useRef(false);
  const [activeFocus, setActiveFocus] = useState<FontSizeKey | null>(null);
  const [target, setTarget] = useState<FontTarget>("zh");
  const [installedFonts, setInstalledFonts] = useState<ReadonlyArray<ResumeFontOption>>([]);
  const [installedFamilyKeys, setInstalledFamilyKeys] = useState<ReadonlySet<string>>(new Set());
  const [fontInspections, setFontInspections] = useState<ReadonlyMap<string, ResumeFontInspection>>(
    new Map(),
  );
  const [installedStatus, setInstalledStatus] = useState<InstalledFontsStatus>("idle");
  const [installedError, setInstalledError] = useState("");
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<FontSourceFilter>("preset");
  const [scriptFilter, setScriptFilter] = useState<FontScriptFilter>("zh");
  const [categoryFilter, setCategoryFilter] = useState<FontCategoryFilter>("all");
  const [pdfFilter, setPdfFilter] = useState<FontPdfFilter>("safe");
  const [visibleLimit, setVisibleLimit] = useState(FONT_PAGE_SIZE);
  const [copyFeedback, setCopyFeedback] = useState<"idle" | "copied" | "error">("idle");
  const [excludedFamilies, setExcludedFamilies] = useState<ExcludedFamiliesState>(() => ({
    zh: new Set(),
    en: new Set(),
  }));
  const [storageHydrated, setStorageHydrated] = useState(false);
  const [restoredFromCache, setRestoredFromCache] = useState(false);
  const activeItem = activeFocus
    ? (FONT_SIZE_ITEMS.find((item) => item.key === activeFocus) ?? null)
    : null;

  const refreshInstalledFonts = useCallback(async () => {
    if (!supportsLocalFonts()) {
      setInstalledStatus("unsupported");
      return;
    }
    setInstalledStatus("loading");
    setInstalledError("");
    try {
      const loaded = await loadInstalledResumeFonts();
      if (!mountedRef.current) return;
      const isFirstLoad = !hasLoadedInstalledFontsRef.current;
      hasLoadedInstalledFontsRef.current = true;
      hasInstalledFontDataRef.current = true;
      fontLoadVersionRef.current += 1;
      fontFacesRef.current = loaded.facesByFamily;
      fontInspectionCacheRef.current.clear();
      setFontInspections(new Map());
      setInstalledFamilyKeys(new Set(loaded.facesByFamily.keys()));
      setInstalledFonts(loaded.options);
      setInstalledStatus("loaded");
      setRestoredFromCache(false);
      setSourceFilter((current) => {
        if (loaded.options.length === 0) return "preset";
        return isFirstLoad ? "installed" : current;
      });
      setVisibleLimit(FONT_PAGE_SIZE);
    } catch (error) {
      if (!mountedRef.current) return;
      setInstalledError(describeLocalFontError(error));
      if (!hasInstalledFontDataRef.current) setInstalledStatus("error");
      else setInstalledStatus("loaded");
    }
  }, []);

  const getFontInspection = useCallback((family: string) => {
    const key = getFontFamilyKey(family);
    const faces = fontFacesRef.current.get(key);
    if (!faces || faces.length === 0) return null;
    let pending = fontInspectionCacheRef.current.get(key);
    if (!pending) {
      pending = inspectInstalledFontFamily(family, faces);
      fontInspectionCacheRef.current.set(key, pending);
    }
    return pending;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyFeedbackTimerRef.current !== null) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setExcludedFamilies(readStoredExcludedFamilies());
    const cached = readResumeFontCache();
    if (cached && cached.families.length > 0) {
      const cachedOptions = cached.families
        .map((family) => createResumeFontOption(family, "installed"))
        .filter((option): option is ResumeFontOption => option !== null);
      if (cachedOptions.length > 0) {
        hasLoadedInstalledFontsRef.current = true;
        hasInstalledFontDataRef.current = true;
        setInstalledFonts(cachedOptions);
        setInstalledFamilyKeys(
          new Set(cachedOptions.map((option) => getFontFamilyKey(option.family))),
        );
        setFontInspections(cached.inspections);
        setInstalledStatus("loaded");
        setRestoredFromCache(true);
        setSourceFilter("installed");
      }
    }
    setStorageHydrated(true);
  }, []);

  useEffect(() => {
    if (!storageHydrated) return;
    writeResumeFontExclusions({
      zh: [...excludedFamilies.zh],
      en: [...excludedFamilies.en],
    });
  }, [excludedFamilies, storageHydrated]);

  useEffect(() => {
    if (installedStatus !== "loaded" || installedFonts.length === 0) return;
    const loadVersion = fontLoadVersionRef.current;
    let cancelled = false;
    async function inspectAllFonts() {
      for (let index = 0; index < installedFonts.length; index += FONT_INSPECTION_BATCH_SIZE) {
        if (cancelled) return;
        const batch = installedFonts.slice(index, index + FONT_INSPECTION_BATCH_SIZE);
        const results = await Promise.all(batch.map((option) => getFontInspection(option.family)));
        if (cancelled || !mountedRef.current || loadVersion !== fontLoadVersionRef.current) {
          return;
        }
        setFontInspections((current) => {
          let changed = false;
          const next = new Map(current);
          for (const result of results) {
            if (!result) continue;
            const key = getFontFamilyKey(result.family);
            if (next.has(key)) continue;
            next.set(key, result);
            changed = true;
          }
          return changed ? next : current;
        });
      }
    }
    void inspectAllFonts();
    return () => {
      cancelled = true;
    };
  }, [getFontInspection, installedFonts, installedStatus]);

  useEffect(() => {
    if (!supportsLocalFonts()) {
      setInstalledStatus("unsupported");
      return;
    }
    let cancelled = false;
    void getLocalFontsPermissionState().then((state) => {
      if (cancelled) return;
      if (state === "unsupported") setInstalledStatus("unsupported");
      else if (state === "granted") void refreshInstalledFonts();
      else if (state === "denied") {
        setInstalledError("未获得读取本地字体权限；请在浏览器网站设置中允许后重试。");
        if (!hasInstalledFontDataRef.current) setInstalledStatus("error");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [refreshInstalledFonts]);

  const currentFamily = style.fontFamily[target];
  const currentOption = useMemo(
    () => createResumeFontOption(currentFamily, "current"),
    [currentFamily],
  );
  const presetOptions = useMemo(
    () =>
      RESUME_FONT_PRESETS[target]
        .map((family) => createResumeFontOption(family, "preset"))
        .filter((option): option is ResumeFontOption => option !== null),
    [target],
  );
  const availableOptions = useMemo(() => {
    if (sourceFilter === "preset") return presetOptions;
    if (sourceFilter === "installed") return installedFonts;
    const merged = new Map<string, ResumeFontOption>();
    for (const option of installedFonts) {
      merged.set(option.family.toLocaleLowerCase(), option);
    }
    for (const option of presetOptions) {
      const key = option.family.toLocaleLowerCase();
      if (!merged.has(key)) merged.set(key, option);
    }
    return [...merged.values()];
  }, [installedFonts, presetOptions, sourceFilter]);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const baseFilteredOptions = useMemo(() => {
    const filtered = availableOptions.filter((option) => {
      if (categoryFilter !== "all" && option.category !== categoryFilter) return false;
      if (scriptFilter !== "all" && option.script !== scriptFilter) return false;
      if (normalizedQuery && !option.family.toLocaleLowerCase().includes(normalizedQuery)) {
        return false;
      }
      return true;
    });
    if (
      currentOption &&
      !availableOptions.some(
        (option) => option.family.toLocaleLowerCase() === currentOption.family.toLocaleLowerCase(),
      )
    ) {
      filtered.unshift(currentOption);
    }
    return filtered;
  }, [availableOptions, categoryFilter, currentOption, normalizedQuery, scriptFilter]);
  const pdfFilteredOptions = useMemo(() => {
    if (pdfFilter === "all") return baseFilteredOptions;
    return filterResumeFontOptionsByPdfSafety(baseFilteredOptions, fontInspections);
  }, [baseFilteredOptions, fontInspections, pdfFilter]);
  const excludedTargetKeys = excludedFamilies[target];
  const filteredOptions = useMemo(
    () =>
      pdfFilteredOptions.filter(
        (option) => !excludedTargetKeys.has(getFontFamilyKey(option.family)),
      ),
    [excludedTargetKeys, pdfFilteredOptions],
  );
  const visibleOptions = useMemo(
    () => filteredOptions.slice(0, visibleLimit),
    [filteredOptions, visibleLimit],
  );
  const hiddenCount = filteredOptions.length - visibleOptions.length;
  const pendingInspectionCount = Math.max(0, installedFonts.length - fontInspections.size);
  const inspectedRiskCount = useMemo(() => {
    let count = 0;
    for (const option of installedFonts) {
      const inspection = fontInspections.get(getFontFamilyKey(option.family));
      if (inspection && !inspection.safeForPdf) count += 1;
    }
    return count;
  }, [fontInspections, installedFonts]);
  const hiddenByPdfRiskCount = baseFilteredOptions.length - pdfFilteredOptions.length;
  const excludedFilteredCount = pdfFilteredOptions.length - filteredOptions.length;
  const isInspectingPdf = installedStatus === "loaded" && pendingInspectionCount > 0;
  const loadButtonLabel =
    installedStatus === "loading"
      ? "读取中…"
      : installedStatus === "loaded"
        ? "重新加载已安装字体"
        : installedStatus === "error"
          ? "重试加载已安装字体"
          : "加载已安装字体";
  const loadStatusText =
    installedStatus === "unsupported"
      ? "当前浏览器不支持读取已安装字体，请使用 Chrome / Edge 103+"
      : installedStatus === "loading"
        ? "正在读取本机已安装字体…"
        : installedStatus === "loaded"
          ? installedError
            ? `使用已缓存字体 ${installedFonts.length} 个 · ${installedError}`
            : restoredFromCache && installedFonts.length > 0
              ? `已从浏览器缓存恢复 ${installedFonts.length} 个字体族 · 重新加载可刷新`
              : installedFonts.length === 0
                ? "已加载 0 个字体族"
                : pendingInspectionCount > 0
                  ? `已加载 ${installedFonts.length} 个字体族 · 正在预检 PDF ${fontInspections.size}/${installedFonts.length}`
                  : pdfFilter === "safe" && inspectedRiskCount > 0
                    ? `已加载 ${installedFonts.length} 个字体族 · 已隐藏 ${inspectedRiskCount} 个 Type 3 风险字体`
                    : pdfFilter === "all" && inspectedRiskCount > 0
                      ? `已加载 ${installedFonts.length} 个字体族 · PDF 预检完成（${inspectedRiskCount} 个风险字体已显示）`
                      : `已加载 ${installedFonts.length} 个字体族 · PDF 预检完成`
          : installedStatus === "error"
            ? installedError
            : "读取本机字体，逐项列出具体字体名";
  const currentTargetKey = getFontFamilyKey(currentFamily);
  const currentInspection = fontInspections.get(currentTargetKey);
  const currentNotInstalled =
    installedStatus === "loaded" && !installedFamilyKeys.has(currentTargetKey);
  const canStepFonts = filteredOptions.some(
    (option) => getFontFamilyKey(option.family) !== currentTargetKey,
  );
  const currentFilteredIndex = filteredOptions.findIndex(
    (option) => getFontFamilyKey(option.family) === currentTargetKey,
  );

  useEffect(() => {
    if (!storageHydrated || installedStatus !== "loaded" || isInspectingPdf) return;
    const timer = window.setTimeout(() => {
      writeResumeFontCache({
        families: installedFonts.map((option) => option.family),
        inspections: fontInspections,
      });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [fontInspections, installedFonts, installedStatus, isInspectingPdf, storageHydrated]);

  function selectTarget(nextTarget: FontTarget) {
    if (nextTarget === target) return;
    setTarget(nextTarget);
    setQuery("");
    setCategoryFilter("all");
    setScriptFilter(nextTarget === "zh" ? "zh" : "en");
    setVisibleLimit(FONT_PAGE_SIZE);
  }

  function clearFilters() {
    setQuery("");
    setCategoryFilter("all");
    setScriptFilter("all");
    setVisibleLimit(FONT_PAGE_SIZE);
  }

  async function copyFontNames() {
    if (filteredOptions.length === 0) return;
    const text = filteredOptions.map((option) => sanitizeCopyCell(option.family)).join("\n");
    try {
      await writeClipboardText(text);
      setCopyFeedback("copied");
    } catch {
      setCopyFeedback("error");
    }
    if (copyFeedbackTimerRef.current !== null) {
      window.clearTimeout(copyFeedbackTimerRef.current);
    }
    copyFeedbackTimerRef.current = window.setTimeout(() => {
      copyFeedbackTimerRef.current = null;
      setCopyFeedback("idle");
    }, COPY_FEEDBACK_DURATION_MS);
  }

  useEffect(() => {
    const root = containerRef.current?.closest<HTMLElement>(".resume-root");
    if (!root) return;
    if (!activeFocus) {
      root.removeAttribute("data-font-focus");
      return;
    }

    root.setAttribute("data-font-focus", activeFocus);
    let cancelled = false;
    const frame = window.requestAnimationFrame(() => {
      if (!cancelled) revealFontTarget(root, activeFocus);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      root.removeAttribute("data-font-focus");
    };
  }, [activeFocus]);

  useEffect(() => {
    const list = fontListRef.current;
    if (!list) return;
    const selectedIndex = filteredOptions.findIndex(
      (option) => getFontFamilyKey(option.family) === currentTargetKey,
    );
    if (selectedIndex < 0 || selectedIndex >= visibleLimit) return;
    const selected = list.querySelector<HTMLElement>(".resume-dev-font-option.is-selected");
    if (!selected) return;
    const listRect = list.getBoundingClientRect();
    if (listRect.height === 0) return;
    const selectedRect = selected.getBoundingClientRect();
    if (selectedRect.top < listRect.top) {
      list.scrollTop -= listRect.top - selectedRect.top + 4;
    } else if (selectedRect.bottom > listRect.bottom) {
      list.scrollTop += selectedRect.bottom - listRect.bottom + 4;
    }
  }, [currentTargetKey, filteredOptions, visibleLimit]);

  function stepFont(direction: -1 | 1) {
    if (disabled || filteredOptions.length === 0) return;
    const currentIndex = filteredOptions.findIndex(
      (option) => getFontFamilyKey(option.family) === currentTargetKey,
    );
    const nextIndex =
      currentIndex === -1
        ? direction > 0
          ? 0
          : filteredOptions.length - 1
        : (currentIndex + direction + filteredOptions.length) % filteredOptions.length;
    const nextOption = filteredOptions[nextIndex];
    if (!nextOption) return;
    if (nextIndex >= visibleLimit) {
      setVisibleLimit(nextIndex + 1);
    }
    onChangeFontFamily(target, nextOption.family);
  }

  function excludeCurrentFont() {
    if (disabled || currentFilteredIndex < 0) return;
    const remaining = filteredOptions.filter(
      (option) => getFontFamilyKey(option.family) !== currentTargetKey,
    );
    setExcludedFamilies((current) => {
      const next = new Set(current[target]);
      next.add(currentTargetKey);
      return { ...current, [target]: next };
    });
    if (remaining.length === 0) return;
    const nextIndex = currentFilteredIndex % remaining.length;
    const nextOption = remaining[nextIndex];
    if (!nextOption) return;
    if (nextIndex >= visibleLimit) {
      setVisibleLimit(nextIndex + 1);
    }
    onChangeFontFamily(target, nextOption.family);
  }

  function restoreExcludedFonts() {
    if (disabled || excludedTargetKeys.size === 0) return;
    setExcludedFamilies((current) => ({ ...current, [target]: new Set() }));
  }

  function handleSliderBlur(event: ReactFocusEvent<HTMLInputElement>) {
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && containerRef.current?.contains(nextTarget)) return;
    setActiveFocus(null);
  }

  return (
    <div ref={containerRef} className="resume-dev-font-controls">
      <p
        className={`resume-style-slider-legend${activeItem ? " is-active" : ""}`}
        role="status"
        aria-live="polite"
      >
        <span className="resume-style-slider-legend-dot" aria-hidden="true" />
        <span>
          {activeItem && activeFocus
            ? `正在标记：${activeItem.label}（${activeItem.hint}）· 当前 ${style.fontSize[activeFocus]}px`
            : "调节字号时，简历中对应文字会高亮标记"}
        </span>
      </p>

      <section className="resume-dev-font-section" aria-label="中英文字体">
        <div className="resume-dev-font-section-head">
          <h3>中英文字体</h3>
          <span>具体字体 + 固定系统兜底</span>
        </div>
        <fieldset className="resume-dev-font-targets" aria-label="选择字体语言">
          {RESUME_FONT_KEYS.map((key) => {
            const active = key === target;
            const option = createResumeFontOption(style.fontFamily[key], "current");
            const familyKey = getFontFamilyKey(style.fontFamily[key]);
            const inspection = fontInspections.get(familyKey);
            const notInstalled =
              installedStatus === "loaded" && !installedFamilyKeys.has(familyKey);
            return (
              <button
                key={key}
                type="button"
                className={`resume-dev-font-target${active ? " is-active" : ""}`}
                aria-pressed={active}
                onClick={() => selectTarget(key)}
                disabled={disabled}
              >
                <span className="resume-dev-font-target-label">
                  {key === "zh" ? "中文字体" : "英文字体"}
                </span>
                <span
                  className="resume-dev-font-target-name"
                  style={{ fontFamily: buildResumeFontStack(style.fontFamily[key]) }}
                >
                  {style.fontFamily[key]}
                </span>
                <span className="resume-dev-font-target-meta">
                  {option ? `${option.categoryLabel} · 兜底 ${option.fallback}` : "固定系统兜底"}
                  {notInstalled ? " · 未安装" : ""}
                  {inspection ? ` · ${inspection.badge}` : ""}
                </span>
              </button>
            );
          })}
        </fieldset>
        {currentInspection && !currentInspection.safeForPdf ? (
          <p className="resume-dev-font-current-note is-risk" role="status" aria-live="polite">
            <strong>
              {target === "zh" ? "中文字体" : "英文字体"}：{currentInspection.badge}（
              {currentInspection.riskTags.join(" / ")}）
            </strong>
            <span>{currentInspection.summary}</span>
          </p>
        ) : currentNotInstalled ? (
          <p className="resume-dev-font-current-note" role="status" aria-live="polite">
            <strong>{target === "zh" ? "中文字体" : "英文字体"}：未在本机安装</strong>
            <span>导出时会回退到系统字体，无法提前预判 Type 3 风险。</span>
          </p>
        ) : null}
        <div className="resume-dev-font-toolbar">
          <button
            type="button"
            className="resume-dev-font-load"
            onClick={() => void refreshInstalledFonts()}
            disabled={
              disabled || installedStatus === "loading" || installedStatus === "unsupported"
            }
          >
            {installedStatus === "loaded" ? (
              <RefreshCw aria-hidden="true" />
            ) : (
              <Download aria-hidden="true" />
            )}
            {loadButtonLabel}
          </button>
          <span
            className={`resume-dev-font-load-status${
              installedStatus === "error" ? " is-error" : ""
            }`}
            role="status"
            aria-live="polite"
          >
            {loadStatusText}
          </span>
        </div>
        <div className="resume-dev-font-filters">
          <div className="resume-dev-font-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.currentTarget.value);
                setVisibleLimit(FONT_PAGE_SIZE);
              }}
              placeholder="搜索字体名称"
              aria-label="搜索字体名称"
              disabled={disabled}
            />
            {query ? (
              <button
                type="button"
                className="resume-dev-font-search-clear"
                onClick={() => {
                  setQuery("");
                  setVisibleLimit(FONT_PAGE_SIZE);
                }}
                aria-label="清空字体搜索"
                disabled={disabled}
              >
                <X aria-hidden="true" />
              </button>
            ) : null}
          </div>
          {installedStatus === "loaded" ? (
            <div className="resume-dev-font-filter-row">
              <span className="resume-dev-font-filter-label">来源</span>
              <div className="resume-dev-font-filter-chips">
                {(
                  [
                    { id: "installed", label: `已安装 ${installedFonts.length}` },
                    { id: "preset", label: "内置" },
                    { id: "all", label: "全部" },
                  ] as ReadonlyArray<{ id: FontSourceFilter; label: string }>
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={`resume-dev-font-chip${
                      sourceFilter === option.id ? " is-active" : ""
                    }`}
                    aria-pressed={sourceFilter === option.id}
                    onClick={() => {
                      setSourceFilter(option.id);
                      setVisibleLimit(FONT_PAGE_SIZE);
                    }}
                    disabled={
                      disabled || (option.id === "installed" && installedFonts.length === 0)
                    }
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="resume-dev-font-filter-row">
            <span className="resume-dev-font-filter-label">语种</span>
            <div className="resume-dev-font-filter-chips">
              {FONT_SCRIPT_FILTERS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`resume-dev-font-chip${
                    scriptFilter === option.id ? " is-active" : ""
                  }`}
                  aria-pressed={scriptFilter === option.id}
                  onClick={() => {
                    setScriptFilter(option.id);
                    setVisibleLimit(FONT_PAGE_SIZE);
                  }}
                  disabled={disabled}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <div className="resume-dev-font-filter-row">
            <span
              className="resume-dev-font-filter-label"
              title="标题/展示类按 display、stencil、decorative、Impact、Copperplate、Baoli、报隶、隶变、魏碑等名称关键词推断，并非 OpenType 元数据"
            >
              分类
            </span>
            <div className="resume-dev-font-filter-chips">
              {FONT_CATEGORY_FILTERS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`resume-dev-font-chip${
                    categoryFilter === option.id ? " is-active" : ""
                  }`}
                  aria-pressed={categoryFilter === option.id}
                  onClick={() => {
                    setCategoryFilter(option.id);
                    setVisibleLimit(FONT_PAGE_SIZE);
                  }}
                  disabled={disabled}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          {installedStatus === "loaded" ? (
            <div className="resume-dev-font-filter-row">
              <span
                className="resume-dev-font-filter-label"
                title="默认隐藏预检发现 CFF、可变字体、无真实粗体或位图风险的已安装字体；未安装的内置字体无法预检"
              >
                PDF
              </span>
              <div className="resume-dev-font-filter-chips">
                {(
                  [
                    { id: "all", label: "显示全部" },
                    { id: "safe", label: "隐藏 Type 3 风险" },
                  ] as ReadonlyArray<{ id: FontPdfFilter; label: string }>
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={`resume-dev-font-chip${pdfFilter === option.id ? " is-active" : ""}`}
                    aria-pressed={pdfFilter === option.id}
                    onClick={() => {
                      setPdfFilter(option.id);
                      setVisibleLimit(FONT_PAGE_SIZE);
                    }}
                    disabled={disabled}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <p className="resume-dev-font-note">
            分类按字体名称规则推断；“Type 3
            风险”按轮廓、可变轴与粗体字重预检，默认隐藏已安装字体中的风险项。
          </p>
        </div>
        <div className="resume-dev-font-result">
          <div className="resume-dev-font-result-main">
            <span className="resume-dev-font-result-count" role="status" aria-live="polite">
              {copyFeedback === "copied"
                ? `已复制 ${filteredOptions.length} 个字体名`
                : copyFeedback === "error"
                  ? "复制失败，请检查剪贴板权限"
                  : `匹配 ${filteredOptions.length} 个字体`}
            </span>
            <fieldset className="resume-dev-font-nav" aria-label="切换与排除字体">
              <button
                type="button"
                className="resume-dev-font-nav-button"
                onClick={() => stepFont(-1)}
                disabled={disabled || !canStepFonts}
                aria-label="切换到上一个字体"
                title="上一个字体"
              >
                <ChevronLeft aria-hidden="true" />
              </button>
              <button
                type="button"
                className="resume-dev-font-nav-button"
                onClick={() => stepFont(1)}
                disabled={disabled || !canStepFonts}
                aria-label="切换到下一个字体"
                title="下一个字体"
              >
                <ChevronRight aria-hidden="true" />
              </button>
              <button
                type="button"
                className="resume-dev-font-nav-button"
                onClick={excludeCurrentFont}
                disabled={disabled || currentFilteredIndex < 0}
                aria-label="将当前字体临时从列表排除"
                title="临时排除当前字体并切到下一个"
              >
                <Minus aria-hidden="true" />
              </button>
            </fieldset>
            {excludedTargetKeys.size > 0 ? (
              <button
                type="button"
                className="resume-dev-font-restore"
                onClick={restoreExcludedFonts}
                disabled={disabled}
                title={`恢复临时排除的 ${excludedTargetKeys.size} 个字体`}
              >
                已排除 {excludedTargetKeys.size} · 恢复
              </button>
            ) : null}
          </div>
          <div className="resume-dev-font-copy-actions">
            <button
              type="button"
              className="resume-dev-font-copy-button"
              onClick={() => void copyFontNames()}
              disabled={disabled || filteredOptions.length === 0}
              title="每行复制一个字体族名（已排除的字体不会复制）"
            >
              {copyFeedback === "copied" ? (
                <Check aria-hidden="true" />
              ) : (
                <Copy aria-hidden="true" />
              )}
              复制字体名
            </button>
          </div>
        </div>
        <div ref={fontListRef} className="resume-dev-font-list">
          {visibleOptions.map((option) => {
            const familyKey = getFontFamilyKey(option.family);
            const selected = familyKey === currentTargetKey;
            const inspection = fontInspections.get(familyKey);
            const notInstalled =
              installedStatus === "loaded" && !installedFamilyKeys.has(familyKey);
            const badge = inspection
              ? { kind: inspection.safeForPdf ? "ok" : "risk", label: inspection.badge }
              : notInstalled
                ? { kind: "muted", label: "未安装" }
                : null;
            const detail = inspection
              ? inspection.riskTags.join(" / ")
              : notInstalled
                ? "使用系统兜底"
                : "";
            return (
              <button
                key={option.family}
                type="button"
                className={`resume-dev-font-option${selected ? " is-selected" : ""}`}
                aria-pressed={selected}
                onClick={() => onChangeFontFamily(target, option.family)}
                disabled={disabled}
                title={`${option.family} → ${option.fallback}${inspection ? `\n${inspection.summary}` : ""}`}
              >
                <span className="resume-dev-font-option-main">
                  <span
                    className="resume-dev-font-option-preview"
                    style={{ fontFamily: buildResumeFontStack(option.family) }}
                  >
                    {option.family}
                  </span>
                  {badge ? (
                    <span className={`resume-dev-font-badge is-${badge.kind}`}>{badge.label}</span>
                  ) : null}
                  {selected ? <Check aria-hidden="true" /> : null}
                </span>
                <span className="resume-dev-font-option-meta">
                  {option.source === "current" ? "当前 · " : ""}
                  {option.categoryLabel} · {option.fallback}
                  {detail ? ` · ${detail}` : ""}
                </span>
              </button>
            );
          })}
          {visibleOptions.length === 0 ? (
            excludedFilteredCount > 0 ? (
              <p className="resume-dev-font-empty">
                当前条件下已临时排除 {excludedFilteredCount} 个字体，
                <button
                  type="button"
                  className="resume-dev-font-link"
                  onClick={restoreExcludedFonts}
                  disabled={disabled}
                >
                  恢复显示
                </button>
              </p>
            ) : pdfFilter === "safe" && baseFilteredOptions.length > 0 && isInspectingPdf ? (
              <p className="resume-dev-font-empty">
                正在预检 PDF 兼容性 {fontInspections.size}/{installedFonts.length}
                ，完成后会自动显示 PDF 友好字体
              </p>
            ) : pdfFilter === "safe" &&
              baseFilteredOptions.length > 0 &&
              hiddenByPdfRiskCount > 0 ? (
              <p className="resume-dev-font-empty">
                当前条件下没有 PDF 友好字体，已默认隐藏 {hiddenByPdfRiskCount} 个 Type 3 风险字体，
                <button
                  type="button"
                  className="resume-dev-font-link"
                  onClick={() => setPdfFilter("all")}
                  disabled={disabled}
                >
                  显示全部
                </button>
              </p>
            ) : (
              <p className="resume-dev-font-empty">
                没有匹配的字体，
                <button
                  type="button"
                  className="resume-dev-font-link"
                  onClick={clearFilters}
                  disabled={disabled}
                >
                  清除筛选
                </button>
              </p>
            )
          ) : null}
          {hiddenCount > 0 ? (
            <button
              type="button"
              className="resume-dev-font-more"
              onClick={() => setVisibleLimit((current) => current + FONT_PAGE_SIZE)}
              disabled={disabled}
            >
              显示更多（剩余 {hiddenCount} 个）
            </button>
          ) : null}
        </div>
        <div className="resume-dev-font-sample">
          <span className="resume-dev-font-sample-label">LIVE SAMPLE</span>
          <span className="resume-dev-font-sample-zh">计算机网络技术 · 专科</span>
          <span className="resume-dev-font-sample-en">Kubernetes · Spring Cloud</span>
        </div>
      </section>

      <section className="resume-dev-font-section" aria-label="字号">
        <div className="resume-dev-font-section-head">
          <h3>字号</h3>
          <span>10 项独立调节 · A4 保持紧凑</span>
        </div>
        <div className="resume-dev-font-groups">
          {FONT_SIZE_GROUPS.map((group) => (
            <div className="resume-dev-font-size-group" key={group.title}>
              <div className="resume-dev-font-size-group-head">
                <h4>{group.title}</h4>
                <span>{group.description}</span>
              </div>
              <div className="resume-dev-font-size-grid">
                {group.items.map((item) => (
                  <label
                    key={item.key}
                    className={`resume-style-slider${activeFocus === item.key ? " is-active" : ""}`}
                    title={`${item.hint}；A4 保持固定紧凑字号`}
                  >
                    <span className="resume-style-slider-head">
                      <span className="resume-style-slider-label">{item.label}</span>
                      <output className="resume-style-slider-value">
                        {style.fontSize[item.key]}px
                      </output>
                    </span>
                    <StyleRange
                      limits={RESUME_STYLE_LIMITS.fontSize[item.key]}
                      value={style.fontSize[item.key]}
                      disabled={disabled}
                      ariaLabel={`${item.label}字号`}
                      ariaValueText={`${style.fontSize[item.key]} 像素`}
                      onChange={(value) => {
                        setActiveFocus(item.key);
                        onChangeFontSize(item.key, value);
                      }}
                      onPointerActivate={() => setActiveFocus(item.key)}
                      onFocus={() => setActiveFocus(item.key)}
                      onBlur={handleSliderBlur}
                      onKeyDown={() => setActiveFocus(item.key)}
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function revealFontTarget(root: HTMLElement, key: FontSizeKey) {
  const elements = [...root.querySelectorAll<HTMLElement>(FONT_SIZE_SELECTORS[key])].filter(
    isVisiblyRendered,
  );
  if (elements.length === 0 || elements.some(isInsideViewport)) return;

  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  elements[0].scrollIntoView({
    behavior: reduceMotion ? "auto" : "smooth",
    block: "center",
    inline: "nearest",
  });
}

function isVisiblyRendered(element: HTMLElement) {
  if (element.closest('[aria-hidden="true"]')) return false;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function isInsideViewport(element: HTMLElement) {
  const toolbar = document.querySelector<HTMLElement>(".resume-toolbar");
  const topInset = Math.max(12, (toolbar?.getBoundingClientRect().bottom ?? 0) + 12);
  const rect = element.getBoundingClientRect();
  return (
    rect.bottom > topInset &&
    rect.top < window.innerHeight - 12 &&
    rect.right > 0 &&
    rect.left < window.innerWidth
  );
}
