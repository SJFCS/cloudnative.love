"use client";

import { useI18n } from "fumadocs-ui/contexts/i18n";
import Lenis from "lenis";
import {
  CheckIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  GaugeIcon,
  IdCardIcon,
  ImageIcon,
  PaletteIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SaveIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type BrandThemeSelection, brandThemes, isBrandThemeSelection } from "@/lib/brand-themes";
import { cn } from "@/lib/cn";
import { type DevThemeId, devThemes, isDevThemeId } from "@/lib/dev-themes";
import { normalizeGithubRepo } from "@/lib/github-repo";
import {
  applyScrollSettings,
  clampScrollValue,
  isScrollModeId,
  isScrollValueMode,
  isScrollValueValid,
  type ScrollModeId,
  scrollModes,
  scrollValueRanges,
} from "@/lib/smooth-scroll-settings";

type SaveState = "idle" | "saving" | "saved" | "error";
type GiscusLookupState = "idle" | "loading" | "success" | "error";

type DevConfigSettings = {
  theme: DevThemeId;
  brandTheme: BrandThemeSelection;
  scrollMode: ScrollModeId;
  scrollValue: number;
  giscusEnabled: boolean;
  giscusRepo: string;
  giscusRepoId: string;
  giscusCategoryId: string;
};

type DevConfigSnapshot = DevConfigSettings;

type GiscusGithubResult = {
  repo: string;
  repoId: string;
  categoryId: string;
};

type DevConfigPatch = Partial<
  Pick<
    DevConfigSettings,
    | "theme"
    | "brandTheme"
    | "scrollMode"
    | "scrollValue"
    | "giscusEnabled"
    | "giscusRepo"
    | "giscusRepoId"
    | "giscusCategoryId"
  >
>;

const animationRateRange = { min: 0.05, max: 2, step: 0.05, defaultValue: 0.1 } as const;

const devPanelCopyZh = {
  title: "开发调试",
  description: "切换站点主题、标题渐变、滚动模式、动画速度和评论区。",
  introNote: "这里只展示常用调试项，不是全部参数配置。完整参数请查看 content/config.yaml。",
  quickLinks: "快捷地址",
  ogDemo: "OG 图片预览",
  ogDemoDescription: "查看全部 OG 背景构图和分享卡片。",
  resume: "简历预览",
  resumeDescription: "打开带 #key= 的本地简历解锁地址。",
  animationSpeed: "动画速度",
  animationSpeedDescription: "临时调整所有正在运行和新出现的动画，不写入配置。",
  animationRate: "播放速率",
  animationRateHelp: "0.05x 更慢，2x 更快。",
  closePanel: "关闭开发调试面板",
  openPanel: "打开开发调试面板",
  theme: "主题",
  custom: "自定义",
  howTo: "how to",
  customThemeTitle: "如何添加自定义主题",
  customThemeStep1Prefix: "颜色变量写到 ",
  customThemeStep1Separator: "：",
  customThemeStep1And: " 和 ",
  customThemeStep1Suffix: "。",
  customThemeStep2Prefix: "主题卡片写到 ",
  customThemeStep2Mid: " 的 ",
  customThemeStep2Suffix: "，id 要与 CSS 选择器一致，并填写 nameEn 英文名。",
  customThemeStep3Prefix: "选择新主题后点底部“保存改动”，写入 ",
  customThemeStep3Suffix: "。",
  tokenNote:
    "使用 16.20.0 的完整颜色 token。`shadcn` 依赖项目自身的 shadcn 变量，未作为独立色板列出。",
  unsavedNote:
    "未保存的选择会在刷新后恢复为 `content/config.yaml` 中的主题；直接修改配置也会自动刷新。",
  titleGradient: "标题渐变",
  followTheme: "跟随主题",
  brandTitle: "如何添加标题渐变",
  brandStep1Prefix: "在 ",
  brandStep1Mid: " 的 ",
  brandStep1Suffix: " 添加 id、名称、英文名和预览色。",
  brandStep2Prefix: "在 ",
  brandStep2Add: " 添加 ",
  brandStep2After: " 的浅色和 .dark 版本。",
  brandStep3Prefix: "选择新渐变后点底部“保存改动”，写入 ",
  brandStep3Suffix: "。",
  scrollMode: "滚动模式",
  scrollOff: "关闭",
  lerpRange: "lerp 插值区间",
  durationRange: "duration 滚动时长（秒）",
  lerpHelp: "lerp 使用 0.01–1 的插值区间，数值越大，滚动跟随越快。",
  durationHelp: "duration 使用秒为单位的滚动时长，范围 0.1–5 秒，数值越大，滚动越慢。",
  scrollOffHelp: "平滑滚动已关闭。数值会保留在配置中，但不会参与滚动。",
  giscusTitle: "Giscus 评论",
  giscusDescription: "控制评论区；repo 可编辑，repoId 和 categoryId 从 GitHub 获取。",
  giscusToggle: "开启或关闭 Giscus 评论",
  giscusOn: "已开启",
  giscusOff: "已关闭",
  giscusRepo: "repo",
  giscusRepoId: "repoId",
  giscusCategoryId: "categoryId",
  giscusRepoPlaceholder: "owner/repo",
  giscusFetch: "获取 ID",
  giscusFetching: "获取中…",
  giscusFetchSuccess: "已从 GitHub 获取 repoId 和 categoryId。",
  giscusFetchRequired: "repo 已修改，保存时会自动重新获取 ID。",
  giscusFetchFailed: "GitHub 获取失败",
  giscusRepoInvalid: "请输入 GitHub 仓库地址或 owner/repo。",
  giscusDiscussionsDisabled:
    "该仓库未启用 GitHub Discussions。请先在仓库 Settings → General → Features 中开启 Discussions，然后重试。",
  giscusReadOnly:
    "repoId 和 categoryId 从 GitHub 获取，category 仍来自 content/config.yaml。保存后会刷新页面。",
  reset: "重置",
  saving: "保存中…",
  saveFailed: "保存失败，重试",
  saveChanges: "保存改动",
  saved: "已保存",
} as const;

const devPanelCopyEn: Record<keyof typeof devPanelCopyZh, string> = {
  title: "Dev panel",
  description: "Switch site theme, title gradient, scroll mode, animation speed, and comments.",
  introNote:
    "Only common debugging options are shown here, not every setting. Edit content/config.yaml for the full configuration.",
  quickLinks: "Quick links",
  ogDemo: "OG image preview",
  ogDemoDescription: "Browse every OG background composition and share card.",
  resume: "Resume preview",
  resumeDescription: "Open the local resume unlock link with #key=.",
  animationSpeed: "Animation speed",
  animationSpeedDescription:
    "Temporarily changes every current and new animation without writing the config.",
  animationRate: "Playback rate",
  animationRateHelp: "0.05x is slower; 2x is faster.",
  closePanel: "Close development panel",
  openPanel: "Open development panel",
  theme: "Theme",
  custom: "Custom",
  howTo: "how to",
  customThemeTitle: "How to add a custom theme",
  customThemeStep1Prefix: "Add color variables to ",
  customThemeStep1Separator: ": ",
  customThemeStep1And: " and ",
  customThemeStep1Suffix: ".",
  customThemeStep2Prefix: "Add the theme card in ",
  customThemeStep2Mid: " to ",
  customThemeStep2Suffix:
    "; the id must match the CSS selector and nameEn supplies the English label.",
  customThemeStep3Prefix: "Select the new theme, then click “Save changes” at the bottom to write ",
  customThemeStep3Suffix: ".",
  tokenNote:
    "Uses the full 16.20.0 color token set. `shadcn` depends on the project's shadcn variables and is not listed as a standalone palette.",
  unsavedNote:
    "Unsaved selections revert to the theme in `content/config.yaml` after a refresh; editing the config also refreshes automatically.",
  titleGradient: "Title gradient",
  followTheme: "Follow theme",
  brandTitle: "How to add a title gradient",
  brandStep1Prefix: "In ",
  brandStep1Mid: ", update ",
  brandStep1Suffix: " with an id, name, nameEn, and preview colors.",
  brandStep2Prefix: "In ",
  brandStep2Add: ", add light and dark versions of ",
  brandStep2After: ".",
  brandStep3Prefix: "Select the new gradient, then click “Save changes” at the bottom to write ",
  brandStep3Suffix: ".",
  scrollMode: "Scroll mode",
  scrollOff: "Off",
  lerpRange: "lerp interpolation range",
  durationRange: "duration (seconds)",
  lerpHelp: "lerp uses a 0.01–1 interpolation range; higher values follow scrolling faster.",
  durationHelp:
    "duration sets the scroll time in seconds from 0.1–5; higher values scroll more slowly.",
  scrollOffHelp: "Smooth scrolling is off. The value stays in the config but is not used.",
  giscusTitle: "Giscus comments",
  giscusDescription:
    "Controls comments. The repo is editable; repoId and categoryId are fetched from GitHub.",
  giscusToggle: "Enable or disable Giscus comments",
  giscusOn: "Enabled",
  giscusOff: "Disabled",
  giscusRepo: "repo",
  giscusRepoId: "repoId",
  giscusCategoryId: "categoryId",
  giscusRepoPlaceholder: "owner/repo",
  giscusFetch: "Fetch IDs",
  giscusFetching: "Fetching…",
  giscusFetchSuccess: "repoId and categoryId were fetched from GitHub.",
  giscusFetchRequired: "The repo changed; IDs will be fetched again when saving.",
  giscusFetchFailed: "GitHub lookup failed",
  giscusRepoInvalid: "Enter a GitHub repository URL or owner/repo.",
  giscusDiscussionsDisabled:
    "GitHub Discussions are disabled for this repository. Enable them in Settings → General → Features, then retry.",
  giscusReadOnly:
    "repoId and categoryId come from GitHub; category still comes from content/config.yaml. Saving reloads the page.",
  reset: "Reset",
  saving: "Saving…",
  saveFailed: "Save failed, retry",
  saveChanges: "Save changes",
  saved: "Saved",
};

function applyThemeToDocument(theme: DevThemeId) {
  document.documentElement.dataset.devTheme = theme;
}

function applyBrandThemeToDocument(theme: BrandThemeSelection) {
  if (theme === false) {
    delete document.documentElement.dataset.brandTheme;
    return;
  }

  document.documentElement.dataset.brandTheme = theme;
}

function parseDevConfigSnapshot(value: unknown): DevConfigSnapshot | null {
  if (!value || typeof value !== "object") return null;
  if (
    !("theme" in value) ||
    !("brandTheme" in value) ||
    !("scrollMode" in value) ||
    !("scrollValue" in value) ||
    !("giscusEnabled" in value) ||
    !("giscusRepo" in value) ||
    !("giscusRepoId" in value) ||
    !("giscusCategoryId" in value) ||
    typeof value.theme !== "string" ||
    !isDevThemeId(value.theme) ||
    !isBrandThemeSelection(value.brandTheme) ||
    typeof value.scrollMode !== "string" ||
    !isScrollModeId(value.scrollMode) ||
    typeof value.scrollValue !== "number" ||
    !isScrollValueValid(value.scrollMode, value.scrollValue) ||
    typeof value.giscusEnabled !== "boolean" ||
    typeof value.giscusRepo !== "string" ||
    typeof value.giscusRepoId !== "string" ||
    typeof value.giscusCategoryId !== "string"
  ) {
    return null;
  }

  return {
    theme: value.theme,
    brandTheme: value.brandTheme,
    scrollMode: value.scrollMode,
    scrollValue: value.scrollValue,
    giscusEnabled: value.giscusEnabled,
    giscusRepo: value.giscusRepo,
    giscusRepoId: value.giscusRepoId,
    giscusCategoryId: value.giscusCategoryId,
  };
}

function parseGiscusGithubResult(value: unknown): GiscusGithubResult | null {
  if (!value || typeof value !== "object") return null;
  if (
    !("repo" in value) ||
    !("repoId" in value) ||
    !("categoryId" in value) ||
    typeof value.repo !== "string" ||
    typeof value.repoId !== "string" ||
    typeof value.categoryId !== "string" ||
    !value.repo.trim() ||
    !value.repoId.trim() ||
    !value.categoryId.trim()
  ) {
    return null;
  }

  return {
    repo: value.repo,
    repoId: value.repoId,
    categoryId: value.categoryId,
  };
}

function parseResumeShareHref(value: unknown): string | null {
  if (!value || typeof value !== "object" || !("resumeShareHref" in value)) return null;

  const href = value.resumeShareHref;
  return typeof href === "string" && /^\/resume\/#key=[A-Za-z0-9_-]{43}$/.test(href) ? href : null;
}

function PanelSection({
  id,
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="mb-3 overflow-hidden rounded-xl border bg-fd-card/40">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className={cn(
          "flex w-full items-center gap-3 px-3 py-3 text-start transition-colors hover:bg-fd-accent/50",
          open && "bg-fd-accent/30",
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium text-fd-foreground">{title}</span>
          <span className="mt-0.5 block truncate font-mono text-[10px] text-fd-muted-foreground">
            {summary}
          </span>
        </span>
        <ChevronDownIcon
          aria-hidden="true"
          className={cn(
            "size-4 shrink-0 text-fd-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open && (
        <div id={id} className="border-t px-3 py-3">
          {children}
        </div>
      )}
    </section>
  );
}

export function DevThemePanel({
  initialTheme,
  initialBrandTheme,
  initialScrollMode,
  initialScrollValue,
  initialGiscusEnabled,
  initialGiscusRepo,
  initialGiscusRepoId,
  initialGiscusCategoryId,
}: {
  initialTheme: DevThemeId;
  initialBrandTheme: BrandThemeSelection;
  initialScrollMode: ScrollModeId;
  initialScrollValue: number;
  initialGiscusEnabled: boolean;
  initialGiscusRepo: string;
  initialGiscusRepoId: string;
  initialGiscusCategoryId: string;
}) {
  const { locale } = useI18n();
  const isZh = locale === "zh";
  const copy = isZh ? devPanelCopyZh : devPanelCopyEn;
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollContentRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<DevThemeId>(initialTheme);
  const [savedTheme, setSavedTheme] = useState<DevThemeId>(initialTheme);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [brandPreset, setBrandPreset] = useState<BrandThemeSelection>(initialBrandTheme);
  const [savedBrandTheme, setSavedBrandTheme] = useState<BrandThemeSelection>(initialBrandTheme);
  const [scrollMode, setScrollMode] = useState<ScrollModeId>(initialScrollMode);
  const [scrollValue, setScrollValue] = useState(initialScrollValue);
  const [savedScrollMode, setSavedScrollMode] = useState<ScrollModeId>(initialScrollMode);
  const [savedScrollValue, setSavedScrollValue] = useState(initialScrollValue);
  const [giscusEnabled, setGiscusEnabled] = useState(initialGiscusEnabled);
  const [savedGiscusEnabled, setSavedGiscusEnabled] = useState(initialGiscusEnabled);
  const [giscusRepo, setGiscusRepo] = useState(initialGiscusRepo);
  const [savedGiscusRepo, setSavedGiscusRepo] = useState(initialGiscusRepo);
  const [giscusMetadataRepo, setGiscusMetadataRepo] = useState(initialGiscusRepo);
  const [giscusRepoId, setGiscusRepoId] = useState(initialGiscusRepoId);
  const [savedGiscusRepoId, setSavedGiscusRepoId] = useState(initialGiscusRepoId);
  const [giscusCategoryId, setGiscusCategoryId] = useState(initialGiscusCategoryId);
  const [savedGiscusCategoryId, setSavedGiscusCategoryId] = useState(initialGiscusCategoryId);
  const [giscusLookupState, setGiscusLookupState] = useState<GiscusLookupState>("idle");
  const [giscusLookupError, setGiscusLookupError] = useState("");
  const [slowAnimations, setSlowAnimations] = useState(false);
  const [animationRate, setAnimationRate] = useState<number>(animationRateRange.defaultValue);
  const [showBrandOptions, setShowBrandOptions] = useState(false);
  const [showScrollOptions, setShowScrollOptions] = useState(false);
  const [showGiscusOptions, setShowGiscusOptions] = useState(false);
  const [showBrandHint, setShowBrandHint] = useState(false);
  const [showCustomHint, setShowCustomHint] = useState(false);
  const [resumeShareHref, setResumeShareHref] = useState<string | null>(null);
  const [quickLinksLoaded, setQuickLinksLoaded] = useState(false);

  useEffect(() => {
    setPreset(initialTheme);
    setSavedTheme(initialTheme);
    setSaveState("idle");
    applyThemeToDocument(initialTheme);
    setBrandPreset(initialBrandTheme);
    setSavedBrandTheme(initialBrandTheme);
    applyBrandThemeToDocument(initialBrandTheme);
    setScrollMode(initialScrollMode);
    setScrollValue(initialScrollValue);
    setSavedScrollMode(initialScrollMode);
    setSavedScrollValue(initialScrollValue);
    setGiscusEnabled(initialGiscusEnabled);
    setSavedGiscusEnabled(initialGiscusEnabled);
    setGiscusRepo(initialGiscusRepo);
    setSavedGiscusRepo(initialGiscusRepo);
    setGiscusMetadataRepo(initialGiscusRepo);
    setGiscusRepoId(initialGiscusRepoId);
    setSavedGiscusRepoId(initialGiscusRepoId);
    setGiscusCategoryId(initialGiscusCategoryId);
    setSavedGiscusCategoryId(initialGiscusCategoryId);
    setGiscusLookupState("idle");
    setGiscusLookupError("");
    setSlowAnimations(false);
  }, [
    initialBrandTheme,
    initialGiscusCategoryId,
    initialGiscusEnabled,
    initialGiscusRepo,
    initialGiscusRepoId,
    initialScrollMode,
    initialScrollValue,
    initialTheme,
  ]);

  useEffect(() => {
    if (!slowAnimations) return;

    const originalRates = new WeakMap<Animation, number>();
    const applySlowRate = () => {
      for (const animation of document.documentElement.getAnimations({ subtree: true })) {
        if (!originalRates.has(animation)) {
          originalRates.set(animation, animation.playbackRate);
        }
        animation.playbackRate = animationRate;
      }
    };

    applySlowRate();
    const interval = window.setInterval(applySlowRate, 16);

    return () => {
      window.clearInterval(interval);
      for (const animation of document.documentElement.getAnimations({ subtree: true })) {
        const originalRate = originalRates.get(animation);
        if (originalRate !== undefined) animation.playbackRate = originalRate;
      }
    };
  }, [animationRate, slowAnimations]);

  useEffect(() => {
    if (!open) return;

    const panel = panelRef.current;
    const scroller = scrollRef.current;
    const content = scrollContentRef.current;
    if (!panel || !scroller || !content) return;

    function stopWheelPropagation(event: WheelEvent) {
      event.stopPropagation();
    }

    const lenis = new Lenis({
      wrapper: scroller,
      content,
      eventsTarget: panel,
      autoRaf: true,
      smoothWheel: true,
      lerp: 0.1,
      overscroll: false,
      allowNestedScroll: false,
    });

    panel.addEventListener("wheel", stopWheelPropagation, { passive: true });
    return () => {
      panel.removeEventListener("wheel", stopWheelPropagation);
      lenis.destroy();
    };
  }, [open]);

  useEffect(() => {
    if (!open || quickLinksLoaded) return;

    let cancelled = false;
    void fetch("/api/dev-quick-links/", {
      cache: "no-store",
      credentials: "same-origin",
    })
      .then(async (response) => {
        const payload: unknown = response.ok ? await response.json().catch(() => null) : null;
        if (cancelled) return;
        setResumeShareHref(parseResumeShareHref(payload));
        setQuickLinksLoaded(true);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [open, quickLinksLoaded]);

  function applyPreset(nextPreset: DevThemeId) {
    applyThemeToDocument(nextPreset);

    setPreset(nextPreset);
    setSaveState("idle");
    setShowCustomHint(false);
  }

  async function saveDevConfig(patch: DevConfigPatch) {
    const response = await fetch("/api/dev-config/", {
      cache: "no-store",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });

    if (!response.ok) throw new Error("Failed to save dev config");
    const snapshot = parseDevConfigSnapshot(await response.json());
    if (!snapshot) throw new Error("Invalid dev config response");

    return snapshot;
  }

  async function lookupGiscusMetadata(repoValue: string): Promise<GiscusGithubResult> {
    const repo = normalizeGithubRepo(repoValue);
    if (!repo) {
      setGiscusLookupState("error");
      setGiscusLookupError(copy.giscusRepoInvalid);
      throw new Error(copy.giscusRepoInvalid);
    }

    setGiscusRepo(repo);
    setGiscusLookupState("loading");
    setGiscusLookupError("");

    try {
      const response = await fetch("/api/dev-giscus/", {
        cache: "no-store",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo }),
      });
      const payload = (await response.json().catch(() => null)) as {
        code?: unknown;
        error?: unknown;
      } | null;
      if (!response.ok) {
        if (payload?.code === "discussions_disabled") {
          throw new Error(copy.giscusDiscussionsDisabled);
        }
        throw new Error(
          typeof payload?.error === "string" ? payload.error : copy.giscusFetchFailed,
        );
      }

      const result = parseGiscusGithubResult(payload);
      if (!result) throw new Error("Invalid GitHub metadata response");

      setGiscusRepo(result.repo);
      setGiscusRepoId(result.repoId);
      setGiscusCategoryId(result.categoryId);
      setGiscusMetadataRepo(result.repo);
      setGiscusLookupState("success");
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : copy.giscusFetchFailed;
      setGiscusLookupState("error");
      setGiscusLookupError(message);
      throw error;
    }
  }

  function applyBrandPreset(nextPreset: BrandThemeSelection) {
    applyBrandThemeToDocument(nextPreset);
    setBrandPreset(nextPreset);
    setSaveState("idle");
    setShowBrandHint(false);
  }

  function applyScrollPreview(nextMode: ScrollModeId, nextValue: number) {
    setScrollMode(nextMode);
    setScrollValue(nextValue);
    setSaveState("idle");
    applyScrollSettings({ mode: nextMode, value: nextValue });
  }

  function selectScrollMode(nextMode: ScrollModeId) {
    const nextValue =
      isScrollValueMode(nextMode) && !isScrollValueValid(nextMode, scrollValue)
        ? scrollValueRanges[nextMode].defaultValue
        : scrollValue;

    applyScrollPreview(nextMode, nextValue);
  }

  function updateScrollValue(nextValue: number) {
    applyScrollPreview(scrollMode, clampScrollValue(scrollMode, nextValue));
  }

  const themeDirty = preset !== savedTheme;
  const brandDirty = brandPreset !== savedBrandTheme;
  const scrollDirty = scrollMode !== savedScrollMode || scrollValue !== savedScrollValue;
  const giscusDirty =
    giscusEnabled !== savedGiscusEnabled ||
    giscusRepo !== savedGiscusRepo ||
    giscusRepoId !== savedGiscusRepoId ||
    giscusCategoryId !== savedGiscusCategoryId;
  const hasChanges = themeDirty || brandDirty || scrollDirty || giscusDirty;

  async function saveChanges() {
    if (!hasChanges || saveState === "saving") return;

    setSaveState("saving");
    const patch: DevConfigPatch = {};
    if (themeDirty) patch.theme = preset;
    if (brandDirty) patch.brandTheme = brandPreset;
    if (scrollDirty) {
      patch.scrollMode = scrollMode;
      patch.scrollValue = scrollValue;
    }

    try {
      if (giscusDirty) {
        let nextRepo = normalizeGithubRepo(giscusRepo) ?? giscusRepo.trim();
        let nextRepoId = giscusRepoId;
        let nextCategoryId = giscusCategoryId;

        if (nextRepo !== giscusMetadataRepo || !nextRepoId || !nextCategoryId) {
          const metadata = await lookupGiscusMetadata(nextRepo);
          nextRepo = metadata.repo;
          nextRepoId = metadata.repoId;
          nextCategoryId = metadata.categoryId;
        }

        patch.giscusEnabled = giscusEnabled;
        patch.giscusRepo = nextRepo;
        patch.giscusRepoId = nextRepoId;
        patch.giscusCategoryId = nextCategoryId;
      }

      const snapshot = await saveDevConfig(patch);
      setSavedTheme(snapshot.theme);
      setSavedBrandTheme(snapshot.brandTheme);
      setSavedScrollMode(snapshot.scrollMode);
      setSavedScrollValue(snapshot.scrollValue);
      setSavedGiscusEnabled(snapshot.giscusEnabled);
      setGiscusRepo(snapshot.giscusRepo);
      setSavedGiscusRepo(snapshot.giscusRepo);
      setGiscusMetadataRepo(snapshot.giscusRepo);
      setGiscusRepoId(snapshot.giscusRepoId);
      setSavedGiscusRepoId(snapshot.giscusRepoId);
      setGiscusCategoryId(snapshot.giscusCategoryId);
      setSavedGiscusCategoryId(snapshot.giscusCategoryId);
      if (giscusDirty) {
        window.location.reload();
        return;
      }
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }

  function resetChanges() {
    setPreset(savedTheme);
    applyThemeToDocument(savedTheme);
    setBrandPreset(savedBrandTheme);
    applyBrandThemeToDocument(savedBrandTheme);
    setScrollMode(savedScrollMode);
    setScrollValue(savedScrollValue);
    applyScrollSettings({ mode: savedScrollMode, value: savedScrollValue });
    setGiscusEnabled(savedGiscusEnabled);
    setGiscusRepo(savedGiscusRepo);
    setGiscusRepoId(savedGiscusRepoId);
    setGiscusCategoryId(savedGiscusCategoryId);
    setGiscusMetadataRepo(savedGiscusRepo);
    setGiscusLookupState("idle");
    setGiscusLookupError("");
    setSaveState("idle");
  }

  function toggleSlowAnimations() {
    setSlowAnimations((enabled) => !enabled);
  }

  const scrollValueRange = isScrollValueMode(scrollMode) ? scrollValueRanges[scrollMode] : null;
  const scrollValueText =
    scrollMode === "duration" ? `${scrollValue.toFixed(1)}s` : scrollValue.toFixed(2);
  const animationRateText = animationRate.toFixed(2);
  const selectedBrandTheme =
    brandPreset === false ? undefined : brandThemes.find((theme) => theme.id === brandPreset);
  const selectedTheme = devThemes.find((theme) => theme.id === preset);
  const brandSummary =
    brandPreset === false
      ? copy.followTheme
      : selectedBrandTheme
        ? isZh
          ? selectedBrandTheme.name
          : selectedBrandTheme.nameEn
        : isZh
          ? "自定义渐变"
          : "Custom gradient";
  const scrollSummary = scrollMode === "off" ? copy.scrollOff : `${scrollMode} ${scrollValueText}`;
  const saveLabel =
    saveState === "saving"
      ? copy.saving
      : saveState === "error"
        ? copy.saveFailed
        : hasChanges
          ? copy.saveChanges
          : copy.saved;

  return (
    <div className="fixed end-4 bottom-4 z-[100] print:hidden">
      {open ? (
        <div
          ref={panelRef}
          className="flex max-h-[calc(100dvh-2rem)] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border bg-fd-popover/95 text-fd-popover-foreground shadow-2xl backdrop-blur-xl"
        >
          <div className="shrink-0 border-b px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {copy.title}
                  <span className="rounded-full bg-fd-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-fd-primary">
                    DEV
                  </span>
                </div>
                <p className="mt-1 text-xs text-fd-muted-foreground">{copy.description}</p>
              </div>
              <button
                type="button"
                aria-label={copy.closePanel}
                onClick={() => setOpen(false)}
                className="-me-1 shrink-0 rounded-md p-1 text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
              >
                <XIcon className="size-4" />
              </button>
            </div>
            <button
              type="button"
              aria-pressed={slowAnimations}
              aria-label={`${copy.animationSpeed} ${animationRateText}x：${copy.animationSpeedDescription}`}
              title={copy.animationSpeedDescription}
              onClick={toggleSlowAnimations}
              className={cn(
                "mt-3 flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-start transition-colors",
                slowAnimations
                  ? "border-fd-primary/40 bg-fd-primary/10 text-fd-primary"
                  : "text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground",
              )}
            >
              <GaugeIcon className="size-4 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium">
                  {copy.animationSpeed} {animationRateText}x
                </span>
                <span className="block truncate text-[10px] text-fd-muted-foreground">
                  {copy.animationSpeedDescription}
                </span>
              </span>
              <span
                className={cn(
                  "h-5 w-9 shrink-0 rounded-full border p-0.5 transition-colors",
                  slowAnimations ? "border-fd-primary/40 bg-fd-primary/25" : "bg-fd-muted",
                )}
              >
                <span
                  className={cn(
                    "block size-3.5 rounded-full bg-fd-background shadow-sm transition-transform",
                    slowAnimations && "translate-x-4",
                  )}
                />
              </span>
            </button>
            <div className="mt-2 rounded-lg border bg-fd-muted/30 px-2.5 py-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="dev-animation-rate"
                  className="text-[10px] font-medium text-fd-muted-foreground"
                >
                  {copy.animationRate}
                </label>
                <output
                  htmlFor="dev-animation-rate"
                  className="font-mono text-[10px] text-fd-primary"
                >
                  {animationRateText}x
                </output>
              </div>
              <input
                id="dev-animation-rate"
                type="range"
                min={animationRateRange.min}
                max={animationRateRange.max}
                step={animationRateRange.step}
                value={animationRate}
                onChange={(event) =>
                  setAnimationRate(Number(event.currentTarget.valueAsNumber.toFixed(2)))
                }
                className="mt-1 h-1.5 w-full cursor-pointer accent-fd-primary"
              />
              <div className="mt-1 flex justify-between text-[9px] text-fd-muted-foreground">
                <span>{animationRateRange.min}x</span>
                <span>{copy.animationRateHelp}</span>
                <span>{animationRateRange.max}x</span>
              </div>
            </div>
            <p className="mt-2 rounded-lg border bg-fd-muted/40 px-2.5 py-2 text-[10px] leading-relaxed text-fd-muted-foreground">
              {copy.introNote}
            </p>
          </div>

          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div ref={scrollContentRef} className="px-4 py-4">
              <div className="mb-4 border-b pb-4">
                <div className="mb-2 text-xs font-medium">{copy.quickLinks}</div>
                <div className="grid gap-1.5">
                  <a
                    href="/og-demo/"
                    target="_blank"
                    rel="noreferrer"
                    title={copy.ogDemoDescription}
                    className="flex min-w-0 items-center gap-2 rounded-lg border px-2 py-2 text-start transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-md border bg-fd-muted text-fd-muted-foreground">
                      <ImageIcon className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium">{copy.ogDemo}</span>
                      <span className="block truncate font-mono text-[10px] text-fd-muted-foreground">
                        /og-demo/
                      </span>
                    </span>
                    <ExternalLinkIcon className="size-3.5 shrink-0 text-fd-muted-foreground" />
                  </a>
                  {resumeShareHref && (
                    <a
                      href={resumeShareHref}
                      target="_blank"
                      rel="noreferrer"
                      title={copy.resumeDescription}
                      className="flex min-w-0 items-center gap-2 rounded-lg border px-2 py-2 text-start transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
                    >
                      <span className="grid size-7 shrink-0 place-items-center rounded-md border bg-fd-muted text-fd-muted-foreground">
                        <IdCardIcon className="size-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium">{copy.resume}</span>
                        <span className="block truncate font-mono text-[10px] text-fd-muted-foreground">
                          /resume/#key=…
                        </span>
                      </span>
                      <ExternalLinkIcon className="size-3.5 shrink-0 text-fd-muted-foreground" />
                    </a>
                  )}
                </div>
              </div>

              <div className="mb-4 border-b pb-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium">{copy.theme}</span>
                  <span className="font-mono text-[10px] text-fd-muted-foreground">{preset}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {devThemes.map((theme) => (
                    <button
                      key={theme.id}
                      type="button"
                      aria-pressed={preset === theme.id}
                      onClick={() => applyPreset(theme.id)}
                      className={cn(
                        "flex min-w-0 items-center gap-2 rounded-lg border px-2 py-2 text-start transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
                        preset === theme.id
                          ? "border-fd-primary/40 bg-fd-primary/10 text-fd-primary"
                          : "text-fd-muted-foreground",
                      )}
                    >
                      <span className="flex shrink-0 -space-x-1">
                        <span
                          className="size-5 rounded-full border border-black/10"
                          style={{ backgroundColor: theme.primary.light }}
                        />
                        <span
                          className="size-5 rounded-full border border-white/20"
                          style={{ backgroundColor: theme.primary.dark }}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium">
                          {isZh ? theme.name : theme.nameEn}
                        </span>
                        <span className="block truncate font-mono text-[10px] text-fd-muted-foreground">
                          {theme.id}
                        </span>
                      </span>
                      {preset === theme.id && <CheckIcon className="size-3.5 shrink-0" />}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-expanded={showCustomHint}
                    aria-controls="dev-custom-theme-hint"
                    onClick={() => setShowCustomHint((visible) => !visible)}
                    className={cn(
                      "flex min-w-0 items-center gap-2 rounded-lg border px-2 py-2 text-start transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
                      showCustomHint
                        ? "bg-fd-accent text-fd-accent-foreground"
                        : "text-fd-muted-foreground",
                    )}
                  >
                    <span className="grid size-5 shrink-0 place-items-center rounded-full border bg-fd-muted">
                      <PaletteIcon className="size-3" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium">{copy.custom}</span>
                      <span className="block truncate font-mono text-[10px] text-fd-muted-foreground">
                        {copy.howTo}
                      </span>
                    </span>
                    <ChevronDownIcon
                      className={cn(
                        "size-3.5 shrink-0 transition-transform",
                        showCustomHint && "rotate-180",
                      )}
                    />
                  </button>
                </div>
                {showCustomHint && (
                  <div
                    id="dev-custom-theme-hint"
                    className="mt-3 rounded-lg border bg-fd-muted/40 p-3 text-[11px] leading-relaxed text-fd-muted-foreground"
                  >
                    <div className="mb-1.5 font-medium text-fd-foreground">
                      {copy.customThemeTitle}
                    </div>
                    <ol className="list-decimal space-y-1.5 ps-4">
                      <li>
                        {copy.customThemeStep1Prefix}
                        <code className="font-mono text-fd-foreground">app/dev-themes.css</code>
                        {copy.customThemeStep1Separator}
                        <code className="font-mono text-fd-foreground">
                          :root[data-dev-theme=&quot;my-theme&quot;]
                        </code>
                        {copy.customThemeStep1And}
                        <code className="font-mono text-fd-foreground">
                          :root[data-dev-theme=&quot;my-theme&quot;].dark
                        </code>
                        {copy.customThemeStep1Suffix}
                      </li>
                      <li>
                        {copy.customThemeStep2Prefix}
                        <code className="font-mono text-fd-foreground">lib/dev-themes.ts</code>
                        {copy.customThemeStep2Mid}
                        <code className="font-mono text-fd-foreground">devThemes</code>
                        {copy.customThemeStep2Suffix}
                      </li>
                      <li>
                        {copy.customThemeStep3Prefix}
                        <code className="font-mono text-fd-foreground">site.theme</code>
                        {copy.customThemeStep3Suffix}
                      </li>
                    </ol>
                  </div>
                )}
                <p className="mt-3 text-[11px] leading-relaxed text-fd-muted-foreground">
                  {copy.tokenNote}
                </p>
                <p className="mt-2 text-[11px] leading-relaxed text-fd-muted-foreground">
                  {copy.unsavedNote}
                </p>
              </div>

              <PanelSection
                id="dev-brand-options"
                title={copy.titleGradient}
                summary={brandSummary}
                open={showBrandOptions}
                onToggle={() => setShowBrandOptions((visible) => !visible)}
              >
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    aria-pressed={brandPreset === false}
                    onClick={() => applyBrandPreset(false)}
                    className={cn(
                      "flex min-w-0 items-center gap-2 rounded-lg border px-2 py-2 text-start transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
                      brandPreset === false
                        ? "border-fd-primary/40 bg-fd-primary/10 text-fd-primary"
                        : "text-fd-muted-foreground",
                    )}
                  >
                    <span
                      className="size-5 shrink-0 rounded-full border border-black/10"
                      style={{
                        backgroundImage: "var(--brand-gradient-follow-theme)",
                      }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium">{copy.followTheme}</span>
                      <span className="block truncate text-[10px] text-fd-muted-foreground">
                        {selectedTheme ? selectedTheme.nameEn : copy.followTheme}
                      </span>
                    </span>
                    {brandPreset === false && <CheckIcon className="size-3.5 shrink-0" />}
                  </button>
                  {brandThemes.map((brandTheme) => (
                    <button
                      key={brandTheme.id}
                      type="button"
                      aria-pressed={brandPreset === brandTheme.id}
                      onClick={() => applyBrandPreset(brandTheme.id)}
                      className={cn(
                        "flex min-w-0 items-center gap-2 rounded-lg border px-2 py-2 text-start transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
                        brandPreset === brandTheme.id
                          ? "border-fd-primary/40 bg-fd-primary/10 text-fd-primary"
                          : "text-fd-muted-foreground",
                      )}
                    >
                      <span
                        className="size-5 shrink-0 rounded-full border border-black/10"
                        style={{
                          backgroundImage: `linear-gradient(135deg, ${brandTheme.swatches.join(", ")})`,
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium">
                          {isZh ? brandTheme.name : brandTheme.nameEn}
                        </span>
                        <span className="block truncate font-mono text-[10px] text-fd-muted-foreground">
                          {brandTheme.id}
                        </span>
                      </span>
                      {brandPreset === brandTheme.id && <CheckIcon className="size-3.5 shrink-0" />}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-expanded={showBrandHint}
                    aria-controls="dev-brand-theme-hint"
                    onClick={() => setShowBrandHint((visible) => !visible)}
                    className={cn(
                      "flex min-w-0 items-center gap-2 rounded-lg border px-2 py-2 text-start transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
                      showBrandHint
                        ? "bg-fd-accent text-fd-accent-foreground"
                        : "text-fd-muted-foreground",
                    )}
                  >
                    <span className="grid size-5 shrink-0 place-items-center rounded-full border bg-fd-muted">
                      <PaletteIcon className="size-3" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium">{copy.custom}</span>
                      <span className="block truncate font-mono text-[10px] text-fd-muted-foreground">
                        {copy.howTo}
                      </span>
                    </span>
                    <ChevronDownIcon
                      className={cn(
                        "size-3.5 shrink-0 transition-transform",
                        showBrandHint && "rotate-180",
                      )}
                    />
                  </button>
                </div>
                {showBrandHint && (
                  <div
                    id="dev-brand-theme-hint"
                    className="mt-3 rounded-lg border bg-fd-muted/40 p-3 text-[11px] leading-relaxed text-fd-muted-foreground"
                  >
                    <div className="mb-1.5 font-medium text-fd-foreground">{copy.brandTitle}</div>
                    <ol className="list-decimal space-y-1.5 ps-4">
                      <li>
                        {copy.brandStep1Prefix}
                        <code className="font-mono text-fd-foreground">lib/brand-themes.ts</code>
                        {copy.brandStep1Mid}
                        <code className="font-mono text-fd-foreground">brandThemes</code>
                        {copy.brandStep1Suffix}
                      </li>
                      <li>
                        {copy.brandStep2Prefix}
                        <code className="font-mono text-fd-foreground">app/brand-themes.css</code>
                        {copy.brandStep2Add}
                        <code className="font-mono text-fd-foreground">--brand-gradient</code>
                        {copy.brandStep2After}
                      </li>
                      <li>
                        {copy.brandStep3Prefix}
                        <code className="font-mono text-fd-foreground">site.brandTheme</code>
                        {copy.brandStep3Suffix}
                      </li>
                    </ol>
                  </div>
                )}
              </PanelSection>

              <PanelSection
                id="dev-scroll-options"
                title={copy.scrollMode}
                summary={scrollSummary}
                open={showScrollOptions}
                onToggle={() => setShowScrollOptions((visible) => !visible)}
              >
                <div className="grid grid-cols-3 gap-1.5">
                  {scrollModes.map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      aria-pressed={scrollMode === mode.id}
                      onClick={() => selectScrollMode(mode.id)}
                      className={cn(
                        "rounded-md border px-2 py-1.5 font-mono text-[11px] transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
                        scrollMode === mode.id
                          ? "border-fd-primary/40 bg-fd-primary/10 text-fd-primary"
                          : "text-fd-muted-foreground",
                      )}
                    >
                      {mode.id === "off" ? copy.scrollOff : mode.label}
                    </button>
                  ))}
                </div>
                {scrollValueRange ? (
                  <div className="mt-3 rounded-lg border bg-fd-muted/30 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <label
                        htmlFor="dev-scroll-value"
                        className="text-[11px] font-medium text-fd-foreground"
                      >
                        {scrollMode === "lerp" ? copy.lerpRange : copy.durationRange}
                      </label>
                      <span className="font-mono text-[11px] text-fd-primary">
                        {scrollValueText}
                      </span>
                    </div>
                    <input
                      id="dev-scroll-value"
                      type="range"
                      min={scrollValueRange.min}
                      max={scrollValueRange.max}
                      step={scrollValueRange.step}
                      value={scrollValue}
                      onChange={(event) => updateScrollValue(event.currentTarget.valueAsNumber)}
                      className="h-1.5 w-full cursor-pointer accent-fd-primary"
                    />
                    <div className="mt-1 flex justify-between font-mono text-[10px] text-fd-muted-foreground">
                      <span>{scrollValueRange.min}</span>
                      <span>{scrollValueRange.max}</span>
                    </div>
                    <p className="mt-2 text-[10px] leading-relaxed text-fd-muted-foreground">
                      {scrollMode === "lerp" ? copy.lerpHelp : copy.durationHelp}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 rounded-lg border bg-fd-muted/30 p-3 text-[11px] leading-relaxed text-fd-muted-foreground">
                    {copy.scrollOffHelp}
                  </p>
                )}
              </PanelSection>

              <PanelSection
                id="dev-giscus-options"
                title={copy.giscusTitle}
                summary={giscusEnabled ? copy.giscusOn : copy.giscusOff}
                open={showGiscusOptions}
                onToggle={() => setShowGiscusOptions((visible) => !visible)}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[11px] leading-relaxed text-fd-muted-foreground">
                    {copy.giscusDescription}
                  </p>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={giscusEnabled}
                    aria-label={copy.giscusToggle}
                    onClick={() => {
                      setGiscusEnabled((enabled) => !enabled);
                      setSaveState("idle");
                    }}
                    className={cn(
                      "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors",
                      giscusEnabled
                        ? "border-fd-primary/40 bg-fd-primary"
                        : "bg-fd-muted text-fd-muted-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "size-4 rounded-full bg-fd-background shadow-sm transition-transform",
                        giscusEnabled ? "translate-x-6" : "translate-x-1",
                      )}
                    />
                  </button>
                </div>
                <div className="mt-3">
                  <label
                    htmlFor="dev-giscus-repo"
                    className="font-mono text-[10px] text-fd-muted-foreground"
                  >
                    {copy.giscusRepo}
                  </label>
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      id="dev-giscus-repo"
                      type="text"
                      value={giscusRepo}
                      placeholder={copy.giscusRepoPlaceholder}
                      spellCheck={false}
                      autoCapitalize="none"
                      autoCorrect="off"
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        setGiscusRepo(normalizeGithubRepo(value) ?? value);
                        setGiscusLookupState("idle");
                        setGiscusLookupError("");
                        setSaveState("idle");
                      }}
                      onBlur={() =>
                        setGiscusRepo((value) => normalizeGithubRepo(value) ?? value.trim())
                      }
                      className="h-8 min-w-0 flex-1 rounded-md border bg-fd-background px-2 font-mono text-[10px] text-fd-foreground outline-none transition-colors focus:border-fd-primary/50"
                    />
                    <button
                      type="button"
                      onClick={() => void lookupGiscusMetadata(giscusRepo).catch(() => undefined)}
                      disabled={giscusLookupState === "loading" || !giscusRepo.trim()}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border px-2 text-[10px] font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <RefreshCwIcon
                        className={cn("size-3", giscusLookupState === "loading" && "animate-spin")}
                      />
                      {giscusLookupState === "loading" ? copy.giscusFetching : copy.giscusFetch}
                    </button>
                  </div>
                </div>
                <dl className="mt-2 space-y-2 rounded-lg border bg-fd-muted/30 p-3">
                  <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2">
                    <dt className="font-mono text-[10px] text-fd-muted-foreground">
                      {copy.giscusRepoId}
                    </dt>
                    <dd
                      title={giscusRepoId || undefined}
                      className="truncate rounded bg-fd-background/70 px-2 py-1 font-mono text-[10px] text-fd-foreground"
                    >
                      {giscusRepoId || "—"}
                    </dd>
                  </div>
                  <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2">
                    <dt className="font-mono text-[10px] text-fd-muted-foreground">
                      {copy.giscusCategoryId}
                    </dt>
                    <dd
                      title={giscusCategoryId || undefined}
                      className="truncate rounded bg-fd-background/70 px-2 py-1 font-mono text-[10px] text-fd-foreground"
                    >
                      {giscusCategoryId || "—"}
                    </dd>
                  </div>
                </dl>
                <div aria-live="polite" className="mt-2 min-h-4 text-[10px] leading-relaxed">
                  {giscusLookupState === "error" ? (
                    <p className="text-red-500">
                      {copy.giscusFetchFailed}: {giscusLookupError}
                    </p>
                  ) : giscusLookupState === "success" &&
                    giscusRepo.trim() === giscusMetadataRepo ? (
                    <p className="text-fd-primary">{copy.giscusFetchSuccess}</p>
                  ) : giscusRepo.trim() !== giscusMetadataRepo ? (
                    <p className="text-fd-muted-foreground">{copy.giscusFetchRequired}</p>
                  ) : null}
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-fd-muted-foreground">
                  {copy.giscusReadOnly}
                </p>
              </PanelSection>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 border-t bg-fd-popover/95 px-4 py-3">
            <button
              type="button"
              onClick={resetChanges}
              disabled={!hasChanges || saveState === "saving"}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcwIcon className="size-3.5" />
              {copy.reset}
            </button>
            <button
              type="button"
              onClick={saveChanges}
              disabled={!hasChanges || saveState === "saving"}
              className={cn(
                "inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-[background-color,border-color,color,box-shadow,opacity] disabled:cursor-default",
                hasChanges
                  ? "border-transparent bg-fd-primary text-fd-primary-foreground shadow-md shadow-fd-primary/20 hover:opacity-90"
                  : "border-fd-border bg-fd-secondary/60 text-fd-secondary-foreground",
                saveState === "saving" && "cursor-wait opacity-70",
              )}
            >
              {saveState === "saving" ? (
                <SaveIcon className="size-3.5 animate-pulse" />
              ) : hasChanges ? (
                <SaveIcon className="size-3.5" />
              ) : (
                <CheckIcon className="size-3.5 text-fd-primary" />
              )}
              {saveLabel}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          aria-label={copy.openPanel}
          onClick={() => setOpen(true)}
          className="grid size-10 place-items-center rounded-full border bg-fd-card text-fd-card-foreground shadow-lg transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
        >
          <SlidersHorizontalIcon className="size-4" />
        </button>
      )}
    </div>
  );
}
