import { MAX_IMAGE_BYTES } from "./image-signature.mjs";
import {
  analyzeResumeRichText,
  extractInlineResumeIconNames,
  MAX_RESUME_ICONIFY_ICONS,
  normalizeResumeIconifyIconName,
  parseResumeIconifyAsset,
} from "./resume-icons.mjs";
import { normalizeResumeBlog, normalizeResumeGithub } from "./resume-mapping.mjs";
import {
  createDefaultResumeStyle,
  parseResumeFontFamily,
  RESUME_FONT_KEYS,
  RESUME_FONT_SIZE_KEYS,
  RESUME_LINE_HEIGHT_KEYS,
  RESUME_STYLE_LIMITS,
} from "./resume-style.mjs";

export const RESUME_PAYLOAD_VERSION = 2;
export const MAX_RESUME_CERTIFICATES = 200;

const MAX_IMAGE_DATA_URL_LENGTH = 8 * 1024 * 1024;
const SAFE_LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);
const REMOTE_LINK_PROTOCOLS = new Set(["http:", "https:"]);
const IMAGE_EXTENSION_PATTERN = /\.(?:png|jpe?g|gif|webp|avif)$/i;
const RESUME_IMAGE_PATH_PREFIX = "assets/resume/images/";
const DATA_IMAGE_PATTERN =
  /^data:image\/(?:png|jpeg|gif|webp|avif);base64,([A-Za-z0-9+/]+={0,2})$/i;
const INLINE_HTML_PATTERN = /<\/?[a-z][^>]*>/i;

export class ResumeValidationError extends Error {
  /**
   * @param {string[]} issues
   * @param {string} [sourceLabel]
   */
  constructor(issues, sourceLabel) {
    const normalized = issues.length > 0 ? issues : ["Resume data is invalid."];
    const prefix = sourceLabel ? `${sourceLabel}: ` : "";
    const suffix = normalized.length > 1 ? ` (+${normalized.length - 1} more issues)` : "";
    super(`${prefix}${normalized[0]}${suffix}`);
    this.name = "ResumeValidationError";
    this.issues = normalized;
  }
}

export function isResumeImagePath(value) {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 240 ||
    !value.startsWith(RESUME_IMAGE_PATH_PREFIX) ||
    value.includes("\\") ||
    value.includes("\0") ||
    /[?#]/.test(value)
  ) {
    return false;
  }

  const segments = value.split("/");
  if (segments.length < 4) return false;
  if (
    segments
      .slice(3)
      .some(
        (segment) =>
          !segment || segment === "." || segment === ".." || hasControlCharacters(segment),
      )
  ) {
    return false;
  }

  return IMAGE_EXTENSION_PATTERN.test(value);
}

export function parseResumeData(value, options = {}) {
  const imageMode = options.imageMode ?? "path";
  const prefix = options.rootLabel ?? "";
  const issues = [];

  if (!isRecord(value)) {
    throw new ResumeValidationError([`${prefix ? `${prefix}: ` : ""}must be a mapping.`]);
  }

  pushUnknownKeys(value, ["profile", "certificates", "footer", "next"], prefix, issues);

  const profile = parseProfile(value.profile, imageMode, prefix, issues);
  const certificates = parseCertificates(value.certificates, imageMode, prefix, issues);
  const footer = parseFooter(value.footer, prefix, issues);
  const next =
    value.next === undefined || value.next === null
      ? undefined
      : parseNextData(value.next, imageMode, joinPath(prefix, "next"), issues);

  if (issues.length > 0) throw new ResumeValidationError(issues);

  return next ? { profile, certificates, footer, next } : { profile, certificates, footer };
}

export function parseResumeNextData(value, options = {}) {
  const imageMode = options.imageMode ?? "path";
  const prefix = options.rootLabel ?? "";
  const issues = [];
  const data = parseNextData(value, imageMode, prefix, issues);
  if (issues.length > 0) throw new ResumeValidationError(issues);
  return data;
}

export function parseResumePayloadWithIcons(value) {
  try {
    if (!isRecord(value) || value.version !== RESUME_PAYLOAD_VERSION || !isRecord(value.data)) {
      return null;
    }
    const icons = parseResumePayloadIcons(value.icons);
    if (!icons) return null;
    return { data: parseResumeData(value.data, { imageMode: "dataUrl" }), icons };
  } catch {
    return null;
  }
}

function parseResumePayloadIcons(value) {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > MAX_RESUME_ICONIFY_ICONS) return null;

  const icons = {};
  for (const [rawId, rawAsset] of entries) {
    const id = normalizeResumeIconifyIconName(rawId);
    const asset = parseResumeIconifyAsset(rawAsset);
    if (!id || id !== rawId || !asset) return null;
    icons[id] = asset;
  }
  return icons;
}

export function collectResumeImages(data) {
  const images = [];
  if (data.profile.avatar) images.push(data.profile.avatar);
  for (const certificate of data.certificates ?? []) {
    images.push(certificate.image);
  }
  if (data.next) images.push(...collectResumeNextImages(data.next));
  return images;
}

export function collectResumeIconReferences(data) {
  const references = new Set();
  for (const link of data?.profile?.links ?? []) {
    if (link?.icon) references.add(link.icon);
  }
  const addInline = (text) => {
    if (!text) return;
    for (const name of extractInlineResumeIconNames(text)) references.add(name);
  };
  const addBulletIcons = (items) => {
    for (const item of items ?? []) {
      if (!item || typeof item !== "object") continue;
      addInline(item.text);
      addInline(item.label);
      addBulletIcons(item.children);
    }
  };

  const next = data?.next;
  if (!next) return [];
  for (const section of next.sections ?? []) {
    if (section.icon) references.add(section.icon);
    addInline(section.title);
    addInline(section.description);
    addBulletIcons(section.items);
    for (const entry of section.entries ?? []) {
      if (entry.icon) references.add(entry.icon);
      addInline(entry.title);
      addInline(entry.subtitle);
      addInline(entry.description);
      addBulletIcons(entry.items);
    }
  }
  addInline(next.closing?.text);
  return [...references].sort();
}

export function mapResumeImages(data, mapper) {
  return {
    profile: {
      ...data.profile,
      ...(data.profile.avatar ? { avatar: mapper(data.profile.avatar) } : {}),
    },
    certificates: (data.certificates ?? []).map((certificate) => ({
      ...certificate,
      image: mapper(certificate.image),
    })),
    footer: { ...data.footer },
    ...(data.next ? { next: mapResumeNextImages(data.next, mapper) } : {}),
  };
}

export function collectResumeNextImages(data) {
  const images = [];
  if (data.metadata.photo) images.push(data.metadata.photo);
  for (const section of data.sections ?? []) {
    for (const item of section.entries ?? []) {
      if (item.image) images.push(item.image);
    }
  }
  return images;
}

export function mapResumeNextImages(data, mapper) {
  return {
    metadata: {
      ...data.metadata,
      ...(data.metadata.photo ? { photo: mapper(data.metadata.photo) } : {}),
    },
    sections: (data.sections ?? []).map((section) => ({
      ...section,
      ...(section.entries
        ? {
            entries: section.entries.map((item) => ({
              ...item,
              ...(item.image ? { image: mapper(item.image) } : {}),
            })),
          }
        : {}),
    })),
    ...(data.style
      ? {
          style: {
            pageWidth: data.style.pageWidth,
            lineHeight: { ...data.style.lineHeight },
            fontFamily: { ...data.style.fontFamily },
            fontSize: { ...data.style.fontSize },
          },
        }
      : {}),
    ...(data.closing ? { closing: { ...data.closing } } : {}),
  };
}

function parseProfile(value, imageMode, prefix, issues) {
  const path = joinPath(prefix, "profile");
  if (!isRecord(value)) {
    issues.push(`${path} is required and must be a mapping.`);
    return {
      name: "",
      role: "",
      focus: [],
      links: [],
    };
  }

  pushUnknownKeys(
    value,
    ["name", "latin", "role", "intro", "avatar", "avatarAlt", "focus", "links"],
    path,
    issues,
  );

  const name = readText(value.name, joinPath(path, "name"), issues, {
    required: true,
    max: 80,
  });
  const latin = readText(value.latin, joinPath(path, "latin"), issues, { max: 100 });
  const role = readText(value.role, joinPath(path, "role"), issues, {
    required: true,
    max: 120,
  });
  const intro = readText(value.intro, joinPath(path, "intro"), issues, {
    max: 1200,
    multiline: true,
  });
  const avatar = readOptionalImage(value.avatar, joinPath(path, "avatar"), imageMode, issues);
  const avatarAlt = readText(value.avatarAlt, joinPath(path, "avatarAlt"), issues, { max: 200 });
  const focus = readStringList(value.focus, joinPath(path, "focus"), issues, {
    maxItems: 12,
    maxLength: 40,
  });
  const links = readProfileLinks(value.links, joinPath(path, "links"), issues);

  return compactObject({
    name: name ?? "",
    latin,
    role: role ?? "",
    intro,
    avatar,
    avatarAlt,
    focus,
    links,
  });
}

function parseNextData(value, imageMode, prefix, issues) {
  const path = prefix || "resume-next";
  if (!isRecord(value)) {
    issues.push(`${path} must be a mapping.`);
    return {
      metadata: { name: "" },
      sections: [],
      style: createDefaultResumeStyle(),
    };
  }

  pushUnknownKeys(value, ["metadata", "sections", "closing", "style"], path, issues);
  const metadata = parseNextMetadata(value.metadata, imageMode, joinPath(path, "metadata"), issues);
  const sections = parseNextSections(value.sections, imageMode, joinPath(path, "sections"), issues);
  const closing = parseNextClosing(value.closing, joinPath(path, "closing"), issues);
  const style = parseNextStyle(value.style, joinPath(path, "style"), issues);
  return { metadata, sections, ...(closing ? { closing } : {}), style };
}

function parseNextStyle(value, path, issues) {
  const style = createDefaultResumeStyle();
  if (value === undefined || value === null) return style;
  if (!isRecord(value)) {
    issues.push(`${path} must be a mapping.`);
    return style;
  }

  pushUnknownKeys(value, ["pageWidth", "lineHeight", "fontFamily", "fontSize"], path, issues);
  style.pageWidth = readResumeStyleNumber(
    value.pageWidth,
    joinPath(path, "pageWidth"),
    RESUME_STYLE_LIMITS.pageWidth,
    style.pageWidth,
    issues,
  );

  if (value.lineHeight !== undefined && value.lineHeight !== null) {
    const lineHeightPath = joinPath(path, "lineHeight");
    if (!isRecord(value.lineHeight)) {
      issues.push(`${lineHeightPath} must be a mapping.`);
    } else {
      pushUnknownKeys(value.lineHeight, RESUME_LINE_HEIGHT_KEYS, lineHeightPath, issues);
      for (const key of RESUME_LINE_HEIGHT_KEYS) {
        style.lineHeight[key] = readResumeStyleNumber(
          value.lineHeight[key],
          joinPath(lineHeightPath, key),
          RESUME_STYLE_LIMITS.lineHeight[key],
          style.lineHeight[key],
          issues,
        );
      }
    }
  }

  if (value.fontFamily !== undefined && value.fontFamily !== null) {
    const fontFamilyPath = joinPath(path, "fontFamily");
    if (!isRecord(value.fontFamily)) {
      issues.push(`${fontFamilyPath} must be a mapping.`);
    } else {
      pushUnknownKeys(value.fontFamily, RESUME_FONT_KEYS, fontFamilyPath, issues);
      for (const key of RESUME_FONT_KEYS) {
        const fontValue = value.fontFamily[key];
        if (fontValue === undefined || fontValue === null) continue;
        const fontPath = joinPath(fontFamilyPath, key);
        if (typeof fontValue !== "string") {
          issues.push(`${fontPath} must be a string.`);
          continue;
        }
        const parsedFont = parseResumeFontFamily(fontValue);
        if (!parsedFont) {
          issues.push(
            `${fontPath} must be a concrete font family name (1-120 characters, no control characters, not a generic CSS family).`,
          );
          continue;
        }
        style.fontFamily[key] = parsedFont;
      }
    }
  }

  if (value.fontSize !== undefined && value.fontSize !== null) {
    const fontSizePath = joinPath(path, "fontSize");
    if (!isRecord(value.fontSize)) {
      issues.push(`${fontSizePath} must be a mapping.`);
    } else {
      pushUnknownKeys(value.fontSize, RESUME_FONT_SIZE_KEYS, fontSizePath, issues);
      for (const key of RESUME_FONT_SIZE_KEYS) {
        style.fontSize[key] = readResumeStyleNumber(
          value.fontSize[key],
          joinPath(fontSizePath, key),
          RESUME_STYLE_LIMITS.fontSize[key],
          style.fontSize[key],
          issues,
        );
      }
    }
  }

  return style;
}

function readResumeStyleNumber(value, path, limits, fallback, issues) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    issues.push(`${path} must be a number.`);
    return fallback;
  }
  if (limits.integer && !Number.isInteger(value)) {
    issues.push(`${path} must be an integer between ${limits.min} and ${limits.max}.`);
    return fallback;
  }
  if (value < limits.min || value > limits.max) {
    issues.push(`${path} must be between ${limits.min} and ${limits.max}.`);
    return fallback;
  }
  return value;
}

function parseNextMetadata(value, imageMode, path, issues) {
  if (!isRecord(value)) {
    issues.push(`${path} is required and must be a mapping.`);
    return { name: "" };
  }

  pushUnknownKeys(
    value,
    ["name", "age", "phone", "email", "photo", "github", "blog"],
    path,
    issues,
  );

  const name = readNextText(value.name, joinPath(path, "name"), issues, {
    required: true,
    max: 80,
  });
  const age = readAge(value.age, joinPath(path, "age"), issues);
  const phone = readNextText(value.phone, joinPath(path, "phone"), issues, { max: 40 });
  const email = readNextText(value.email, joinPath(path, "email"), issues, { max: 254 });
  if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) {
    issues.push(`${joinPath(path, "email")} must be a valid email address.`);
  }
  const photo = readOptionalImage(value.photo, joinPath(path, "photo"), imageMode, issues);
  const rawGithub = readText(value.github, joinPath(path, "github"), issues, { max: 300 });
  const github = rawGithub ? normalizeResumeGithub(rawGithub) : undefined;
  if (rawGithub && !github) {
    issues.push(`${joinPath(path, "github")} must be a GitHub handle or http(s) URL.`);
  }
  const rawBlog = readText(value.blog, joinPath(path, "blog"), issues, { max: 300 });
  const blog = rawBlog ? normalizeResumeBlog(rawBlog) : undefined;
  if (rawBlog && !blog) {
    issues.push(`${joinPath(path, "blog")} must be a domain/path or http(s) URL.`);
  }

  return compactObject({
    name: name ?? "",
    age,
    phone,
    email,
    photo,
    github,
    blog,
  });
}

function parseNextSections(value, imageMode, path, issues) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    issues.push(`${path} must be a list.`);
    return [];
  }
  if (value.length > 30) {
    issues.push(`${path} cannot contain more than 30 sections.`);
  }

  return value.map((section, sectionIndex) => {
    const sectionPath = `${path}[${sectionIndex}]`;
    if (!isRecord(section)) {
      issues.push(`${sectionPath} must be a mapping.`);
      return { title: "" };
    }

    pushUnknownKeys(
      section,
      ["title", "description", "icon", "entries", "items"],
      sectionPath,
      issues,
    );

    const title = readNextText(section.title, joinPath(sectionPath, "title"), issues, {
      required: true,
      max: 120,
      allowInlineIcons: true,
    });
    const description = readNextText(
      section.description,
      joinPath(sectionPath, "description"),
      issues,
      { max: 1000, multiline: true, allowInlineIcons: true },
    );
    const icon = readNextIcon(section.icon, joinPath(sectionPath, "icon"), issues);
    const hasEntries = Object.hasOwn(section, "entries");
    const hasItems = Object.hasOwn(section, "items");
    if (hasEntries && hasItems) {
      issues.push(`${sectionPath} cannot use both entries and items.`);
    }
    const entries = readNextEntries(
      hasEntries ? section.entries : undefined,
      joinPath(sectionPath, "entries"),
      imageMode,
      issues,
    );
    const items = hasItems
      ? readNextBullets(section.items, joinPath(sectionPath, "items"), issues)
      : [];

    return compactObject({
      title: title ?? "",
      description,
      icon,
      entries,
      items,
    });
  });
}

function parseNextClosing(value, path, issues) {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) {
    issues.push(`${path} must be a mapping.`);
    return undefined;
  }

  pushUnknownKeys(value, ["text"], path, issues);
  const text = readNextText(value.text, joinPath(path, "text"), issues, {
    required: true,
    max: 1000,
    multiline: true,
    allowInlineIcons: true,
  });
  return text ? { text } : undefined;
}

function readNextEntries(value, path, imageMode, issues) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    issues.push(`${path} must be a list.`);
    return [];
  }
  if (value.length > 50) {
    issues.push(`${path} cannot contain more than 50 entries.`);
  }

  return value.map((item, itemIndex) => {
    const itemPath = `${path}[${itemIndex}]`;
    if (!isRecord(item)) {
      issues.push(`${itemPath} must be a mapping.`);
      return { title: "" };
    }

    pushUnknownKeys(
      item,
      ["title", "subtitle", "date", "description", "icon", "items", "image", "url"],
      itemPath,
      issues,
    );

    const title = readNextText(item.title, joinPath(itemPath, "title"), issues, {
      max: 160,
      allowInlineIcons: true,
    });
    const subtitle = readNextText(item.subtitle, joinPath(itemPath, "subtitle"), issues, {
      max: 160,
      allowInlineIcons: true,
    });
    const date = readScalarText(item.date, joinPath(itemPath, "date"), issues, { max: 80 });
    const description = readNextText(item.description, joinPath(itemPath, "description"), issues, {
      max: 4000,
      multiline: true,
      allowInlineIcons: true,
    });
    const icon = readNextIcon(item.icon, joinPath(itemPath, "icon"), issues);
    const items = readNextBullets(item.items, joinPath(itemPath, "items"), issues);
    const image = readOptionalImage(item.image, joinPath(itemPath, "image"), imageMode, issues);
    const url = readOptionalUrl(item.url, joinPath(itemPath, "url"), issues, false);

    return compactObject({
      title,
      subtitle,
      date,
      description,
      icon,
      items,
      image,
      url,
    });
  });
}

function readNextBullets(value, path, issues, options = {}, depth = 0) {
  const { maxItems = 60, maxLength = 1200 } = options;
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    issues.push(`${path} must be a list.`);
    return [];
  }
  if (depth > 5) {
    issues.push(`${path} cannot be nested more than 5 levels deep.`);
    return [];
  }
  if (value.length > maxItems) {
    issues.push(`${path} cannot contain more than ${maxItems} entries.`);
  }

  const result = [];
  for (let index = 0; index < value.length; index += 1) {
    const entry = value[index];
    const entryPath = `${path}[${index}]`;
    if (typeof entry === "string") {
      const text = readNextText(entry, entryPath, issues, {
        required: true,
        max: maxLength,
        allowInlineIcons: true,
      });
      if (text) result.push({ text });
      continue;
    }
    if (!isRecord(entry)) {
      issues.push(`${entryPath} must be text or a mapping.`);
      continue;
    }

    pushUnknownKeys(entry, ["text", "label", "children"], entryPath, issues);
    const hasText = Object.hasOwn(entry, "text");
    const hasLabel = Object.hasOwn(entry, "label");
    if (hasText && hasLabel) {
      issues.push(`${entryPath} cannot use both text and label.`);
      continue;
    }
    if (hasLabel) {
      const label = readNextText(entry.label, joinPath(entryPath, "label"), issues, {
        required: true,
        max: 200,
        allowInlineIcons: true,
      });
      if (!Object.hasOwn(entry, "children")) {
        issues.push(`${entryPath}.children is required when label is used.`);
        continue;
      }
      const children = readNextBullets(
        entry.children,
        joinPath(entryPath, "children"),
        issues,
        options,
        depth + 1,
      );
      if (children.length === 0) {
        issues.push(`${entryPath}.children must contain at least one entry.`);
        continue;
      }
      if (label) result.push({ label, children });
      continue;
    }
    if (hasText) {
      if (Object.hasOwn(entry, "children")) {
        issues.push(`${entryPath}.children can only be used with label.`);
        continue;
      }
      const text = readNextText(entry.text, joinPath(entryPath, "text"), issues, {
        required: true,
        max: maxLength,
        allowInlineIcons: true,
      });
      if (text) result.push({ text });
      continue;
    }
    issues.push(`${entryPath} must contain text or label.`);
  }
  return result;
}

function readNextIcon(value, path, issues) {
  const rawIcon = readText(value, path, issues, { max: 191 });
  if (!rawIcon) return undefined;
  const icon = normalizeResumeIconifyIconName(rawIcon);
  if (!icon) {
    issues.push(
      `${path} must be an Iconify icon ID such as lucide:graduation-cap or mdi:kubernetes.`,
    );
    return undefined;
  }
  return icon;
}

function readNextText(value, path, issues, options = {}) {
  const text = readText(value, path, issues, options);
  if (!text) return text;

  if (options.allowInlineIcons === true) {
    const analysis = analyzeResumeRichText(text);
    if (analysis.invalidInlineIcon) {
      issues.push(
        `${path} contains an invalid inline icon; use <icon prefix:name> with an Iconify icon ID.`,
      );
      return undefined;
    }
    if (INLINE_HTML_PATTERN.test(analysis.stripped)) {
      issues.push(
        `${path} cannot contain HTML tags other than <icon prefix:name>; use **bold**, [label](url), <icon prefix:name>, and YAML fields instead.`,
      );
      return undefined;
    }
    return text;
  }

  if (INLINE_HTML_PATTERN.test(text)) {
    issues.push(
      `${path} cannot contain HTML tags; use **bold**, [label](url), and YAML fields instead.`,
    );
    return undefined;
  }
  return text;
}

function parseCertificates(value, imageMode, prefix, issues) {
  const path = joinPath(prefix, "certificates");
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    issues.push(`${path} must be a list.`);
    return [];
  }
  if (value.length > MAX_RESUME_CERTIFICATES) {
    issues.push(`${path} cannot contain more than ${MAX_RESUME_CERTIFICATES} certificates.`);
  }

  return value.map((certificate, certificateIndex) => {
    const certificatePath = `${path}[${certificateIndex}]`;
    if (!isRecord(certificate)) {
      issues.push(`${certificatePath} must be a mapping.`);
      return { title: "", image: "" };
    }

    pushUnknownKeys(
      certificate,
      ["title", "subtitle", "date", "image", "url"],
      certificatePath,
      issues,
    );

    const title = readText(certificate.title, joinPath(certificatePath, "title"), issues, {
      required: true,
      max: 200,
    });
    const subtitle = readText(certificate.subtitle, joinPath(certificatePath, "subtitle"), issues, {
      max: 200,
    });
    const date = readScalarText(certificate.date, joinPath(certificatePath, "date"), issues, {
      max: 80,
    });
    const image = readOptionalImage(
      certificate.image,
      joinPath(certificatePath, "image"),
      imageMode,
      issues,
    );
    if (!image) {
      issues.push(`${joinPath(certificatePath, "image")} is required.`);
    }
    const url = readOptionalUrl(certificate.url, joinPath(certificatePath, "url"), issues, false);

    return compactObject({
      title: title ?? "",
      subtitle,
      date,
      image: image ?? "",
      url,
    });
  });
}

function parseFooter(value, prefix, issues) {
  const path = joinPath(prefix, "footer");
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) {
    issues.push(`${path} must be a mapping.`);
    return {};
  }

  pushUnknownKeys(value, ["label", "email", "note"], path, issues);
  const label = readText(value.label, joinPath(path, "label"), issues, { max: 120 });
  const email = readText(value.email, joinPath(path, "email"), issues, { max: 254 });
  if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) {
    issues.push(`${joinPath(path, "email")} must be a valid email address.`);
  }
  const note = readText(value.note, joinPath(path, "note"), issues, {
    max: 600,
    multiline: true,
  });

  return compactObject({ label, email, note });
}

function readProfileLinks(value, path, issues) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    issues.push(`${path} must be a list.`);
    return [];
  }
  if (value.length > 10) {
    issues.push(`${path} cannot contain more than 10 links.`);
  }

  return value.map((link, linkIndex) => {
    const linkPath = `${path}[${linkIndex}]`;
    if (!isRecord(link)) {
      issues.push(`${linkPath} must be a mapping.`);
      return { icon: "link", label: "", href: "" };
    }

    pushUnknownKeys(link, ["icon", "label", "href"], linkPath, issues);
    const label = readText(link.label, joinPath(linkPath, "label"), issues, {
      required: true,
      max: 160,
    });
    const iconValue = readText(link.icon, joinPath(linkPath, "icon"), issues, { max: 191 });
    const icon = iconValue ? normalizeResumeIconifyIconName(iconValue) : "lucide:link";
    if (!icon) {
      issues.push(
        `${joinPath(linkPath, "icon")} must be an Iconify icon ID such as lucide:mail or simple-icons:github.`,
      );
    }
    const href = readOptionalUrl(link.href, joinPath(linkPath, "href"), issues, true);
    if (!href) {
      issues.push(`${joinPath(linkPath, "href")} is required.`);
    }

    return { icon: icon ?? "lucide:link", label: label ?? "", href: href ?? "" };
  });
}

function readAge(value, path, issues) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 150) {
    issues.push(`${path} must be an integer between 1 and 150.`);
    return undefined;
  }
  return value;
}

function readOptionalImage(value, path, imageMode, issues) {
  const text = readText(value, path, issues, { max: MAX_IMAGE_DATA_URL_LENGTH });
  if (!text) return undefined;
  return validateResumeImage(text, path, imageMode, issues);
}

function validateResumeImage(text, path, imageMode, issues) {
  if (imageMode === "dataUrl") {
    const match = DATA_IMAGE_PATTERN.exec(text);
    if (!match || match[1].length % 4 !== 0) {
      issues.push(`${path} must be a base64 PNG, JPEG, GIF, WebP, or AVIF data URL.`);
      return undefined;
    }
    const padding = match[1].match(/=+$/)?.[0].length ?? 0;
    const byteLength = Math.floor((match[1].length * 3) / 4) - padding;
    if (byteLength > MAX_IMAGE_BYTES) {
      issues.push(`${path} exceeds the ${MAX_IMAGE_BYTES} byte image limit.`);
      return undefined;
    }
    return text;
  }

  if (!isResumeImagePath(text)) {
    issues.push(
      `${path} must use an assets/resume/images/... path inside content/assets/resume/images/.`,
    );
    return undefined;
  }
  return text;
}

function readOptionalUrl(value, path, issues, allowContactProtocols) {
  const text = readText(value, path, issues, { max: 2048 });
  if (!text) return undefined;

  let url;
  try {
    url = new URL(text);
  } catch {
    issues.push(`${path} must be a valid absolute URL.`);
    return undefined;
  }

  const allowed = allowContactProtocols ? SAFE_LINK_PROTOCOLS : REMOTE_LINK_PROTOCOLS;
  if (!allowed.has(url.protocol)) {
    issues.push(
      allowContactProtocols
        ? `${path} must use http, https, mailto, or tel.`
        : `${path} must use http or https.`,
    );
    return undefined;
  }
  if (REMOTE_LINK_PROTOCOLS.has(url.protocol) && !url.hostname) {
    issues.push(`${path} must include a hostname.`);
    return undefined;
  }
  return url.href;
}

function readText(value, path, issues, options = {}) {
  const { required = false, max = 1000, multiline = false } = options;
  if (value === undefined || value === null) {
    if (required) issues.push(`${path} is required.`);
    return undefined;
  }
  if (typeof value !== "string") {
    issues.push(`${path} must be a string.`);
    return undefined;
  }
  const text = (multiline ? value.replace(/\r\n/g, "\n") : value).trim();
  if (required && !text) {
    issues.push(`${path} is required.`);
    return undefined;
  }
  if (text.length > max) {
    issues.push(`${path} exceeds ${max} characters.`);
    return undefined;
  }
  if (text.includes("\0")) {
    issues.push(`${path} cannot contain NUL characters.`);
    return undefined;
  }
  return text || undefined;
}

function readScalarText(value, path, issues, options = {}) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return readText(String(value), path, issues, options);
  }
  return readText(value, path, issues, options);
}

function readStringList(value, path, issues, options = {}) {
  const { maxItems = 20, maxLength = 500 } = options;
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    issues.push(`${path} must be a list.`);
    return [];
  }
  if (value.length > maxItems) {
    issues.push(`${path} cannot contain more than ${maxItems} entries.`);
  }

  const result = [];
  for (let index = 0; index < value.length; index += 1) {
    const entry = readText(value[index], `${path}[${index}]`, issues, {
      required: true,
      max: maxLength,
    });
    if (entry) result.push(entry);
  }
  return result;
}

function pushUnknownKeys(record, allowedKeys, prefix, issues) {
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      issues.push(`${joinPath(prefix, key)} is not a supported field.`);
    }
  }
}

function compactObject(value) {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, entry]) => entry !== undefined && !(Array.isArray(entry) && entry.length === 0),
    ),
  );
}

function joinPath(prefix, key) {
  return prefix ? `${prefix}.${key}` : key;
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasControlCharacters(value) {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) return true;
  }
  return false;
}
