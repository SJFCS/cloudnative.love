"use client";

import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  Mail,
  Maximize2,
  Phone,
  Rotate3d,
  User,
  X,
} from "lucide-react";
import {
  type CSSProperties,
  createContext,
  memo,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { GitHubIcon } from "@/components/github-icon";
import { buildResumeBentoLayout, type ResumeBentoPlacement } from "@/lib/resume-bento.mjs";
import {
  isResumeIconifyIconName,
  normalizeResumeIconifyIconName,
  parseResumeIconifyAsset,
  type ResumeIconifyAsset,
  type ResumeIconifyAssets,
  readInlineResumeIconToken,
} from "@/lib/resume-icons.mjs";
import { buildResumeMetadataItems, type ResumeMetadataIcon } from "@/lib/resume-mapping.mjs";
import type {
  ResumeCertificate,
  ResumeDocumentData,
  ResumeNextClosing,
  ResumeNextMetadata,
  ResumeNextSection,
  ResumeProfile,
  ResumeProfileLink,
} from "@/lib/resume-model.mjs";

interface ResumeDocumentProps {
  data: ResumeDocumentData;
  resolveImage?: (source: string) => string;
  initialFace?: ResumeFace;
  onFaceChange?: (face: ResumeFace) => void;
  focusPath?: string | null;
}

const identity = (source: string) => source;

export type ResumeFace = "resume" | "certificates";

export function resolveResumeFace(
  data: Pick<ResumeDocumentData, "certificates" | "next">,
  requestedFace?: ResumeFace,
): ResumeFace {
  if (data.certificates.length === 0) return "resume";
  if (requestedFace === "certificates" || requestedFace === "resume") return requestedFace;
  return data.next && data.next.sections.length > 0 ? "resume" : "certificates";
}

interface ResumeDisplayBullet {
  text?: string;
  label?: string;
  children?: ResumeDisplayBullet[];
}

interface ResumeDisplayEntry {
  title: string;
  subtitle?: string;
  date?: string;
  description?: string;
  icon?: string;
  items?: ResumeDisplayBullet[];
  url?: string;
  image?: string;
}

interface ResumeDisplaySection {
  title: string;
  description?: string;
  icon?: string;
  entries: ResumeDisplayEntry[];
  items?: ResumeDisplayBullet[];
}

const EMPTY_RESUME_ICON_ASSETS: ResumeIconifyAssets = {};
export const ResumeIconAssetsContext = createContext<ResumeIconifyAssets>(EMPTY_RESUME_ICON_ASSETS);

const devResumeIconCache = new Map<string, ResumeIconifyAsset | null>();
const devResumeIconRequests = new Map<string, Promise<ResumeIconifyAsset | null>>();
const RICH_TEXT_TOKEN_PATTERN = /(\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\)|<icon\s+[^>\n]+\/?>)/gi;
const RICH_TEXT_LINK_PATTERN = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/;
const MAX_RICH_TEXT_DEPTH = 2;

export const ResumeDocument = memo(function ResumeDocument({
  data,
  resolveImage = identity,
  initialFace,
  onFaceChange,
  focusPath = null,
}: ResumeDocumentProps) {
  const { profile, certificates, footer, next } = data;
  const footerEmail = footer.email;
  const footerNote = footer.note;
  const footerLabel = footer.label;
  const hasFooter = Boolean(footerEmail || footerNote || footerLabel);
  const hasCertificates = certificates.length > 0;
  const nextSections = next?.sections;
  const displaySections = useMemo(
    () => (nextSections ? nextSectionsToDisplay(nextSections) : []),
    [nextSections],
  );
  const hasResumeSections = displaySections.length > 0;
  const [activeFace, setActiveFace] = useState<ResumeFace>(() =>
    resolveResumeFace(data, initialFace),
  );
  const [panelHeights, setPanelHeights] = useState({ resume: 0, certificates: 0 });
  const [scrollProgress, setScrollProgress] = useState(0);
  const documentRef = useRef<HTMLDivElement>(null);
  const lastScrolledFocusRef = useRef<string | null>(null);
  const resumePanelRef = useRef<HTMLElement>(null);
  const certificatePanelRef = useRef<HTMLElement>(null);
  const flipButtonRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pendingScrollRef = useRef<number | null>(null);
  const faceScrollRef = useRef<Record<ResumeFace, number>>({ resume: 0, certificates: 0 });
  const renderedFocusPaths = useMemo(() => collectRenderedResumePaths(data), [data]);
  const resolvedFocusPath = useMemo(
    () => resolveRenderedFocusPath(focusPath, renderedFocusPaths),
    [focusPath, renderedFocusPaths],
  );
  const updateScrollProgress = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const maxScroll = scroller.scrollHeight - scroller.clientHeight;
    const nextProgress =
      maxScroll > 1
        ? Math.min(100, Math.max(0, Math.round((scroller.scrollTop / maxScroll) * 100)))
        : 0;
    setScrollProgress((current) => (current === nextProgress ? current : nextProgress));
  }, []);

  const measurePanelHeights = useCallback(() => {
    const resumePanel = resumePanelRef.current;
    if (!resumePanel) return;
    const certificatePanel = hasCertificates ? certificatePanelRef.current : null;
    const next = {
      resume: resumePanel.offsetHeight,
      certificates: certificatePanel?.offsetHeight ?? 0,
    };
    setPanelHeights((current) =>
      current.resume === next.resume && current.certificates === next.certificates ? current : next,
    );
  }, [hasCertificates]);

  useLayoutEffect(() => {
    measurePanelHeights();
  }, [measurePanelHeights]);

  useEffect(() => {
    const resumePanel = resumePanelRef.current;
    if (!resumePanel) return;
    const certificatePanel = hasCertificates ? certificatePanelRef.current : null;
    const observer = new ResizeObserver(() => measurePanelHeights());
    observer.observe(resumePanel);
    if (certificatePanel) observer.observe(certificatePanel);
    measurePanelHeights();
    return () => observer.disconnect();
  }, [hasCertificates, measurePanelHeights]);

  useEffect(() => {
    if (!hasCertificates && activeFace !== "resume") {
      setActiveFace("resume");
    }
  }, [activeFace, hasCertificates]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const content = scroller.firstElementChild;
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateScrollProgress);
    observer?.observe(scroller);
    if (content) observer?.observe(content);
    updateScrollProgress();
    return () => observer?.disconnect();
  }, [updateScrollProgress]);

  useEffect(() => {
    onFaceChange?.(activeFace);
  }, [activeFace, onFaceChange]);

  useEffect(() => {
    const root = documentRef.current;
    if (!root) return;
    if (!resolvedFocusPath) {
      lastScrolledFocusRef.current = null;
      return;
    }
    const match = findResumeFocusTarget(root, resolvedFocusPath);
    if (!match) return;
    const scrollKey = match.path;
    if (lastScrolledFocusRef.current === scrollKey) return;
    lastScrolledFocusRef.current = scrollKey;
    const rect = match.target.getBoundingClientRect();
    const viewport = findResumeScrollViewport(match.target);
    const viewportHeight = Math.max(1, viewport.bottom - viewport.top);
    const visibleHeight = Math.max(
      0,
      Math.min(rect.bottom, viewport.bottom) - Math.max(rect.top, viewport.top),
    );
    const minimumVisible = Math.min(rect.height * 0.6, viewportHeight * 0.45);
    const visible = visibleHeight >= Math.max(1, minimumVisible);
    if (visible) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isTall = rect.height > viewportHeight * 0.65;
    match.target.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: isTall ? "start" : "center",
      inline: "nearest",
    });
  }, [resolvedFocusPath]);

  useLayoutEffect(() => {
    const targetScroll = pendingScrollRef.current;
    const scroller = scrollRef.current;
    if (targetScroll === null || !scroller) return;
    pendingScrollRef.current = null;
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const nextScroll = Math.min(targetScroll, maxScroll);
    if (Math.abs(scroller.scrollTop - nextScroll) > 0.5) {
      scroller.scrollTo({ top: nextScroll, left: scroller.scrollLeft, behavior: "instant" });
    }
    updateScrollProgress();
  });

  const flipTo = (nextFace: ResumeFace) => {
    if (nextFace === activeFace || (nextFace === "certificates" && !hasCertificates)) return;
    faceScrollRef.current[activeFace] = scrollRef.current?.scrollTop ?? 0;
    pendingScrollRef.current = faceScrollRef.current[nextFace];
    setActiveFace(nextFace);
    flipButtonRef.current?.focus({ preventScroll: true });
  };

  const activeHeight = activeFace === "resume" ? panelHeights.resume : panelHeights.certificates;
  const flipCardStyle = activeHeight
    ? ({ "--resume-stage-height": `${activeHeight}px` } as CSSProperties)
    : undefined;
  const resumeIsEmpty = hasCertificates && !hasResumeSections;

  return (
    <div
      ref={documentRef}
      className="resume-document"
      data-active-face={activeFace}
      data-resume-empty={resumeIsEmpty ? "true" : "false"}
      data-resume-document=""
      data-yaml-focus-path={resolvedFocusPath ?? undefined}
    >
      <article
        className="resume-card"
        data-resume-card=""
        data-resume-path="style"
        data-yaml-focus={resolvedFocusPath === "style" ? "true" : undefined}
      >
        <ResumeCardBar
          activeFace={activeFace}
          certificateCount={certificates.length}
          hasCertificates={hasCertificates}
          buttonRef={flipButtonRef}
          scrollProgress={scrollProgress}
          onFlip={
            hasCertificates
              ? () => flipTo(activeFace === "resume" ? "certificates" : "resume")
              : undefined
          }
        />
        <div
          ref={scrollRef}
          className="resume-card-scroll"
          data-resume-card-scroll=""
          onScroll={updateScrollProgress}
        >
          <div className="resume-flip-scene" style={flipCardStyle}>
            <div
              className="resume-flip-card"
              data-flipped={activeFace === "certificates"}
              data-resume-flip-card=""
            >
              <section
                ref={resumePanelRef}
                id="resume-face-resume"
                className="resume-panel resume-panel-resume resume-flip-face"
                data-resume-panel="resume"
                aria-label="简历章节"
                aria-hidden={activeFace !== "resume"}
                inert={activeFace !== "resume"}
              >
                <div className="resume-panel-body">
                  {!hasCertificates ? (
                    <ResumeProfileHeader
                      profile={profile}
                      links={profile.links ?? []}
                      focus={profile.focus ?? []}
                      resolveImage={resolveImage}
                    />
                  ) : null}

                  {next ? (
                    <ResumeNextView
                      metadata={next.metadata}
                      sections={displaySections}
                      closing={next.closing}
                      resolveImage={resolveImage}
                      focusPath={resolvedFocusPath}
                    />
                  ) : (
                    <ResumeEmptyState />
                  )}

                  {!hasCertificates && hasFooter ? (
                    <ResumeFooter
                      name={profile.name}
                      label={footerLabel}
                      email={footerEmail}
                      note={footerNote}
                    />
                  ) : null}
                </div>
              </section>

              {hasCertificates ? (
                <section
                  ref={certificatePanelRef}
                  id="resume-face-certificates"
                  className="resume-panel resume-panel-certificates resume-flip-face is-back"
                  data-resume-panel="certificates"
                  aria-labelledby="resume-profile-name"
                  aria-hidden={activeFace !== "certificates"}
                  inert={activeFace !== "certificates"}
                >
                  <div className="resume-panel-body">
                    <ResumeProfileHeader
                      profile={profile}
                      links={profile.links ?? []}
                      focus={profile.focus ?? []}
                      resolveImage={resolveImage}
                    />
                    <section className="resume-wall">
                      <header className="resume-wall-heading">
                        <div className="resume-wall-title-row">
                          <h2 id="resume-certificates-title" className="resume-wall-title">
                            证书墙
                          </h2>
                          <span className="resume-wall-count">
                            {String(certificates.length).padStart(2, "0")} ITEMS
                          </span>
                        </div>
                        <hr className="resume-rule" />
                        <p className="resume-wall-description">
                          自动 Bento 拼图，任意数量末尾对齐。点击任意证书查看大图。
                        </p>
                      </header>
                      <ResumeCertificateGrid
                        certificates={certificates}
                        resolveImage={resolveImage}
                      />
                    </section>
                    <ResumeFooter
                      name={profile.name}
                      label={footerLabel}
                      email={footerEmail}
                      note={footerNote}
                      archiveCount={certificates.length}
                    />
                  </div>
                </section>
              ) : null}
            </div>
          </div>
        </div>
      </article>
      <p className="resume-visually-hidden" aria-live="polite">
        {activeFace === "resume"
          ? resumeIsEmpty
            ? "正在显示 YAML 简历卡片"
            : "正在显示简历卡片"
          : "正在显示证书墙卡片"}
      </p>
    </div>
  );
});

function collectRenderedResumePaths(data: ResumeDocumentData) {
  const paths = new Set<string>(["style"]);
  const next = data.next;
  if (!next) return paths;
  paths.add("metadata");
  paths.add("metadata.name");
  for (const item of buildResumeMetadataItems(next.metadata)) {
    paths.add(`metadata.${item.key}`);
  }
  if (next.metadata.photo) paths.add("metadata.photo");
  if (next.closing?.text) paths.add("closing");
  next.sections.forEach((section, sectionIndex) => {
    const sectionPath = `sections.${sectionIndex}`;
    paths.add(sectionPath);
    if (section.title) paths.add(`${sectionPath}.title`);
    if (section.icon) paths.add(`${sectionPath}.icon`);
    if (section.description) paths.add(`${sectionPath}.description`);
    if (section.items && section.items.length > 0) {
      paths.add(`${sectionPath}.items`);
      collectRenderedBulletPaths(section.items, `${sectionPath}.items`, paths);
    }
    const entries = section.entries ?? [];
    if (entries.length > 0) {
      paths.add(`${sectionPath}.entries`);
      entries.forEach((entry, entryIndex) => {
        const entryPath = `${sectionPath}.entries.${entryIndex}`;
        paths.add(entryPath);
        if (entry.icon) paths.add(`${entryPath}.icon`);
        if (entry.title || entry.image) paths.add(`${entryPath}.title`);
        if (entry.subtitle) paths.add(`${entryPath}.subtitle`);
        if (entry.date) paths.add(`${entryPath}.date`);
        if (entry.description) paths.add(`${entryPath}.description`);
        if (!entry.image && entry.url) paths.add(`${entryPath}.url`);
        if (entry.items && entry.items.length > 0) {
          paths.add(`${entryPath}.items`);
          collectRenderedBulletPaths(entry.items, `${entryPath}.items`, paths);
        }
      });
    }
  });
  return paths;
}

function collectRenderedBulletPaths(
  items: ResumeDisplayBullet[],
  basePath: string,
  paths: Set<string>,
) {
  items.forEach((item, index) => {
    const itemPath = `${basePath}.${index}`;
    paths.add(itemPath);
    if (item.children && item.children.length > 0) {
      paths.add(`${itemPath}.label`);
      paths.add(`${itemPath}.children`);
      collectRenderedBulletPaths(item.children, `${itemPath}.children`, paths);
    }
  });
}

function resolveRenderedFocusPath(focusPath: string | null, renderedPaths: Set<string>) {
  if (!focusPath) return null;
  let candidate: string | null = focusPath;
  while (candidate) {
    if (renderedPaths.has(candidate)) return candidate;
    const separator = candidate.lastIndexOf(".");
    if (separator === -1) break;
    candidate = candidate.slice(0, separator);
  }
  return null;
}

function findResumeFocusTarget(root: HTMLElement, focusPath: string) {
  const targets = new Map<string, HTMLElement>();
  for (const node of root.querySelectorAll<HTMLElement>("[data-resume-path]")) {
    const path = node.getAttribute("data-resume-path");
    if (!path || targets.has(path)) continue;
    if (node.parentElement?.closest('[aria-hidden="true"]')) continue;
    targets.set(path, node);
  }
  let candidate: string | null = focusPath;
  while (candidate) {
    const target = targets.get(candidate);
    if (target) return { target, path: candidate };
    const separator = candidate.lastIndexOf(".");
    if (separator === -1) break;
    candidate = candidate.slice(0, separator);
  }
  return null;
}

function findResumeScrollViewport(target: HTMLElement) {
  let current = target.parentElement;
  while (current) {
    const style = getComputedStyle(current);
    if (
      (style.overflowY === "auto" || style.overflowY === "scroll") &&
      current.scrollHeight > current.clientHeight + 1
    ) {
      const rect = current.getBoundingClientRect();
      return {
        top: Math.max(rect.top, 0) + 16,
        bottom: Math.min(rect.bottom, window.innerHeight) - 24,
      };
    }
    current = current.parentElement;
  }
  return { top: 72, bottom: window.innerHeight - 24 };
}

function ResumeCardBar({
  activeFace,
  certificateCount,
  hasCertificates,
  buttonRef,
  scrollProgress,
  onFlip,
}: {
  activeFace: ResumeFace;
  certificateCount: number;
  hasCertificates: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  scrollProgress: number;
  onFlip?: () => void;
}) {
  const showingResume = activeFace === "resume";
  return (
    <header className="resume-card-bar">
      <div className="resume-card-id">
        <span className="resume-card-number">
          {hasCertificates ? (showingResume ? "01 / 02" : "02 / 02") : "01 / 01"}
        </span>
        <span className="resume-card-label">
          {showingResume ? "RESUME / 简历" : "CREDENTIALS / 证书墙"}
        </span>
      </div>
      <div className="resume-card-bar-actions">
        <div
          className="resume-scroll-ring"
          style={
            { "--resume-scroll-progress-angle": `${scrollProgress * 3.6}deg` } as CSSProperties
          }
          role="progressbar"
          aria-label="卡片滚动进度"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={scrollProgress}
          title={`滚动进度 ${scrollProgress}%`}
        >
          <span className="resume-scroll-ring-value" aria-hidden="true">
            {scrollProgress}%
          </span>
        </div>
        {onFlip ? (
          <button
            ref={buttonRef}
            type="button"
            className="resume-flip-button"
            onClick={onFlip}
            aria-controls={showingResume ? "resume-face-certificates" : "resume-face-resume"}
          >
            <Rotate3d className="resume-flip-icon" aria-hidden="true" />
            <span>{showingResume ? "翻到证书墙" : "翻回简历"}</span>
            {showingResume ? (
              <span className="resume-flip-meta">
                {String(certificateCount).padStart(2, "0")} 张
              </span>
            ) : null}
          </button>
        ) : null}
      </div>
    </header>
  );
}

function ResumeProfileHeader({
  profile,
  links,
  focus,
  resolveImage,
}: {
  profile: ResumeProfile;
  links: ResumeProfileLink[];
  focus: string[];
  resolveImage: (source: string) => string;
}) {
  return (
    <header className={`resume-profile-header${profile.avatar ? "" : " is-centered"}`}>
      <div className="resume-profile-main">
        <div className="resume-profile-kicker" aria-hidden="true">
          <span>PROFILE / 个人资料</span>
          {profile.latin ? <span>{profile.latin}</span> : null}
        </div>
        <h1 id="resume-profile-name" className="resume-name">
          {profile.name}
        </h1>
        {profile.latin ? <p className="resume-latin">{profile.latin}</p> : null}
        <p className="resume-role">{profile.role}</p>
        {profile.intro ? <p className="resume-intro">{profile.intro}</p> : null}
        {focus.length > 0 ? (
          <ul className="resume-focus" aria-label="关注方向">
            {focus.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : null}
        {links.length > 0 && !profile.avatar ? (
          <nav className="resume-links" aria-label="联系方式">
            {links.map((link) => (
              <a
                key={`${link.href}::${link.label}`}
                href={link.href}
                className="resume-contact-link"
                {...externalLinkProps(link.href)}
              >
                <ProfileLinkIcon icon={link.icon} />
                <span>{link.label}</span>
              </a>
            ))}
          </nav>
        ) : null}
      </div>
      {profile.avatar ? (
        <div
          className="resume-portrait-card"
          onPointerMove={updatePortraitPointer}
          onPointerLeave={resetPortraitPointer}
          onPointerCancel={resetPortraitPointer}
        >
          <div className="resume-portrait-rotator">
            <div className="resume-portrait-frame">
              <div className="resume-portrait-stage">
                <div className="resume-portrait-media">
                  {/* biome-ignore lint/performance/noImgElement: decrypted resume images are data URLs with unknown dimensions */}
                  <img
                    src={resolveImage(profile.avatar)}
                    alt={profile.avatarAlt || profile.name}
                    className="resume-portrait-image"
                    decoding="async"
                    draggable={false}
                  />
                </div>
                <span className="resume-portrait-orbit" aria-hidden="true" />
                <span className="resume-portrait-corner" aria-hidden="true">
                  <span className="resume-portrait-status" />
                  PORTRAIT / 001
                </span>
              </div>
            </div>
            {links.length > 0 ? (
              <nav className="resume-id-links" aria-label="资料卡联系方式">
                {links.map((link) => (
                  <a
                    key={`${link.href}::${link.label}`}
                    href={link.href}
                    className="resume-id-link"
                    {...externalLinkProps(link.href)}
                  >
                    <ProfileLinkIcon icon={link.icon} />
                    <span>{link.label}</span>
                  </a>
                ))}
              </nav>
            ) : null}
            <span className="resume-portrait-glare" aria-hidden="true" />
          </div>
        </div>
      ) : null}
    </header>
  );
}

function ResumeFooter({
  name,
  label,
  email,
  note,
  archiveCount,
}: {
  name: string;
  label?: string;
  email?: string;
  note?: string;
  archiveCount?: number;
}) {
  const hasMain = Boolean(label || email || note);
  return (
    <footer className="resume-footer">
      {hasMain ? (
        <div className="resume-footer-main">
          {label || email ? (
            <p className="resume-footer-label">
              {label ? <span>{label}</span> : null}
              {email ? (
                <a href={`mailto:${email}`} {...externalLinkProps(`mailto:${email}`)}>
                  {email}
                </a>
              ) : null}
            </p>
          ) : null}
          {note ? <p className="resume-footer-note">{note}</p> : null}
        </div>
      ) : null}
      <div className="resume-footer-meta">
        <span>
          {archiveCount === undefined
            ? name
            : `${name} · ARCHIVE / ${String(archiveCount).padStart(2, "0")} ITEMS`}
        </span>
        <span>STATIC / AES-256-GCM / WEB CRYPTO</span>
      </div>
    </footer>
  );
}

function ResumeExperienceEntry({
  item,
  resolveImage,
  path,
  focusPath,
}: {
  item: ResumeDisplayEntry;
  resolveImage: (source: string) => string;
  path: string;
  focusPath?: string | null;
}) {
  const displayTitle = item.title || (item.image ? "图片预览" : "");
  const hasHeader = Boolean(displayTitle || item.subtitle || item.date || item.icon);
  return (
    <article
      className="resume-entry"
      data-resume-path={path}
      data-yaml-focus={focusPath === path ? "true" : undefined}
    >
      {hasHeader ? (
        <div className="resume-entry-head">
          <div className="resume-entry-heading">
            {item.icon || displayTitle ? (
              <div className="resume-entry-title-group">
                {item.icon ? (
                  <ResumeIcon
                    name={item.icon}
                    className="resume-entry-icon"
                    path={`${path}.icon`}
                    focused={focusPath === `${path}.icon`}
                  />
                ) : null}
                {displayTitle ? (
                  item.image ? (
                    <ResumeEntryImageTitle
                      title={displayTitle}
                      image={item.image}
                      url={item.url}
                      resolveImage={resolveImage}
                      path={`${path}.title`}
                      focused={focusPath === `${path}.title`}
                    />
                  ) : (
                    <h3
                      className="resume-entry-title"
                      data-resume-path={`${path}.title`}
                      data-yaml-focus={focusPath === `${path}.title` ? "true" : undefined}
                    >
                      <ResumeRichText text={displayTitle} />
                    </h3>
                  )
                ) : null}
                {item.subtitle && displayTitle ? (
                  <span
                    className="resume-entry-subtitle resume-entry-role"
                    data-resume-path={`${path}.subtitle`}
                    data-yaml-focus={focusPath === `${path}.subtitle` ? "true" : undefined}
                  >
                    <span className="resume-entry-role-separator" aria-hidden="true">
                      ·
                    </span>
                    <span>
                      <ResumeRichText text={item.subtitle} />
                    </span>
                  </span>
                ) : null}
              </div>
            ) : null}
            {item.subtitle && !displayTitle ? (
              <p
                className="resume-entry-subtitle"
                data-resume-path={`${path}.subtitle`}
                data-yaml-focus={focusPath === `${path}.subtitle` ? "true" : undefined}
              >
                <ResumeRichText text={item.subtitle} />
              </p>
            ) : null}
          </div>
          {item.date ? (
            <span
              className="resume-entry-date"
              data-resume-path={`${path}.date`}
              data-yaml-focus={focusPath === `${path}.date` ? "true" : undefined}
            >
              {item.date}
            </span>
          ) : null}
        </div>
      ) : null}
      {item.description ? (
        <p
          className="resume-entry-description"
          data-resume-path={`${path}.description`}
          data-yaml-focus={focusPath === `${path}.description` ? "true" : undefined}
        >
          <ResumeRichText text={item.description} />
        </p>
      ) : null}
      {item.items && item.items.length > 0 ? (
        <ResumeBulletList items={item.items} path={`${path}.items`} focusPath={focusPath} />
      ) : null}
      {!item.image && item.url ? (
        <a
          href={item.url}
          className="resume-inline-link"
          data-resume-path={`${path}.url`}
          data-yaml-focus={focusPath === `${path}.url` ? "true" : undefined}
          {...externalLinkProps(item.url)}
        >
          <span>{displayUrl(item.url)}</span>
          <ExternalLink className="resume-inline-icon" aria-hidden="true" />
        </a>
      ) : null}
    </article>
  );
}

function ResumeBulletList({
  items,
  depth = 0,
  path,
  focusPath,
}: {
  items: ResumeDisplayBullet[];
  depth?: number;
  path: string;
  focusPath?: string | null;
}) {
  return (
    <ul
      className={`resume-highlights${depth > 0 ? " is-child-list" : ""}`}
      data-resume-path={path}
      data-yaml-focus={focusPath === path ? "true" : undefined}
    >
      {items.map((item, index) => {
        const itemPath = `${path}.${index}`;
        if (item.children && item.children.length > 0) {
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: decrypted resume content is immutable
              key={`${item.label ?? item.text ?? ""}::${index}`}
              className={`resume-bullet-group${depth > 0 ? " is-nested-group" : ""}`}
              data-resume-path={itemPath}
              data-yaml-focus={focusPath === itemPath ? "true" : undefined}
            >
              <p
                className="resume-bullet-label"
                data-resume-path={`${itemPath}.label`}
                data-yaml-focus={focusPath === `${itemPath}.label` ? "true" : undefined}
              >
                <ResumeRichText text={item.label ?? item.text ?? ""} />
              </p>
              <ResumeBulletList
                items={item.children}
                depth={depth + 1}
                path={`${itemPath}.children`}
                focusPath={focusPath}
              />
            </li>
          );
        }
        return (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: decrypted resume content is immutable
            key={`${item.label ?? item.text ?? ""}::${index}`}
            className={depth > 0 ? "is-nested" : undefined}
            data-resume-path={itemPath}
            data-yaml-focus={focusPath === itemPath ? "true" : undefined}
          >
            <ResumeRichText text={item.label ?? item.text ?? ""} />
          </li>
        );
      })}
    </ul>
  );
}

function ResumeIcon({
  name,
  className,
  path,
  focused = false,
}: {
  name: string;
  className?: string;
  path?: string;
  focused?: boolean;
}) {
  return <ResumeGlyph name={name} className={className} path={path} focused={focused} />;
}

function ResumeGlyph({
  name,
  className,
  path,
  focused = false,
}: {
  name: string;
  className?: string;
  path?: string;
  focused?: boolean;
}) {
  const iconifyAsset = useResumeIconAsset(name);
  if (!iconifyAsset) return null;
  return (
    <svg
      aria-hidden="true"
      className={className}
      data-resume-path={path}
      data-yaml-focus={focused ? "true" : undefined}
      focusable="false"
      height="1em"
      viewBox={iconifyAsset.viewBox}
      width="1em"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: Iconify SVG is validated and sanitized before encryption.
      dangerouslySetInnerHTML={{ __html: iconifyAsset.body }}
    />
  );
}

function useResumeIconAsset(name: string) {
  const assets = useContext(ResumeIconAssetsContext);
  const normalized = isResumeIconifyIconName(name) ? normalizeResumeIconifyIconName(name) : null;
  const embedded = normalized ? assets[normalized] : undefined;
  const [resolved, setResolved] = useState<{
    id: string;
    asset: ResumeIconifyAsset | null;
  } | null>(null);

  useEffect(() => {
    if (!normalized || embedded || process.env.NODE_ENV !== "development") return;
    if (devResumeIconCache.has(normalized)) return;

    let active = true;
    void loadDevResumeIcon(normalized).then((asset) => {
      if (!active || !asset) return;
      setResolved({ id: normalized, asset });
    });
    return () => {
      active = false;
    };
  }, [embedded, normalized]);

  if (embedded) return embedded;
  if (!normalized) return null;
  if (devResumeIconCache.has(normalized)) return devResumeIconCache.get(normalized) ?? null;
  return resolved?.id === normalized ? resolved.asset : null;
}

function loadDevResumeIcon(name: string): Promise<ResumeIconifyAsset | null> {
  if (devResumeIconCache.has(name)) {
    return Promise.resolve(devResumeIconCache.get(name) ?? null);
  }
  const pending = devResumeIconRequests.get(name);
  if (pending) return pending;

  const request = fetch(`/api/dev-resume/icon/?name=${encodeURIComponent(name)}`, {
    cache: "no-store",
    credentials: "same-origin",
  })
    .then(async (response) => {
      if (!response.ok) return null;
      const value: unknown = await response.json().catch(() => null);
      const asset = parseResumeIconifyAsset(value);
      if (!asset) return null;
      devResumeIconCache.set(name, asset);
      return asset;
    })
    .catch(() => null)
    .finally(() => {
      devResumeIconRequests.delete(name);
    });
  devResumeIconRequests.set(name, request);
  return request;
}

function ResumeEntryImageTitle({
  title,
  image,
  url,
  resolveImage,
  path,
  focused = false,
}: {
  title: string;
  image: string;
  url?: string;
  resolveImage: (source: string) => string;
  path?: string;
  focused?: boolean;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewStyle, setPreviewStyle] = useState<CSSProperties | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const skipNextFocusPreviewRef = useRef(false);

  const cancelPreviewClose = useCallback(() => {
    if (closeTimerRef.current === null) return;
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }, []);

  const showPreview = useCallback(() => {
    if (skipNextFocusPreviewRef.current) {
      skipNextFocusPreviewRef.current = false;
      return;
    }
    cancelPreviewClose();
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const width = Math.min(320, Math.max(220, window.innerWidth - 24));
    const left = Math.min(Math.max(12, rect.left), Math.max(12, window.innerWidth - width - 12));
    const estimatedHeight = 224;
    const placementAbove =
      rect.bottom + estimatedHeight + 20 > window.innerHeight && rect.top > estimatedHeight + 20;
    setPreviewStyle(
      placementAbove
        ? { left, width, bottom: window.innerHeight - rect.top + 8 }
        : { left, width, top: rect.bottom + 8 },
    );
    setPreviewOpen(true);
  }, [cancelPreviewClose]);

  const hidePreviewSoon = useCallback(() => {
    cancelPreviewClose();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setPreviewOpen(false);
    }, 140);
  }, [cancelPreviewClose]);

  const closePreview = useCallback(() => {
    cancelPreviewClose();
    setPreviewOpen(false);
  }, [cancelPreviewClose]);

  useEffect(() => {
    if (!previewOpen) return;
    const dismiss = () => setPreviewOpen(false);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [previewOpen]);

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    },
    [],
  );

  const openDialog = () => {
    closePreview();
    setDialogOpen(true);
  };

  const closeDialog = useCallback(() => {
    setDialogOpen(false);
    skipNextFocusPreviewRef.current = true;
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!dialogOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeDialog();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (previousOverflow) document.body.style.overflow = previousOverflow;
      else document.body.style.removeProperty("overflow");
      window.cancelAnimationFrame(frame);
    };
  }, [closeDialog, dialogOpen]);

  const imageSource = resolveImage(image);

  return (
    <div
      className="resume-entry-image-title"
      data-resume-path={path}
      data-yaml-focus={focused ? "true" : undefined}
    >
      <h3 className="resume-entry-title">
        <button
          ref={triggerRef}
          type="button"
          className="resume-entry-title-button"
          aria-haspopup="dialog"
          aria-expanded={dialogOpen}
          aria-label={`查看 ${title} 图片预览`}
          onClick={openDialog}
          onMouseEnter={showPreview}
          onMouseLeave={hidePreviewSoon}
          onFocus={showPreview}
          onBlur={hidePreviewSoon}
        >
          <ResumeRichText text={title} />
        </button>
      </h3>

      {previewOpen && previewStyle && typeof document !== "undefined"
        ? createPortal(
            <div ref={previewRef} className="resume-title-preview" style={previewStyle}>
              <button
                type="button"
                className="resume-title-preview-image"
                onClick={openDialog}
                aria-label={`打开 ${title} 大图`}
                onMouseEnter={cancelPreviewClose}
                onMouseLeave={hidePreviewSoon}
                onFocus={cancelPreviewClose}
                onBlur={hidePreviewSoon}
              >
                {!imageLoaded && !imageError ? (
                  <span className="resume-title-preview-placeholder" aria-hidden="true" />
                ) : null}
                {imageError ? (
                  <span className="resume-title-preview-error">图片无法预览</span>
                ) : (
                  // biome-ignore lint/performance/noImgElement: decrypted resume images are data URLs with unknown dimensions
                  <img
                    src={imageSource}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    data-loaded={imageLoaded ? "true" : "false"}
                    onLoad={() => {
                      setImageLoaded(true);
                      setImageError(false);
                    }}
                    onError={() => {
                      setImageError(true);
                      setImageLoaded(false);
                    }}
                  />
                )}
              </button>
              {url ? (
                <a
                  href={url}
                  className="resume-title-preview-link"
                  {...externalLinkProps(url)}
                  aria-label={`打开 ${title} 链接`}
                  onMouseEnter={cancelPreviewClose}
                  onMouseLeave={hidePreviewSoon}
                  onFocus={cancelPreviewClose}
                  onBlur={hidePreviewSoon}
                >
                  <ExternalLink aria-hidden="true" />
                </a>
              ) : null}
            </div>,
            document.body,
          )
        : null}

      {dialogOpen && typeof document !== "undefined"
        ? createPortal(
            <div
              className="resume-lightbox"
              role="dialog"
              aria-modal="true"
              aria-label={`${title} 图片预览`}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) closeDialog();
              }}
            >
              <div className="resume-lightbox-shell">
                <header className="resume-lightbox-head">
                  <div className="resume-lightbox-copy">
                    <span className="resume-lightbox-index">RESUME / IMAGE</span>
                    <h2>
                      <ResumeRichText text={title} />
                    </h2>
                  </div>
                  <div className="resume-lightbox-actions">
                    {url ? (
                      <a className="resume-lightbox-link" href={url} {...externalLinkProps(url)}>
                        <span>查看链接</span>
                        <ExternalLink aria-hidden="true" />
                      </a>
                    ) : null}
                    <button
                      ref={closeButtonRef}
                      type="button"
                      className="resume-icon-button resume-lightbox-close"
                      onClick={closeDialog}
                      aria-label="关闭图片预览"
                    >
                      <X aria-hidden="true" />
                    </button>
                  </div>
                </header>
                <div className="resume-lightbox-stage resume-lightbox-stage-single">
                  {imageError ? (
                    <p className="resume-lightbox-fallback">图片无法预览</p>
                  ) : (
                    // biome-ignore lint/performance/noImgElement: decrypted resume images are data URLs with unknown dimensions
                    <img
                      className="resume-lightbox-image"
                      src={imageSource}
                      alt={`${title} 配图`}
                      onLoad={() => setImageLoaded(true)}
                      onError={() => setImageError(true)}
                    />
                  )}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function MetadataItemIcon({ icon }: { icon: ResumeMetadataIcon }) {
  switch (icon) {
    case "user":
      return <User className="resume-contact-icon" aria-hidden="true" />;
    case "phone":
      return <Phone className="resume-contact-icon" aria-hidden="true" />;
    case "mail":
      return <Mail className="resume-contact-icon" aria-hidden="true" />;
    case "github":
      return <GitHubIcon className="resume-contact-icon" />;
    case "globe":
      return <Globe className="resume-contact-icon" aria-hidden="true" />;
  }
}

function ResumeCertificateGrid({
  certificates,
  resolveImage,
}: {
  certificates: ResumeCertificate[];
  resolveImage: (source: string) => string;
}) {
  const layout = useMemo(() => buildResumeBentoLayout(certificates.length), [certificates.length]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [lightboxClosing, setLightboxClosing] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const lightboxClosingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const lightboxOpen = lightboxIndex !== null;
  const currentCertificate = lightboxIndex === null ? null : (certificates[lightboxIndex] ?? null);

  const finishCloseLightbox = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    lightboxClosingRef.current = false;
    setLightboxClosing(false);
    setLightboxIndex(null);
    window.requestAnimationFrame(() => openerRef.current?.focus());
  }, []);

  const closeLightbox = useCallback(() => {
    if (lightboxClosingRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finishCloseLightbox();
      return;
    }
    lightboxClosingRef.current = true;
    setLightboxClosing(true);
    closeTimerRef.current = window.setTimeout(finishCloseLightbox, 200);
  }, [finishCloseLightbox]);

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (lightboxIndex !== null && lightboxIndex >= certificates.length) {
      finishCloseLightbox();
    }
  }, [certificates.length, finishCloseLightbox, lightboxIndex]);

  useEffect(() => {
    if (!lightboxOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (lightboxClosingRef.current) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeLightbox();
        return;
      }
      if (certificates.length < 2) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setLightboxIndex((current) =>
          current === null ? current : (current - 1 + certificates.length) % certificates.length,
        );
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setLightboxIndex((current) =>
          current === null ? current : (current + 1) % certificates.length,
        );
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (previousOverflow) document.body.style.overflow = previousOverflow;
      else document.body.style.removeProperty("overflow");
      window.cancelAnimationFrame(frame);
    };
  }, [certificates.length, closeLightbox, lightboxOpen]);

  const openCertificate = (index: number, opener: HTMLElement) => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    lightboxClosingRef.current = false;
    setLightboxClosing(false);
    openerRef.current = opener;
    setLightboxIndex(index);
  };

  const stepCertificate = (offset: number) => {
    setLightboxIndex((current) =>
      current === null ? current : (current + offset + certificates.length) % certificates.length,
    );
  };

  return (
    <>
      <div className="resume-bento" data-resume-bento="">
        {certificates.map((certificate, index) => {
          const placement = layout[index];
          if (!placement) return null;
          const featured = placement.colSpan >= 6 && placement.rowSpan >= 2;
          const tabletWide = certificates.length % 2 === 1 && index === certificates.length - 1;
          return (
            <article
              key={`${certificate.image}::${certificate.title}`}
              className={[
                "resume-bento-item",
                featured ? "is-featured" : "",
                placement.contain ? "is-contain" : "",
                tabletWide ? "is-tablet-wide" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              style={bentoStyle(placement)}
            >
              <button
                type="button"
                className="resume-cert-open"
                onClick={(event) => openCertificate(index, event.currentTarget)}
                aria-label={`查看证书大图：${certificate.title}`}
              >
                {/* biome-ignore lint/performance/noImgElement: decrypted certificate scans are embedded data URLs */}
                <img
                  src={resolveImage(certificate.image)}
                  alt=""
                  className="resume-cert-image"
                  decoding="async"
                />
                <span className="resume-cert-scrim" aria-hidden="true" />
                <span className="resume-cert-caption">
                  <span className="resume-cert-kicker">
                    {certificate.subtitle || certificate.date || "CREDENTIAL"}
                  </span>
                  <span className="resume-cert-title">{certificate.title}</span>
                  {certificate.subtitle && certificate.date ? (
                    <span className="resume-cert-date">{certificate.date}</span>
                  ) : null}
                </span>
                <span className="resume-cert-expand" aria-hidden="true">
                  <Maximize2 />
                </span>
              </button>
              {certificate.url ? (
                <a
                  href={certificate.url}
                  className="resume-cert-link"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`查看 ${certificate.title} 的凭证链接`}
                >
                  <ExternalLink aria-hidden="true" />
                </a>
              ) : null}
            </article>
          );
        })}
      </div>

      {lightboxOpen && currentCertificate && typeof document !== "undefined"
        ? createPortal(
            <div
              className="resume-lightbox"
              data-state={lightboxClosing ? "closing" : "open"}
              role="dialog"
              aria-modal="true"
              aria-label={`${currentCertificate.title} 证书预览`}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) closeLightbox();
              }}
            >
              <div className="resume-lightbox-shell">
                <header className="resume-lightbox-head">
                  <div className="resume-lightbox-copy">
                    <span className="resume-lightbox-index">
                      {String((lightboxIndex ?? 0) + 1).padStart(2, "0")} /{" "}
                      {String(certificates.length).padStart(2, "0")}
                    </span>
                    <h2>{currentCertificate.title}</h2>
                    <p>
                      {[currentCertificate.subtitle, currentCertificate.date]
                        .filter(Boolean)
                        .join(" · ") || "CERTIFICATE"}
                    </p>
                  </div>
                  <div className="resume-lightbox-actions">
                    {currentCertificate.url ? (
                      <a
                        className="resume-lightbox-link"
                        href={currentCertificate.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <span>查看凭证</span>
                        <ExternalLink aria-hidden="true" />
                      </a>
                    ) : null}
                    <button
                      ref={closeButtonRef}
                      type="button"
                      className="resume-icon-button resume-lightbox-close"
                      onClick={closeLightbox}
                      aria-label="关闭证书大图"
                    >
                      <X aria-hidden="true" />
                    </button>
                  </div>
                </header>
                <div className="resume-lightbox-stage">
                  {certificates.length > 1 ? (
                    <button
                      type="button"
                      className="resume-lightbox-nav"
                      onClick={() => stepCertificate(-1)}
                      aria-label="上一张证书"
                    >
                      <ChevronLeft aria-hidden="true" />
                    </button>
                  ) : null}
                  {/* biome-ignore lint/performance/noImgElement: decrypted certificate scans are embedded data URLs */}
                  <img
                    className="resume-lightbox-image"
                    src={resolveImage(currentCertificate.image)}
                    alt={currentCertificate.title}
                  />
                  {certificates.length > 1 ? (
                    <button
                      type="button"
                      className="resume-lightbox-nav"
                      onClick={() => stepCertificate(1)}
                      aria-label="下一张证书"
                    >
                      <ChevronRight aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function ResumeSections({
  sections,
  resolveImage,
  focusPath,
}: {
  sections: ResumeDisplaySection[];
  resolveImage: (source: string) => string;
  focusPath?: string | null;
}) {
  return (
    <>
      {sections.map((section, sectionIndex) => {
        const sectionId = `resume-section-${sectionIndex + 1}`;
        const hasTitle = Boolean(section.title);
        const sectionPath = `sections.${sectionIndex}`;
        return (
          <section
            // biome-ignore lint/suspicious/noArrayIndexKey: decrypted resume content is immutable
            key={`${section.title}::${section.description ?? ""}::${sectionIndex}`}
            className="resume-history"
            aria-labelledby={hasTitle ? sectionId : undefined}
            data-resume-path={sectionPath}
            data-yaml-focus={focusPath === sectionPath ? "true" : undefined}
          >
            {hasTitle ? (
              <>
                <div className="resume-history-heading">
                  {section.icon ? (
                    <ResumeIcon
                      name={section.icon}
                      className="resume-section-icon"
                      path={`${sectionPath}.icon`}
                      focused={focusPath === `${sectionPath}.icon`}
                    />
                  ) : null}
                  <h2
                    id={sectionId}
                    className="resume-history-title"
                    data-resume-path={`${sectionPath}.title`}
                    data-yaml-focus={focusPath === `${sectionPath}.title` ? "true" : undefined}
                  >
                    <ResumeRichText text={section.title} />
                  </h2>
                </div>
                <hr className="resume-rule" />
              </>
            ) : null}
            {section.description ? (
              <p
                className="resume-history-description"
                data-resume-path={`${sectionPath}.description`}
                data-yaml-focus={focusPath === `${sectionPath}.description` ? "true" : undefined}
              >
                <ResumeRichText text={section.description} />
              </p>
            ) : null}
            {section.items && section.items.length > 0 ? (
              <ResumeBulletList
                items={section.items}
                path={`${sectionPath}.items`}
                focusPath={focusPath}
              />
            ) : null}
            {section.entries.length > 0 ? (
              <div
                className="resume-history-list"
                data-resume-path={`${sectionPath}.entries`}
                data-yaml-focus={focusPath === `${sectionPath}.entries` ? "true" : undefined}
              >
                {section.entries.map((item, itemIndex) => (
                  <ResumeExperienceEntry
                    // biome-ignore lint/suspicious/noArrayIndexKey: decrypted resume content is immutable
                    key={`${item.title}::${item.subtitle ?? ""}::${item.date ?? ""}::${item.url ?? ""}::${itemIndex}`}
                    item={item}
                    resolveImage={resolveImage}
                    path={`${sectionPath}.entries.${itemIndex}`}
                    focusPath={focusPath}
                  />
                ))}
              </div>
            ) : null}
          </section>
        );
      })}
    </>
  );
}

const ResumeNextView = memo(function ResumeNextView({
  metadata,
  sections,
  closing,
  resolveImage,
  focusPath,
}: {
  metadata: ResumeNextMetadata;
  sections: ResumeDisplaySection[];
  closing?: ResumeNextClosing;
  resolveImage: (source: string) => string;
  focusPath?: string | null;
}) {
  return (
    <div className="resume-next-view" data-resume-next="">
      <ResumeNextHeader metadata={metadata} resolveImage={resolveImage} focusPath={focusPath} />
      {sections.length > 0 ? (
        <ResumeSections sections={sections} resolveImage={resolveImage} focusPath={focusPath} />
      ) : (
        <ResumeNextEmptyState />
      )}
      {closing?.text ? (
        <p
          className="resume-next-closing"
          data-resume-path="closing"
          data-yaml-focus={focusPath === "closing" ? "true" : undefined}
        >
          <ResumeRichText text={closing.text} />
        </p>
      ) : null}
    </div>
  );
});

function ResumeNextHeader({
  metadata,
  resolveImage,
  focusPath,
}: {
  metadata: ResumeNextMetadata;
  resolveImage: (source: string) => string;
  focusPath?: string | null;
}) {
  const contactItems = buildResumeMetadataItems(metadata);
  return (
    <header
      className={`resume-next-header${metadata.photo ? "" : " is-centered"}`}
      data-resume-path="metadata"
      data-yaml-focus={focusPath === "metadata" ? "true" : undefined}
    >
      <div className="resume-next-header-main">
        <h1
          className="resume-next-name"
          data-resume-path="metadata.name"
          data-yaml-focus={focusPath === "metadata.name" ? "true" : undefined}
        >
          {metadata.name}
        </h1>
        {contactItems.length > 0 ? (
          <div className="resume-next-meta">
            {contactItems.map((item) => {
              const content = (
                <>
                  <MetadataItemIcon icon={item.icon} />
                  <span>{item.label}</span>
                </>
              );
              return item.href ? (
                <a
                  key={item.key}
                  href={item.href}
                  className="resume-next-meta-item"
                  data-resume-path={`metadata.${item.key}`}
                  data-yaml-focus={focusPath === `metadata.${item.key}` ? "true" : undefined}
                  {...externalLinkProps(item.href)}
                >
                  {content}
                </a>
              ) : (
                <span
                  key={item.key}
                  className="resume-next-meta-item"
                  data-resume-path={`metadata.${item.key}`}
                  data-yaml-focus={focusPath === `metadata.${item.key}` ? "true" : undefined}
                >
                  {content}
                </span>
              );
            })}
          </div>
        ) : null}
      </div>
      {metadata.photo ? (
        <div
          className="resume-next-photo"
          data-resume-path="metadata.photo"
          data-yaml-focus={focusPath === "metadata.photo" ? "true" : undefined}
        >
          {/* biome-ignore lint/performance/noImgElement: decrypted resume images are data URLs with unknown dimensions */}
          <img src={resolveImage(metadata.photo)} alt={metadata.name} decoding="async" />
        </div>
      ) : null}
    </header>
  );
}

function ResumeNextEmptyState() {
  const showEditorLink = process.env.NODE_ENV === "development";
  return (
    <div className="resume-empty resume-next-empty" data-resume-empty-slot="">
      <span className="resume-next-empty-icon" aria-hidden="true">
        <FileText />
      </span>
      <div className="resume-next-empty-copy">
        <p className="resume-next-empty-title">还没有简历章节</p>
        {showEditorLink ? (
          <p>
            在 <code>content/resume.yaml</code> 的 <code>sections</code> 中配置 <code>entries</code>{" "}
            或 <code>items</code> 后，会渲染在这里。
          </p>
        ) : (
          <p>更多经历整理中。</p>
        )}
      </div>
      {showEditorLink ? (
        <a className="resume-empty-action" href="/resume/edit/?file=resume">
          <span>编辑 resume.yaml</span>
          <ArrowUpRight aria-hidden="true" />
        </a>
      ) : null}
    </div>
  );
}

function nextSectionsToDisplay(sections: ResumeNextSection[]): ResumeDisplaySection[] {
  return sections.map((section) => ({
    title: section.title,
    description: section.description,
    icon: section.icon,
    items: section.items,
    entries: (section.entries ?? []).map((item) => ({
      title: item.title ?? "",
      subtitle: item.subtitle,
      date: item.date,
      description: item.description,
      icon: item.icon,
      items: item.items,
      url: item.url,
      image: item.image,
    })),
  }));
}

function ResumeEmptyState() {
  const showEditorLink = process.env.NODE_ENV === "development";
  return (
    <div className="resume-empty" data-resume-empty-slot="">
      <span className="resume-empty-icon" aria-hidden="true">
        <FileText />
      </span>
      <p className="resume-empty-kicker">YAML / RESUME</p>
      <h2 className="resume-empty-title">简历章节</h2>
      {showEditorLink ? (
        <>
          <p className="resume-empty-copy">
            在 <code>content/resume.yaml</code> 中配置 <code>metadata</code> 与{" "}
            <code>sections</code> 后，会按 Next-Resume 结构渲染在这里。
          </p>
          <a className="resume-empty-action" href="/resume/edit/?file=resume">
            <span>编辑 resume.yaml</span>
            <ArrowUpRight aria-hidden="true" />
          </a>
        </>
      ) : (
        <p className="resume-empty-copy">更多经历整理中。</p>
      )}
    </div>
  );
}

function ResumeRichText({ text }: { text: string }) {
  if (!text) return null;
  return <>{renderResumeRichText(text, 0)}</>;
}

function renderResumeRichText(text: string, depth: number): ReactNode[] {
  if (depth > MAX_RICH_TEXT_DEPTH) return [text];
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let key = 0;

  for (const match of text.matchAll(RICH_TEXT_TOKEN_PATTERN)) {
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(text.slice(cursor, index));
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={`strong-${depth}-${key++}`}>
          {renderResumeRichText(token.slice(2, -2), depth + 1)}
        </strong>,
      );
    } else if (token.startsWith("[")) {
      const link = RICH_TEXT_LINK_PATTERN.exec(token);
      if (link) {
        const [, label, href] = link;
        if (isSafeRichLink(href)) {
          nodes.push(
            <a
              key={`link-${depth}-${key++}`}
              href={href}
              className="resume-rich-link"
              {...externalLinkProps(href)}
            >
              {renderResumeRichText(label, depth + 1)}
            </a>,
          );
        } else {
          nodes.push(renderResumeRichText(label, depth + 1));
        }
      } else {
        nodes.push(token);
      }
    } else {
      const iconName = readInlineResumeIconToken(token);
      if (iconName) {
        nodes.push(
          <ResumeGlyph
            key={`icon-${depth}-${key++}`}
            name={iconName}
            className="resume-rich-icon"
          />,
        );
      } else {
        nodes.push(token);
      }
    }
    cursor = index + token.length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function isSafeRichLink(href: string) {
  return /^(?:https?:|mailto:|tel:)/i.test(href) || href.startsWith("/");
}

function ProfileLinkIcon({ icon }: { icon: ResumeProfileLink["icon"] }) {
  return <ResumeGlyph name={icon} className="resume-contact-icon" />;
}

function bentoStyle(placement: ResumeBentoPlacement): CSSProperties {
  return {
    "--bento-col-start": placement.colStart,
    "--bento-col-span": placement.colSpan,
    "--bento-row-start": placement.rowStart,
    "--bento-row-span": placement.rowSpan,
  } as CSSProperties;
}

const portraitPointerResetTimers = new WeakMap<HTMLDivElement, number>();

function updatePortraitPointer(event: ReactPointerEvent<HTMLDivElement>) {
  if (event.pointerType === "touch") return;
  const card = event.currentTarget;
  const pendingReset = portraitPointerResetTimers.get(card);
  if (pendingReset !== undefined) {
    window.clearTimeout(pendingReset);
    portraitPointerResetTimers.delete(card);
  }
  const rect = card.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
  card.dataset.portraitActive = "true";
  card.style.setProperty("--portrait-pointer-x", `${(x * 100).toFixed(1)}%`);
  card.style.setProperty("--portrait-pointer-y", `${(y * 100).toFixed(1)}%`);
  card.style.setProperty("--portrait-tilt-x", `${((0.5 - y) * 16).toFixed(2)}deg`);
  card.style.setProperty("--portrait-tilt-y", `${((x - 0.5) * 20).toFixed(2)}deg`);
  card.style.setProperty("--portrait-shadow-x", `${((0.5 - x) * 18).toFixed(1)}px`);
  card.style.setProperty("--portrait-shadow-y", `${((0.5 - y) * 14).toFixed(1)}px`);
}

function resetPortraitPointer(event: ReactPointerEvent<HTMLDivElement>) {
  const card = event.currentTarget;
  card.dataset.portraitActive = "false";
  card.style.setProperty("--portrait-tilt-x", "0deg");
  card.style.setProperty("--portrait-tilt-y", "0deg");
  card.style.setProperty("--portrait-shadow-x", "0px");
  card.style.setProperty("--portrait-shadow-y", "0px");
  const pendingReset = portraitPointerResetTimers.get(card);
  if (pendingReset !== undefined) window.clearTimeout(pendingReset);
  const resetDelay = window.setTimeout(() => {
    portraitPointerResetTimers.delete(card);
    if (card.dataset.portraitActive === "true") return;
    card.style.setProperty("--portrait-pointer-x", "50%");
    card.style.setProperty("--portrait-pointer-y", "50%");
  }, 260);
  portraitPointerResetTimers.set(card, resetDelay);
}

function externalLinkProps(href: string) {
  return /^https?:\/\//i.test(href) ? { target: "_blank", rel: "noopener noreferrer" } : {};
}

function displayUrl(href: string) {
  try {
    const url = new URL(href);
    return `${url.hostname}${url.pathname === "/" ? "" : url.pathname}`;
  } catch {
    return href;
  }
}
