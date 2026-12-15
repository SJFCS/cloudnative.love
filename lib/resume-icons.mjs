export const MAX_RESUME_ICONIFY_ICONS = 256;
export const MAX_RESUME_ICONIFY_SVG_LENGTH = 256 * 1024;

const ICONIFY_PREFIX_PATTERN = /^[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?$/;
const ICONIFY_NAME_PATTERN = /^[a-z0-9](?:[a-z0-9_-]{0,125}[a-z0-9])?$/;
const INLINE_ICON_TOKEN_SOURCE = String.raw`<icon\s+[A-Za-z0-9][A-Za-z0-9:_-]{0,190}\s*\/?>`;
const INLINE_ICON_EXACT_PATTERN = /^<icon\s+([A-Za-z0-9][A-Za-z0-9:_-]{0,190})\s*\/?>$/i;
const DANGEROUS_SVG_TAG_PATTERN =
  /<\s*\/?\s*(?:a|animate|animatemotion|animatetransform|audio|base|button|canvas|discard|embed|feimage|foreignobject|form|iframe|image|input|link|math|meta|object|option|script|select|set|style|textarea|video)\b/i;
const XML_DECLARATION_PATTERN = /<!\s*(?:doctype|entity)\b/i;
const EVENT_HANDLER_PATTERN = /(?:^|[\s/])on[a-z]+\s*=/i;
const SCRIPT_SCHEME_PATTERN = /(?:javascript|vbscript|data)\s*:/i;
const CSS_DANGER_PATTERN = /(?:expression\s*\(|@import\b|behavior\s*:)/i;
const HREF_ATTRIBUTE_PATTERN =
  /\b(?:href|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;
const URL_FUNCTION_PATTERN = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"]*))\s*\)/gi;
const INLINE_STYLE_ATTRIBUTE_PATTERN = /\sstyle\s*=/i;
const VIEW_BOX_PATTERN =
  /^\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*$/;

export function normalizeResumeIconifyIconName(value) {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  const parts = normalized.split(":");
  if (parts.length !== 2) return null;
  const [prefix, name] = parts;
  if (!ICONIFY_PREFIX_PATTERN.test(prefix) || !ICONIFY_NAME_PATTERN.test(name)) {
    return null;
  }
  return normalized;
}

export function isResumeIconifyIconName(value) {
  return normalizeResumeIconifyIconName(value) !== null;
}

export function normalizeResumeIconifyViewBox(value) {
  if (typeof value !== "string") return null;
  const match = VIEW_BOX_PATTERN.exec(value);
  if (!match) return null;
  const width = Number(match[3]);
  const height = Number(match[4]);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return match.slice(1, 5).join(" ");
}

export function isSafeResumeIconifySvgBody(value) {
  if (typeof value !== "string") return false;
  const body = value.trim();
  if (!body || body.length > MAX_RESUME_ICONIFY_SVG_LENGTH) return false;
  if (DANGEROUS_SVG_TAG_PATTERN.test(body)) return false;
  if (XML_DECLARATION_PATTERN.test(body)) return false;
  if (EVENT_HANDLER_PATTERN.test(body)) return false;
  if (SCRIPT_SCHEME_PATTERN.test(body)) return false;
  if (CSS_DANGER_PATTERN.test(body)) return false;
  if (INLINE_STYLE_ATTRIBUTE_PATTERN.test(body)) return false;

  for (const match of body.matchAll(HREF_ATTRIBUTE_PATTERN)) {
    const href = (match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!href.startsWith("#")) return false;
  }
  for (const match of body.matchAll(URL_FUNCTION_PATTERN)) {
    const target = (match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!target.startsWith("#")) return false;
  }
  return true;
}

export function parseResumeIconifyAsset(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const viewBox = normalizeResumeIconifyViewBox(value.viewBox);
  if (!viewBox || !isSafeResumeIconifySvgBody(value.body)) return null;
  return { body: value.body, viewBox };
}

export function readInlineResumeIconToken(value) {
  if (typeof value !== "string") return null;
  const match = INLINE_ICON_EXACT_PATTERN.exec(value.trim());
  return match ? normalizeResumeIconifyIconName(match[1]) : null;
}

export function analyzeResumeRichText(text) {
  if (typeof text !== "string") {
    return { icons: [], invalidInlineIcon: false, stripped: "" };
  }
  const icons = [];
  let invalidInlineIcon = false;
  const stripped = text.replace(new RegExp(INLINE_ICON_TOKEN_SOURCE, "gi"), (token) => {
    const name = readInlineResumeIconToken(token);
    if (name) icons.push(name);
    else invalidInlineIcon = true;
    return "";
  });
  if (/<icon\b/i.test(stripped)) invalidInlineIcon = true;
  return { icons, invalidInlineIcon, stripped };
}

export function extractInlineResumeIconNames(text) {
  return analyzeResumeRichText(text).icons;
}
