"use client";

import {
  type CSSProperties,
  type ChangeEvent as ReactChangeEvent,
  type FocusEvent as ReactFocusEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  isResumeStyleValueAtDefault,
  quantizeResumeStyleValue,
  RESUME_STYLE_LIMITS,
  type ResumeLineHeightStyle,
  type ResumeNextStyle,
  type ResumeStyleNumberLimit,
  resumeStyleValuesEqual,
  snapResumeStyleValue,
} from "@/lib/resume-style.mjs";

type ResumeStyleControlKey = "pageWidth" | "name" | "entryInfo" | "sectionTitle" | "body" | "list";

const CONTROL_META: Record<ResumeStyleControlKey, { label: string; hint: string }> = {
  pageWidth: { label: "页面宽度", hint: "整张卡片与长页 PDF 宽度" },
  name: { label: "主标题", hint: "姓名标题行高" },
  entryInfo: { label: "辅助与条目", hint: "联系方式、日期、副标题与条目标题行高" },
  sectionTitle: { label: "栏目标题", hint: "教育背景、技能、工作经历等栏目标题行高" },
  body: { label: "正文说明", hint: "章节说明、条目描述与结尾文字行高" },
  list: { label: "列表内容", hint: "技能与经历列表项行高" },
};

const CONTROL_SELECTORS: Record<ResumeStyleControlKey, string> = {
  pageWidth: ".resume-card",
  name: ".resume-next-name, .resume-name",
  entryInfo: [
    ".resume-entry-title",
    ".resume-next-meta-item",
    ".resume-entry-subtitle",
    ".resume-entry-date",
    ".resume-profile-kicker",
    ".resume-latin",
    ".resume-contact-link",
    ".resume-focus li",
    ".resume-id-link",
  ].join(", "),
  sectionTitle: [
    ".resume-history-title",
    ".resume-wall-title",
    ".resume-role",
    ".resume-empty-title",
    ".resume-next-empty-title",
  ].join(", "),
  body: [
    ".resume-history-description",
    ".resume-entry-description",
    ".resume-next-closing",
    ".resume-intro",
    ".resume-wall-description",
    ".resume-footer-note",
    ".resume-empty-copy",
    ".resume-next-empty-copy p:not(.resume-next-empty-title)",
  ].join(", "),
  list: ".resume-highlights li:not(.resume-bullet-group), .resume-bullet-label",
};

const STYLE_FOCUS_ATTRIBUTE = "data-resume-style-focus";
const SLIDER_THUMB_SIZE = 14;
const SLIDER_SNAP_ENTER_PX = 3;
const SLIDER_SNAP_RELEASE_PX = 5;
const SLIDER_SNAP_RELEASE_MULTIPLIER = 1.5;
const SLIDER_THUMB_GRAB_PADDING = 2;

const ENTRY_INFO_LIMITS: ResumeStyleNumberLimit = {
  min: Math.max(
    RESUME_STYLE_LIMITS.lineHeight.meta.min,
    RESUME_STYLE_LIMITS.lineHeight.entryTitle.min,
  ),
  max: Math.min(
    RESUME_STYLE_LIMITS.lineHeight.meta.max,
    RESUME_STYLE_LIMITS.lineHeight.entryTitle.max,
  ),
  step: RESUME_STYLE_LIMITS.lineHeight.meta.step,
  default: RESUME_STYLE_LIMITS.lineHeight.meta.default,
};

const LINE_HEIGHT_CONTROL_KEYS = [
  "name",
  "entryInfo",
  "sectionTitle",
  "body",
  "list",
] as const satisfies ReadonlyArray<Exclude<ResumeStyleControlKey, "pageWidth">>;

export function ResumeStyleSliders({
  style,
  disabled = false,
  onChangePageWidth,
  onChangeLineHeight,
  onChangeEntryInfo,
  onCommit,
}: {
  style: ResumeNextStyle;
  disabled?: boolean;
  onChangePageWidth: (value: number) => void;
  onChangeLineHeight: (key: keyof ResumeLineHeightStyle, value: number) => void;
  onChangeEntryInfo: (value: number) => void;
  onCommit?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeControl, setActiveControl] = useState<ResumeStyleControlKey | null>(null);

  useEffect(() => {
    const root = containerRef.current?.closest<HTMLElement>(".resume-root");
    if (!root) return;
    if (!activeControl) {
      root.removeAttribute(STYLE_FOCUS_ATTRIBUTE);
      return;
    }

    root.setAttribute(STYLE_FOCUS_ATTRIBUTE, activeControl);
    let cancelled = false;
    const frame = window.requestAnimationFrame(() => {
      if (cancelled) return;
      revealFocusTarget(root, activeControl);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      root.removeAttribute(STYLE_FOCUS_ATTRIBUTE);
    };
  }, [activeControl]);

  const sliderHandlers = (key: ResumeStyleControlKey) => ({
    onFocus: () => setActiveControl(key),
    onKeyDown: () => {
      setActiveControl(key);
    },
    onBlur: (event: ReactFocusEvent<HTMLInputElement>) => {
      const nextTarget = event.relatedTarget;
      if (nextTarget instanceof Node && containerRef.current?.contains(nextTarget)) return;
      setActiveControl((current) => (current === key ? null : current));
    },
  });

  const activeMeta = activeControl ? CONTROL_META[activeControl] : null;

  return (
    <div ref={containerRef} className="resume-style-sliders">
      <p
        className={`resume-style-slider-legend${activeControl ? " is-active" : ""}`}
        role="status"
        aria-live="polite"
      >
        <span className="resume-style-slider-legend-dot" aria-hidden="true" />
        <span>
          {activeMeta && activeControl
            ? `正在标记：${activeMeta.label}（${activeMeta.hint}）· 当前 ${formatControlValue(activeControl, style)}`
            : "拖动或点选滑块，简历中对应区域会高亮标记"}
        </span>
      </p>
      <div className="resume-style-slider-grid">
        <label
          className={`resume-style-slider${activeControl === "pageWidth" ? " is-active" : ""}`}
          title="控制网页与长页 PDF；A4 保持标准纸张"
        >
          <span className="resume-style-slider-head">
            <span className="resume-style-slider-label">页面宽度</span>
            <output className="resume-style-slider-value">{style.pageWidth}px</output>
          </span>
          <StyleRange
            limits={RESUME_STYLE_LIMITS.pageWidth}
            value={style.pageWidth}
            ariaLabel="页面宽度"
            ariaValueText={`${style.pageWidth} 像素`}
            onChange={(value) => {
              setActiveControl("pageWidth");
              onChangePageWidth(value);
            }}
            onCommit={onCommit}
            onPointerActivate={() => setActiveControl("pageWidth")}
            {...sliderHandlers("pageWidth")}
            disabled={disabled}
          />
        </label>
        {LINE_HEIGHT_CONTROL_KEYS.map((key) => {
          const meta = CONTROL_META[key];
          if (key === "entryInfo") {
            const metaValue = style.lineHeight.meta;
            const entryTitleValue = style.lineHeight.entryTitle;
            const mismatched = !resumeStyleValuesEqual(metaValue, entryTitleValue);
            const atDefault =
              resumeStyleValuesEqual(metaValue, ENTRY_INFO_LIMITS.default) &&
              resumeStyleValuesEqual(entryTitleValue, ENTRY_INFO_LIMITS.default);
            const displayValue = mismatched
              ? `${formatLineHeight(metaValue)} / ${formatLineHeight(entryTitleValue)}`
              : formatLineHeight(metaValue);
            return (
              <label
                key={key}
                className={`resume-style-slider${activeControl === key ? " is-active" : ""}`}
                title={`${meta.hint}（两项同步调整）；A4 保持固定紧凑排版`}
              >
                <span className="resume-style-slider-head">
                  <span className="resume-style-slider-label">{meta.label}</span>
                  <output className="resume-style-slider-value">{displayValue}</output>
                </span>
                <StyleRange
                  limits={ENTRY_INFO_LIMITS}
                  value={metaValue}
                  atDefault={atDefault}
                  ariaLabel={`${meta.label}行高`}
                  ariaValueText={
                    mismatched
                      ? `${formatLineHeight(metaValue)} 与 ${formatLineHeight(entryTitleValue)}，拖动后同步`
                      : formatLineHeight(metaValue)
                  }
                  onChange={(value) => {
                    setActiveControl(key);
                    onChangeEntryInfo(value);
                  }}
                  onCommit={onCommit}
                  onPointerActivate={() => setActiveControl(key)}
                  {...sliderHandlers(key)}
                  disabled={disabled}
                />
              </label>
            );
          }

          const value = style.lineHeight[key];
          const limits = RESUME_STYLE_LIMITS.lineHeight[key];
          return (
            <label
              key={key}
              className={`resume-style-slider${activeControl === key ? " is-active" : ""}`}
              title={`${meta.hint}；A4 保持固定紧凑排版`}
            >
              <span className="resume-style-slider-head">
                <span className="resume-style-slider-label">{meta.label}</span>
                <output className="resume-style-slider-value">{formatLineHeight(value)}</output>
              </span>
              <StyleRange
                limits={limits}
                value={value}
                ariaLabel={`${meta.label}行高`}
                ariaValueText={formatLineHeight(value)}
                onChange={(nextValue) => {
                  setActiveControl(key);
                  onChangeLineHeight(key, nextValue);
                }}
                onCommit={onCommit}
                onPointerActivate={() => setActiveControl(key)}
                {...sliderHandlers(key)}
                disabled={disabled}
              />
            </label>
          );
        })}
      </div>
    </div>
  );
}

export type StyleRangeProps = {
  value: number;
  limits: ResumeStyleNumberLimit;
  atDefault?: boolean;
  disabled?: boolean;
  ariaLabel: string;
  ariaValueText: string;
  onChange: (value: number) => void;
  onCommit?: () => void;
  onPointerActivate: () => void;
  onFocus: () => void;
  onBlur: (event: ReactFocusEvent<HTMLInputElement>) => void;
  onKeyDown: () => void;
};

interface SliderDragState {
  pointerId: number;
  rectLeft: number;
  usableWidth: number;
  grabOffsetX: number;
  initialValue: number;
  snappedValue: number;
  emittedValue: number;
  pendingValue: number | null;
  frame: number | null;
  snapRadius: number;
  releaseRadius: number;
}

export function StyleRange({
  value,
  limits,
  atDefault: atDefaultOverride,
  disabled = false,
  ariaLabel,
  ariaValueText,
  onChange,
  onCommit,
  onPointerActivate,
  onFocus,
  onBlur,
  onKeyDown,
}: StyleRangeProps) {
  const controlRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<SliderDragState | null>(null);
  const onChangeRef = useRef(onChange);
  const onCommitRef = useRef(onCommit);
  const onPointerActivateRef = useRef(onPointerActivate);
  const finishDragRef = useRef<() => void>(() => undefined);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const displayValue = dragValue ?? value;
  const latestValueRef = useRef(displayValue);
  latestValueRef.current = displayValue;

  onChangeRef.current = onChange;
  onCommitRef.current = onCommit;
  onPointerActivateRef.current = onPointerActivate;

  useEffect(
    () => () => {
      const drag = dragRef.current;
      if (drag && drag.frame !== null) {
        window.cancelAnimationFrame(drag.frame);
      }
      dragRef.current = null;
    },
    [],
  );

  function applyDragValue(nextValue: number) {
    const drag = dragRef.current;
    if (!drag || nextValue === drag.snappedValue) return;
    drag.snappedValue = nextValue;
    drag.pendingValue = nextValue;
    latestValueRef.current = nextValue;
    setDragValue(nextValue);
    if (drag.frame !== null) return;

    drag.frame = window.requestAnimationFrame(() => {
      const activeDrag = dragRef.current;
      if (!activeDrag) return;
      activeDrag.frame = null;
      const pending = activeDrag.pendingValue;
      if (pending === null) return;
      activeDrag.pendingValue = null;
      activeDrag.emittedValue = pending;
      onChangeRef.current(pending);
    });
  }

  function finishDrag(pointerId?: number) {
    const drag = dragRef.current;
    if (!drag || (pointerId !== undefined && drag.pointerId !== pointerId)) return;
    dragRef.current = null;
    const control = controlRef.current;
    if (control && drag.pointerId !== undefined) {
      releasePointerCapture(control, drag.pointerId);
    }
    if (drag.frame !== null) {
      window.cancelAnimationFrame(drag.frame);
      drag.frame = null;
    }
    const pending = drag.pendingValue;
    if (pending !== null && pending !== drag.emittedValue) {
      drag.emittedValue = pending;
      latestValueRef.current = pending;
      onChangeRef.current(pending);
    }
    setDragValue(null);
    if (drag.snappedValue !== drag.initialValue) onCommitRef.current?.();
  }
  finishDragRef.current = () => finishDrag();

  useEffect(() => {
    const handleWindowBlur = () => finishDragRef.current();
    window.addEventListener("blur", handleWindowBlur);
    return () => window.removeEventListener("blur", handleWindowBlur);
  }, []);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (disabled || event.button !== 0 || event.isPrimary === false) return;
    const control = controlRef.current;
    if (!control) return;
    const rect = control.getBoundingClientRect();
    if (rect.width <= 0) return;

    event.preventDefault();
    onPointerActivateRef.current();
    inputRef.current?.focus({ preventScroll: true });

    const usableWidth = Math.max(1, rect.width - SLIDER_THUMB_SIZE);
    const currentValue = latestValueRef.current;
    const thumbCenterX =
      rect.left + SLIDER_THUMB_SIZE / 2 + toSliderRatio(currentValue, limits) * usableWidth;
    const grabbingThumb =
      Math.abs(event.clientX - thumbCenterX) <= SLIDER_THUMB_SIZE / 2 + SLIDER_THUMB_GRAB_PADDING;
    const grabOffsetX = grabbingThumb ? event.clientX - thumbCenterX : 0;
    const { snapRadius, releaseRadius } = resolveSnapRadii(limits, usableWidth);
    const drag: SliderDragState = {
      pointerId: event.pointerId,
      rectLeft: rect.left,
      usableWidth,
      grabOffsetX,
      initialValue: currentValue,
      snappedValue: currentValue,
      emittedValue: currentValue,
      pendingValue: null,
      frame: null,
      snapRadius,
      releaseRadius,
    };
    dragRef.current = drag;
    capturePointer(control, event.pointerId);
    setDragValue(currentValue);

    if (!grabbingThumb) {
      const rawValue = valueFromClientX(event.clientX, drag, limits);
      const nextValue = snapResumeStyleValue(rawValue, limits, {
        currentValue,
        snapRadius,
        releaseRadius,
      });
      applyDragValue(nextValue);
    }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const rawValue = valueFromClientX(event.clientX, drag, limits);
    const nextValue = snapResumeStyleValue(rawValue, limits, {
      currentValue: drag.snappedValue,
      snapRadius: drag.snapRadius,
      releaseRadius: drag.releaseRadius,
    });
    applyDragValue(nextValue);
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    finishDrag(event.pointerId);
  }

  function handleNativeChange(event: ReactChangeEvent<HTMLInputElement>) {
    if (disabled) return;
    const rawValue = Number(event.currentTarget.value);
    if (!Number.isFinite(rawValue)) return;
    const currentValue = latestValueRef.current;
    const controlWidth = controlRef.current?.getBoundingClientRect().width ?? 0;
    const { snapRadius, releaseRadius } = resolveSnapRadii(
      limits,
      Math.max(1, controlWidth - SLIDER_THUMB_SIZE),
    );
    const nextValue = snapResumeStyleValue(rawValue, limits, {
      currentValue,
      keyboard: true,
      snapRadius,
      releaseRadius,
    });
    if (nextValue === currentValue) {
      event.currentTarget.value = String(currentValue);
      return;
    }
    latestValueRef.current = nextValue;
    onChangeRef.current(nextValue);
    onCommitRef.current?.();
  }

  const controlStyle = {
    "--resume-slider-ratio": String(toSliderRatio(displayValue, limits)),
    "--resume-slider-default": String(toSliderRatio(limits.default, limits)),
  } as CSSProperties;
  const atDefault = atDefaultOverride ?? isResumeStyleValueAtDefault(displayValue, limits);
  return (
    <div
      ref={controlRef}
      className={`resume-style-slider-control${dragValue !== null ? " is-dragging" : ""}`}
      style={controlStyle}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={(event) => finishDrag(event.pointerId)}
    >
      <span className="resume-style-slider-track" aria-hidden="true" />
      <span className="resume-style-slider-thumb" aria-hidden="true" />
      <span
        className={`resume-style-slider-default${atDefault ? " is-current" : ""}`}
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="range"
        className="resume-style-slider-native"
        min={limits.min}
        max={limits.max}
        step={limits.step}
        value={displayValue}
        disabled={disabled}
        onChange={handleNativeChange}
        onFocus={onFocus}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        aria-label={ariaLabel}
        aria-valuetext={ariaValueText}
      />
    </div>
  );
}

function capturePointer(control: HTMLElement, pointerId: number) {
  try {
    control.setPointerCapture(pointerId);
  } catch {
    return;
  }
}

function releasePointerCapture(control: HTMLElement, pointerId: number) {
  try {
    if (control.hasPointerCapture(pointerId)) control.releasePointerCapture(pointerId);
  } catch {
    return;
  }
}

function resolveSnapRadii(limits: ResumeStyleNumberLimit, usableWidth: number) {
  const valuePerPixel = (limits.max - limits.min) / Math.max(1, usableWidth);
  const snapRadius = Math.max(limits.step, valuePerPixel * SLIDER_SNAP_ENTER_PX);
  const releaseRadius = Math.max(
    snapRadius * SLIDER_SNAP_RELEASE_MULTIPLIER,
    valuePerPixel * SLIDER_SNAP_RELEASE_PX,
  );
  return { snapRadius, releaseRadius };
}

function valueFromClientX(clientX: number, drag: SliderDragState, limits: ResumeStyleNumberLimit) {
  const offset = clientX - drag.grabOffsetX - drag.rectLeft - SLIDER_THUMB_SIZE / 2;
  const ratio = Math.min(1, Math.max(0, offset / drag.usableWidth));
  return quantizeResumeStyleValue(limits.min + ratio * (limits.max - limits.min), limits);
}

function toSliderRatio(value: number, limits: ResumeStyleNumberLimit) {
  const span = limits.max - limits.min;
  if (span <= 0) return 0;
  return Math.min(1, Math.max(0, (value - limits.min) / span));
}

function formatControlValue(key: ResumeStyleControlKey, style: ResumeNextStyle) {
  if (key === "pageWidth") return `${style.pageWidth}px`;
  if (key === "entryInfo") {
    const metaValue = style.lineHeight.meta;
    const entryTitleValue = style.lineHeight.entryTitle;
    return resumeStyleValuesEqual(metaValue, entryTitleValue)
      ? formatLineHeight(metaValue)
      : `${formatLineHeight(metaValue)} / ${formatLineHeight(entryTitleValue)}`;
  }
  return formatLineHeight(style.lineHeight[key]);
}

function revealFocusTarget(root: HTMLElement, key: ResumeStyleControlKey) {
  const selector = CONTROL_SELECTORS[key];
  const elements = [...root.querySelectorAll<HTMLElement>(selector)].filter(isVisiblyRendered);
  if (elements.length === 0) return;
  if (elements.some(isInsideViewport)) return;

  const target = elements[0];
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  target.scrollIntoView({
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
  const scroller = element.closest<HTMLElement>(".resume-editor-preview-scroll");
  const rect = element.getBoundingClientRect();
  if (scroller) {
    const bounds = scroller.getBoundingClientRect();
    return (
      rect.bottom > bounds.top + 12 &&
      rect.top < bounds.bottom - 12 &&
      rect.right > bounds.left &&
      rect.left < bounds.right
    );
  }
  const toolbar = document.querySelector<HTMLElement>(".resume-toolbar");
  const topInset = Math.max(12, (toolbar?.getBoundingClientRect().bottom ?? 0) + 12);
  return (
    rect.bottom > topInset &&
    rect.top < window.innerHeight - 12 &&
    rect.right > 0 &&
    rect.left < window.innerWidth
  );
}

function formatLineHeight(value: number) {
  return String(Math.round(value * 100) / 100);
}
