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
export const RESUME_FONT_CATEGORY_OPTIONS = Object.freeze([
  Object.freeze({ id: "sans-serif", label: "无衬线" }),
  Object.freeze({ id: "serif", label: "衬线" }),
  Object.freeze({ id: "monospace", label: "等宽" }),
  Object.freeze({ id: "handwriting", label: "手写" }),
  Object.freeze({ id: "display", label: "标题" }),
  Object.freeze({ id: "other", label: "其他" }),
]);
export const RESUME_FONT_SCRIPT_OPTIONS = Object.freeze([
  Object.freeze({ id: "zh", label: "中文" }),
  Object.freeze({ id: "en", label: "西文" }),
  Object.freeze({ id: "other", label: "其他" }),
  Object.freeze({ id: "all", label: "全部" }),
]);
export const RESUME_FONT_PRESETS = Object.freeze({
  zh: Object.freeze([
    "PingFang SC",
    "Microsoft YaHei",
    "Hiragino Sans GB",
    "Heiti SC",
    "Songti SC",
    "SimSun",
    "Kaiti SC",
    "KaiTi",
    "FangSong",
    "STFangsong",
    "Noto Sans SC",
    "Noto Serif SC",
    "Maple Mono NF CN",
    "Sarasa Mono SC",
  ]),
  en: Object.freeze([
    "Helvetica Neue",
    "Arial",
    "Segoe UI",
    "Inter",
    "Georgia",
    "Times New Roman",
    "Maple Mono NF",
    "Maple Mono",
    "JetBrains Mono",
    "JetBrainsMono NF",
    "Menlo",
    "Consolas",
  ]),
});

const RESUME_FONT_CATEGORY_LABELS = Object.freeze(
  Object.fromEntries(RESUME_FONT_CATEGORY_OPTIONS.map((option) => [option.id, option.label])),
);
const RESUME_DEFAULT_FONT_FAMILIES = Object.freeze({
  zh: "PingFang SC",
  en: "Helvetica Neue",
});
const RESUME_GENERIC_FONT_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "emoji",
  "math",
  "-apple-system",
  "blinkmacsystemfont",
  "inherit",
  "initial",
  "unset",
  "revert",
  "revert-layer",
]);
const RESUME_RETIRED_FONT_IDS = new Set([
  "yahei",
  "system-serif",
  "kaiti",
  "fangsong",
  "system-mono",
  "system-sans",
  "maple-mono",
  "mono",
]);
const RESUME_FONT_NAME_MAX_LENGTH = 120;
const RESUME_CHINESE_FONT_PATTERN =
  /[\u2e80-\u9fff\uf900-\ufaff]|(?:^|[\s_-])(?:sc|tc|hk|cn|gb\d*)(?:$|[\s_-])|noto\s+(?:sans|serif)\s+(?:cjk\s+(?:sc|tc|hk)|sc|tc|hk)(?:$|[\s_-])|source\s+han(?:\s+(?:sans|serif))?(?:\s+(?:sc|tc|hk|cn))?$|fandol|pingfang|songti|heiti|kaiti|fangsong|simsun|simhei|simsong|simfang|yahei|jhenghei|dengxian|wenquanyi|sarasa|maple\s+mono\s+nf\s+cn|hiragino\s+sans\s+gb|\bst(?:song|heiti|kaiti|fang|xihei|xingkai|liti|hupo|caiyun|xinwei|zhongsong)|arial\s+unicode|lantinghei|yuanti|xingkai|hannotate|hanzipen|wawati|baoli|libian|weibei|yuppy|lingwai|pianpian|lxgw|\bfz|lihei|lisong|lisu|youyuan|droid\s+sans\s+fallback|gb18030|^(?:hei|kai)$/i;
const RESUME_OTHER_CJK_FONT_PATTERN =
  /(?:^|[\s_-])(?:jp|kr)(?:$|[\s_-])|noto\s+(?:sans|serif)\s+cjk$|source\s+han\s+(?:sans|serif)\s+(?:jp|kr)(?:$|[\s_-])|hiragino\s+(?:sans|kaku|maru|mincho)|mincho|yu\s*(?:gothic|mincho|kyokasho)|meiryo|ms\s*(?:mincho|gothic|pgothic|uigothic)|malgun|nanum|baekmuk|gulim|dotum|batang|gungsuh|applegothic|apple\s+sd\s+gothic|applemyungjo|binggrae|sandoll|biz\s+ud|ud\s+digi|klee|tsukushi|toppan|m\s*plus\s+(?:1p|1m|2p|2m)/i;
const RESUME_OTHER_SCRIPT_FONT_PATTERN =
  /\b(?:arabic|arab|hebrew|devanagari|bangla|bengali|gurmukhi|gujarati|oriya|odia|tamil|telugu|kannada|malayalam|sinhala|thai|lao|khmer|myanmar|tibetan|mongolian|urdu|nastaliq|naskh|kufi|batak|sunuwar|tagalog|syriac|nko|grantha|cherokee|armenian|georgian|ethiopic|amharic)\b|diwan|geeza|farah|farisi|damascus|baghdad|al\s+bayan|al\s+nile|al\s+tarikh|beirut|muna|nadeem|raanana|\bsana\b|waseem|mishafi|mshtakan|kailasa|kokonor|krungthep|ayuthaya|silom|thonburi|sukhumvit|sathu|kefa|peninim|euphemia|mukta|inaimathi|kufistandard|plantagenet\s+cherokee|leelawadee|daunpenh|ebrima|nyala|sylfaen|nirmala|gadugi|mv\s+boli|symbols?|symbola|emoji|braille|wingdings|webdings|dingbats/i;
const RESUME_FONT_CATEGORY_PATTERNS = Object.freeze([
  [
    "monospace",
    /mono(?:nl|nf|nm|nfr|m|p)?\b|monospace|monaco|menlo|consolas|courier|sfmono|\bhack\b|meslo|inconsolata|iosevka|anonymous\s*pro|monoid|andale\s*mono|fira\s*(?:code|mono)|cascadia\s*(?:code|mono)|source\s*code|\bcode\b|\bconsole\b|terminal|等宽|代码/i,
  ],
  [
    "handwriting",
    /script\b|handwrit|cursive|calligraph|corsiva|brush|kaiti|stkaiti|\bkai\b|wenkai|ukai|fandol\s*kai|fandolkai|shuti|hanzipen|hannotate|wawati|xingkai|lingwai|pianpian|comic\s*sans|chalkboard|bradley\s*hand|snell|zapfino|signpainter|savoye|noteworthy|marker\s*felt|apple\s*chancery|trattatello|segoe\s*print|ink\s*free|gabriola|mistral|kristen|freestyle|\bcurlz\b|楷|行楷|手写|手札|翩翩|娃娃|书法|凌慧|舒体/i,
  ],
  [
    "display",
    /display|decorative|fancy|outline|shadow|stencil|ornament|engraved|blackletter|fantasy|papyrus|herculanum|luminari|phosphate|party\s*let|chalkduster|impact|copperplate|baoli|libian|weibei|yuppy|hupo|caiyun|xinwei|lisu|\bliti\b|fz(?:yao|li|zong)|showcard|old\s+english|algerian|bauhaus|broadway|chiller|\bcurlz\b|forte|\bgigi\b|jokerman|magneto|playbill|ravie|snap\s*itc|vivaldi|cooper\s*black|标题|艺术|报隶|隶变|魏碑|雅痞|琥珀|彩云|新魏|隶书/i,
  ],
  [
    "sans-serif",
    /sans|arial|helvetica|verdana|roboto|\binter\b|segoe\s*ui|avenir|futura|optima|tahoma|trebuchet|lucida\s*grande|geneva|\bdin\b|calibri|candara|corbel|gill\s*sans|ubuntu|open\s*sans|lato|montserrat|poppins|raleway|nunito|quicksand|source\s*sans|ibm\s*plex\s*sans|dejavu\s*sans|liberation\s*sans|fira\s*sans|pt\s*sans|microsoft\s*sans|skia|seravek|galvji|krungthep|euphemia|sf\s*pro|sf\s*compact|gothic|simhei|fandol\s*hei|fandolhei|stxihei|xihei|lihei|youyuan|fzhei|fzcu|\bhei\b|heiti|yahei|pingfang|hiragino\s+sans|jhenghei|dengxian|lantinghei|yuanti|黑体|雅黑|苹方|等线|冬青黑体|兰亭黑|圆体/i,
  ],
  [
    "serif",
    /serif|times|garamond|georgia|baskerville|caslon|bookman|bodoni|charter|cochin|didot|hoefler|iowan|palatino|rockwell|superclarendon|american\s*typewriter|book\s*antiqua|minion|new\s*york|stix|literata|merriweather|lora|playfair|crimson|cambria|constantia|sitka|song|simsun|simsong|simfang|mincho|stsong|fangsong|mingliu|uming|myungjo|myeongjo|batang|gungsuh|fandol\s*fang|宋|仿宋|明体|明朝/i,
  ],
]);
const RESUME_STYLE_SNAP_MIN_STEPS = 2;
const RESUME_STYLE_SNAP_RANGE_RATIO = 0.02;
const RESUME_STYLE_SNAP_RELEASE_MULTIPLIER = 1.6;
const RESUME_STYLE_VALUE_EPSILON = 1e-6;

export function isValidResumeFontFamily(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= RESUME_FONT_NAME_MAX_LENGTH &&
    !hasControlCharacters(trimmed) &&
    !RESUME_GENERIC_FONT_FAMILIES.has(trimmed.toLowerCase()) &&
    !RESUME_RETIRED_FONT_IDS.has(trimmed)
  );
}

export function parseResumeFontFamily(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return isValidResumeFontFamily(trimmed) ? trimmed : null;
}

export function classifyResumeFontCategory(family) {
  const text = typeof family === "string" ? family.trim() : "";
  for (const [category, pattern] of RESUME_FONT_CATEGORY_PATTERNS) {
    if (pattern.test(text)) return category;
  }
  return "other";
}

export function classifyResumeFontScript(family) {
  const text = typeof family === "string" ? family.trim() : "";
  if (RESUME_CHINESE_FONT_PATTERN.test(text)) return "zh";
  if (RESUME_OTHER_CJK_FONT_PATTERN.test(text)) return "other";
  if (RESUME_OTHER_SCRIPT_FONT_PATTERN.test(text)) return "other";
  return "en";
}

export function getResumeFontFallback(family) {
  const category = classifyResumeFontCategory(family);
  if (category === "monospace") return "monospace";
  if (category === "serif" || category === "handwriting") return "serif";
  return "sans-serif";
}

export function quoteCssFontFamily(family) {
  const safeFamily = typeof family === "string" ? family.trim() : "";
  return `"${safeFamily.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function buildResumeFontStack(family) {
  const safeFamily = typeof family === "string" ? family.trim() : "";
  if (!safeFamily || RESUME_GENERIC_FONT_FAMILIES.has(safeFamily.toLowerCase())) {
    return getResumeFontFallback(safeFamily || "sans-serif");
  }
  return `${quoteCssFontFamily(safeFamily)}, ${getResumeFontFallback(safeFamily)}`;
}

export function createResumeFontOption(family, source = "preset") {
  if (!isValidResumeFontFamily(family)) return null;
  const normalized = family.trim();
  const category = classifyResumeFontCategory(normalized);
  return Object.freeze({
    id: normalized,
    family: normalized,
    label: normalized,
    category,
    categoryLabel: RESUME_FONT_CATEGORY_LABELS[category] ?? "其他",
    script: classifyResumeFontScript(normalized),
    fallback: getResumeFontFallback(normalized),
    source,
  });
}

export function collectResumeFontOptions(fonts, source = "installed") {
  const options = new Map();
  for (const font of fonts) {
    const rawFamily = typeof font === "string" ? font : font?.family;
    if (typeof rawFamily !== "string") continue;
    const normalizedFamily = rawFamily
      .trim()
      .replace(/^[\u200e\u200f\u202a-\u202e\u2066-\u2069]+/, "");
    if (!normalizedFamily || normalizedFamily.startsWith(".")) continue;
    const option = createResumeFontOption(normalizedFamily, source);
    if (!option) continue;
    const key = option.family.toLocaleLowerCase();
    if (!options.has(key)) options.set(key, option);
  }
  return [...options.values()].sort((first, second) =>
    first.family.localeCompare(second.family, "zh-CN", { numeric: true, sensitivity: "base" }),
  );
}

export function createDefaultResumeStyle() {
  return {
    pageWidth: RESUME_STYLE_LIMITS.pageWidth.default,
    lineHeight: Object.fromEntries(
      RESUME_LINE_HEIGHT_KEYS.map((key) => [key, RESUME_STYLE_LIMITS.lineHeight[key].default]),
    ),
    fontFamily: { ...RESUME_DEFAULT_FONT_FAMILIES },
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
      parseResumeFontFamily(inputFontFamily[key]) ?? fallback.fontFamily[key],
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
    "--resume-font-en": quoteCssFontFamily(resolved.fontFamily.en),
    "--resume-font-zh": quoteCssFontFamily(resolved.fontFamily.zh),
    "--resume-font-generic": getResumeFontFallback(resolved.fontFamily.zh),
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
    ...RESUME_FONT_KEYS.map((key) => `    ${key}: ${JSON.stringify(normalized.fontFamily[key])}`),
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

function formatNumber(value) {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)));
}

function hasControlCharacters(value) {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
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
