export const RESUME_STYLE_LIMITS = Object.freeze({
  pageWidth: Object.freeze({ min: 720, max: 920, step: 4, default: 840, integer: true }),
  lineHeight: Object.freeze({
    name: Object.freeze({ min: 0.5, max: 1.8, step: 0.01, default: 1.15 }),
    meta: Object.freeze({ min: 0.5, max: 2.2, step: 0.01, default: 1.5 }),
    sectionTitle: Object.freeze({ min: 0.5, max: 2, step: 0.01, default: 1.3 }),
    entryTitle: Object.freeze({ min: 0.5, max: 2, step: 0.01, default: 1.5 }),
    body: Object.freeze({ min: 0.5, max: 2.4, step: 0.01, default: 1.75 }),
    list: Object.freeze({ min: 0.5, max: 2.4, step: 0.01, default: 1.75 }),
  }),
  fontSize: Object.freeze({
    name: Object.freeze({ min: 24, max: 60, step: 1, default: 36 }),
    meta: Object.freeze({ min: 11, max: 24, step: 1, default: 16 }),
    sectionTitle: Object.freeze({ min: 16, max: 36, step: 1, default: 22 }),
    entryTitle: Object.freeze({ min: 13, max: 28, step: 1, default: 18 }),
    entrySubtitle: Object.freeze({ min: 11, max: 24, step: 1, default: 15 }),
    entryDate: Object.freeze({ min: 9, max: 18, step: 1, default: 13 }),
    body: Object.freeze({ min: 11, max: 24, step: 1, default: 16 }),
    description: Object.freeze({ min: 10, max: 22, step: 1, default: 14 }),
    list: Object.freeze({ min: 11, max: 24, step: 1, default: 16 }),
    closing: Object.freeze({ min: 10, max: 20, step: 1, default: 14 }),
  }),
});

export const RESUME_LINE_HEIGHT_KEYS = Object.freeze(Object.keys(RESUME_STYLE_LIMITS.lineHeight));
export const RESUME_FONT_SIZE_KEYS = Object.freeze(Object.keys(RESUME_STYLE_LIMITS.fontSize));
export const RESUME_FONT_SIZE_VARIABLES = Object.freeze({
  name: "--resume-fs-name",
  meta: "--resume-fs-meta",
  sectionTitle: "--resume-fs-section-title",
  entryTitle: "--resume-fs-entry-title",
  entrySubtitle: "--resume-fs-entry-subtitle",
  entryDate: "--resume-fs-entry-date",
  body: "--resume-fs-body",
  description: "--resume-fs-description",
  list: "--resume-fs-list",
  closing: "--resume-fs-closing",
});
export const RESUME_FONT_KEYS = Object.freeze(["zh", "en"]);
export const RESUME_FONT_OPTIONS = Object.freeze({
  zh: Object.freeze([
    Object.freeze({
      id: "yahei",
      label: "微软雅黑",
      description: "Microsoft YaHei / 本地黑体回退",
      family:
        '"Microsoft YaHei", "Microsoft YaHei UI", "Heiti SC", "STHeiti", "WenQuanYi Micro Hei", "Droid Sans Fallback", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Noto Sans SC", sans-serif',
      generic: "sans-serif",
    }),
    Object.freeze({
      id: "system-serif",
      label: "宋体",
      description: "本机宋体 / 衬线字体",
      family: 'ui-serif, "Songti SC", "STSong", "SimSun", "Noto Serif SC", serif',
      generic: "serif",
    }),
    Object.freeze({
      id: "kaiti",
      label: "楷体",
      description: "本机楷体字体",
      family: '"Resume Kaiti", "Kaiti SC", "STKaiti", "KaiTi", "BiauKai"',
      generic: "serif",
    }),
    Object.freeze({
      id: "fangsong",
      label: "仿宋",
      description: "本机仿宋字体，缺失回退宋体",
      family: '"FangSong", "STFangsong", "FangSong_GB2312", "Noto Serif SC"',
      generic: "serif",
    }),
    Object.freeze({
      id: "system-mono",
      label: "等宽",
      description: "本机等宽字体",
      family:
        '"Maple Mono NF CN", "Sarasa Mono SC", "Noto Sans Mono CJK SC", ui-monospace, "SFMono-Regular", Menlo, Consolas, "PingFang SC", "Microsoft YaHei", monospace',
      generic: "monospace",
    }),
  ]),
  en: Object.freeze([
    Object.freeze({
      id: "system-sans",
      label: "无衬线",
      description: "本机无衬线字体",
      family: '"Helvetica Neue", Arial, "Segoe UI", "Liberation Sans"',
      generic: "sans-serif",
    }),
    Object.freeze({
      id: "system-serif",
      label: "衬线",
      description: "本机衬线字体",
      family: 'Georgia, Cambria, "Times New Roman", "Liberation Serif"',
      generic: "serif",
    }),
    Object.freeze({
      id: "maple-mono",
      label: "Maple Mono",
      description: "Maple Mono NF / Maple Mono",
      family: '"Maple Mono NF", "Maple Mono", "SFMono-Regular", "Menlo", "Consolas"',
      generic: "monospace",
    }),
    Object.freeze({
      id: "mono",
      label: "JetBrains Mono",
      description: "JetBrains Mono / Nerd Font / Menlo",
      family:
        '"JetBrains Mono", "JetBrainsMono Nerd Font", "JetBrainsMono NL Nerd Font", "JetBrainsMono NF", "JetBrainsMonoNL NF", "SFMono-Regular", "Menlo", "Consolas"',
      generic: "monospace",
    }),
    Object.freeze({
      id: "system-mono",
      label: "等宽",
      description: "本机等宽字体",
      family: '"SFMono-Regular", Menlo, Consolas, "Liberation Mono"',
      generic: "monospace",
    }),
  ]),
});

const RESUME_DEFAULT_FONT_IDS = Object.freeze({ zh: "yahei", en: "system-sans" });
const RESUME_STYLE_SNAP_MIN_STEPS = 2;
const RESUME_STYLE_SNAP_RANGE_RATIO = 0.02;
const RESUME_STYLE_SNAP_RELEASE_MULTIPLIER = 1.6;
const RESUME_STYLE_VALUE_EPSILON = 1e-6;

export function createDefaultResumeStyle() {
  return {
    pageWidth: RESUME_STYLE_LIMITS.pageWidth.default,
    lineHeight: Object.fromEntries(
      RESUME_LINE_HEIGHT_KEYS.map((key) => [key, RESUME_STYLE_LIMITS.lineHeight[key].default]),
    ),
    fontFamily: { ...RESUME_DEFAULT_FONT_IDS },
    fontSize: Object.fromEntries(
      RESUME_FONT_SIZE_KEYS.map((key) => [key, RESUME_STYLE_LIMITS.fontSize[key].default]),
    ),
  };
}

export function normalizeResumeStyle(value) {
  const fallback = createDefaultResumeStyle();
  if (!value || typeof value !== "object" || Array.isArray(value)) return fallback;

  const pageWidth = normalizeStyleNumber(
    value.pageWidth,
    RESUME_STYLE_LIMITS.pageWidth,
    fallback.pageWidth,
  );
  const inputLineHeight =
    value.lineHeight && typeof value.lineHeight === "object" && !Array.isArray(value.lineHeight)
      ? value.lineHeight
      : {};
  const lineHeight = Object.fromEntries(
    RESUME_LINE_HEIGHT_KEYS.map((key) => [
      key,
      normalizeStyleNumber(
        inputLineHeight[key],
        RESUME_STYLE_LIMITS.lineHeight[key],
        fallback.lineHeight[key],
      ),
    ]),
  );
  const inputFontFamily =
    value.fontFamily && typeof value.fontFamily === "object" && !Array.isArray(value.fontFamily)
      ? value.fontFamily
      : {};
  const fontFamily = Object.fromEntries(
    RESUME_FONT_KEYS.map((key) => [
      key,
      normalizeFontFamilyId(inputFontFamily[key], key, fallback.fontFamily[key]),
    ]),
  );
  const inputFontSize =
    value.fontSize && typeof value.fontSize === "object" && !Array.isArray(value.fontSize)
      ? value.fontSize
      : {};
  const fontSize = Object.fromEntries(
    RESUME_FONT_SIZE_KEYS.map((key) => [
      key,
      normalizeStyleNumber(
        inputFontSize[key],
        RESUME_STYLE_LIMITS.fontSize[key],
        fallback.fontSize[key],
      ),
    ]),
  );
  return { pageWidth, lineHeight, fontFamily, fontSize };
}

export function quantizeResumeStyleValue(value, limits) {
  if (typeof value !== "number" || !Number.isFinite(value)) return limits.default;
  const clamped = Math.min(limits.max, Math.max(limits.min, value));
  const steps = Math.round((clamped - limits.min) / limits.step);
  const quantized = limits.min + steps * limits.step;
  const decimals = Math.max(3, decimalsForStep(limits.step));
  return Number(Math.min(limits.max, Math.max(limits.min, quantized)).toFixed(decimals));
}

export function resumeStyleValuesEqual(first, second, epsilon = RESUME_STYLE_VALUE_EPSILON) {
  return (
    typeof first === "number" &&
    typeof second === "number" &&
    Number.isFinite(first) &&
    Number.isFinite(second) &&
    Math.abs(first - second) <= epsilon
  );
}

export function resumeStylesEqual(first, second) {
  const normalizedFirst = normalizeResumeStyle(first);
  const normalizedSecond = normalizeResumeStyle(second);
  return (
    resumeStyleValuesEqual(normalizedFirst.pageWidth, normalizedSecond.pageWidth) &&
    RESUME_LINE_HEIGHT_KEYS.every((key) =>
      resumeStyleValuesEqual(normalizedFirst.lineHeight[key], normalizedSecond.lineHeight[key]),
    ) &&
    RESUME_FONT_KEYS.every(
      (key) => normalizedFirst.fontFamily[key] === normalizedSecond.fontFamily[key],
    ) &&
    RESUME_FONT_SIZE_KEYS.every((key) =>
      resumeStyleValuesEqual(normalizedFirst.fontSize[key], normalizedSecond.fontSize[key]),
    )
  );
}

export function isResumeStyleValueAtDefault(value, limits) {
  return resumeStyleValuesEqual(value, limits.default);
}

export function snapResumeStyleValue(value, limits, options = {}) {
  if (typeof value !== "number" || !Number.isFinite(value)) return limits.default;
  const clamped = Math.min(limits.max, Math.max(limits.min, value));
  const currentValue =
    typeof options.currentValue === "number" && Number.isFinite(options.currentValue)
      ? options.currentValue
      : clamped;
  const atDefault = isResumeStyleValueAtDefault(currentValue, limits);
  const defaultSnapRadius = Math.max(
    limits.step * RESUME_STYLE_SNAP_MIN_STEPS,
    (limits.max - limits.min) * RESUME_STYLE_SNAP_RANGE_RATIO,
  );
  const snapRadius = Math.max(
    0,
    typeof options.snapRadius === "number" && Number.isFinite(options.snapRadius)
      ? options.snapRadius
      : defaultSnapRadius,
  );
  const releaseRadius = Math.max(
    snapRadius,
    typeof options.releaseRadius === "number" && Number.isFinite(options.releaseRadius)
      ? options.releaseRadius
      : snapRadius * RESUME_STYLE_SNAP_RELEASE_MULTIPLIER,
  );
  const distance = Math.abs(clamped - limits.default);
  const isInside = (radius) => distance <= radius + RESUME_STYLE_VALUE_EPSILON;

  if (options.keyboard) {
    if (atDefault) return clamped;
    const stepDirection = Math.sign(clamped - currentValue);
    const defaultDirection = Math.sign(limits.default - currentValue);
    if (stepDirection === 0 || defaultDirection === 0 || stepDirection !== defaultDirection) {
      return clamped;
    }
    return isInside(snapRadius) ? limits.default : clamped;
  }

  return isInside(atDefault ? releaseRadius : snapRadius) ? limits.default : clamped;
}

export function buildResumeStyleVariables(style) {
  const resolved = normalizeResumeStyle(style);
  const variables = {
    "--resume-page-width": `${resolved.pageWidth}px`,
    "--resume-font-en": findFontOption("en", resolved.fontFamily.en).family,
    "--resume-font-zh": findFontOption("zh", resolved.fontFamily.zh).family,
    "--resume-font-generic": findFontOption("zh", resolved.fontFamily.zh).generic,
    "--resume-lh-name": String(resolved.lineHeight.name),
    "--resume-lh-meta": String(resolved.lineHeight.meta),
    "--resume-lh-section": String(resolved.lineHeight.sectionTitle),
    "--resume-lh-entry": String(resolved.lineHeight.entryTitle),
    "--resume-lh-body": String(resolved.lineHeight.body),
    "--resume-lh-list": String(resolved.lineHeight.list),
  };
  for (const key of RESUME_FONT_SIZE_KEYS) {
    variables[RESUME_FONT_SIZE_VARIABLES[key]] = `${formatNumber(resolved.fontSize[key])}px`;
  }
  return variables;
}

export function updateResumeStyleYaml(source, style) {
  if (typeof source !== "string") throw new TypeError("Resume YAML source must be a string.");
  const normalized = normalizeResumeStyle(style);
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  const block = [
    "style:",
    `  pageWidth: ${formatNumber(normalized.pageWidth)}`,
    "  lineHeight:",
    ...RESUME_LINE_HEIGHT_KEYS.map(
      (key) => `    ${key}: ${formatNumber(normalized.lineHeight[key])}`,
    ),
    "  fontFamily:",
    ...RESUME_FONT_KEYS.map((key) => `    ${key}: ${normalized.fontFamily[key]}`),
    "  fontSize:",
    ...RESUME_FONT_SIZE_KEYS.map((key) => `    ${key}: ${formatNumber(normalized.fontSize[key])}`),
  ];
  const endsWithNewline = source.endsWith("\n");
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const styleIndex = lines.findIndex((line) => /^style\s*:/.test(line));

  if (styleIndex === -1) {
    const trimmed = source.replace(/[ \t\r\n]+$/g, "");
    const body = trimmed
      ? `${trimmed}${newline}${newline}${block.join(newline)}`
      : block.join(newline);
    return `${body}${newline}`;
  }

  let end = styleIndex + 1;
  while (end < lines.length && (/^[ \t]+/.test(lines[end]) || lines[end].trim() === "")) {
    end += 1;
  }
  const result = [...lines.slice(0, styleIndex), ...block];
  const trailing = lines.slice(end);
  if (trailing.length > 0) result.push("", ...trailing);
  return result.join(newline) + (endsWithNewline ? newline : "");
}

function normalizeStyleNumber(value, limits, fallback) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  if (limits.integer && !Number.isInteger(value)) return fallback;
  if (value < limits.min || value > limits.max) return fallback;
  return value;
}

function normalizeFontFamilyId(value, key, fallback) {
  if (typeof value !== "string") return fallback;
  return RESUME_FONT_OPTIONS[key].some((option) => option.id === value) ? value : fallback;
}

function findFontOption(key, id) {
  return RESUME_FONT_OPTIONS[key].find((option) => option.id === id) ?? RESUME_FONT_OPTIONS[key][0];
}

function formatNumber(value) {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)));
}

function decimalsForStep(step) {
  const text = String(step);
  if (text.includes("e-")) {
    const [coefficient, exponent] = text.split("e-");
    const fractional = coefficient.split(".")[1]?.length ?? 0;
    return fractional + Number(exponent);
  }
  return text.split(".")[1]?.length ?? 0;
}
