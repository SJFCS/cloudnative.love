"use client";

import { type FocusEvent as ReactFocusEvent, useEffect, useRef, useState } from "react";
import {
  RESUME_FONT_OPTIONS,
  RESUME_STYLE_LIMITS,
  type ResumeFontFamilyStyle,
  type ResumeFontSizeStyle,
  type ResumeNextStyle,
} from "@/lib/resume-style.mjs";
import { StyleRange } from "./resume-style-sliders";

type FontSizeKey = keyof ResumeFontSizeStyle;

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
  const [activeFocus, setActiveFocus] = useState<FontSizeKey | null>(null);
  const activeItem = activeFocus
    ? (FONT_SIZE_ITEMS.find((item) => item.key === activeFocus) ?? null)
    : null;
  const zhOption = findFontOption("zh", style.fontFamily.zh);
  const enOption = findFontOption("en", style.fontFamily.en);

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
          <span>英文优先，中文自动回退</span>
        </div>
        <div className="resume-dev-font-family-grid">
          <label className="resume-dev-font-field">
            <span className="resume-dev-font-field-label">中文字体</span>
            <select
              className="resume-dev-font-select"
              value={style.fontFamily.zh}
              onChange={(event) => onChangeFontFamily("zh", event.currentTarget.value)}
              disabled={disabled}
            >
              {RESUME_FONT_OPTIONS.zh.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <span className="resume-dev-font-field-hint">{zhOption.description}</span>
          </label>
          <label className="resume-dev-font-field">
            <span className="resume-dev-font-field-label">英文字体</span>
            <select
              className="resume-dev-font-select"
              value={style.fontFamily.en}
              onChange={(event) => onChangeFontFamily("en", event.currentTarget.value)}
              disabled={disabled}
            >
              {RESUME_FONT_OPTIONS.en.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <span className="resume-dev-font-field-hint">{enOption.description}</span>
          </label>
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

function findFontOption(key: keyof ResumeFontFamilyStyle, id: string) {
  const options = RESUME_FONT_OPTIONS[key];
  return options.find((option) => option.id === id) ?? options[0];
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
