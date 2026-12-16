import {
  buildResumeFontInspection,
  parseSfntSignature,
  type ResumeFontInspection,
  type ResumeFontSfntSignature,
} from "@/lib/resume-font-inspection.mjs";
import { collectResumeFontOptions, type ResumeFontOption } from "@/lib/resume-style.mjs";

export interface LocalFontData {
  family: string;
  fullName: string;
  postscriptName: string;
  style: string;
  blob(): Promise<Blob>;
}

type QueryLocalFonts = (options?: { postscriptNames?: string[] }) => Promise<LocalFontData[]>;

export type LocalFontsPermissionState = "granted" | "prompt" | "denied" | "unsupported" | "unknown";

export interface InstalledResumeFonts {
  options: ResumeFontOption[];
  facesByFamily: Map<string, LocalFontData[]>;
}

const FONT_HEADER_BYTES = 64 * 1024;
const BOLD_STYLE_HINT = /bold|black|heavy|semibold|semi-bold|demibold|demi-bold|粗/i;
const REGULAR_STYLE_HINT = /regular|normal|book|roman|常规|标准/i;

function getQueryLocalFonts(): QueryLocalFonts | null {
  if (typeof window === "undefined") return null;
  const query = (window as Window & { queryLocalFonts?: QueryLocalFonts }).queryLocalFonts;
  return typeof query === "function" ? query.bind(window) : null;
}

export function supportsLocalFonts() {
  return getQueryLocalFonts() !== null;
}

export async function getLocalFontsPermissionState(): Promise<LocalFontsPermissionState> {
  if (!getQueryLocalFonts()) return "unsupported";
  try {
    const status = await navigator.permissions.query({ name: "local-fonts" as PermissionName });
    if (status.state === "granted" || status.state === "prompt" || status.state === "denied") {
      return status.state;
    }
  } catch {
    return "unknown";
  }
  return "unknown";
}

export function collectInstalledResumeFonts(fonts: ReadonlyArray<{ family?: unknown }>) {
  return collectResumeFontOptions(fonts, "installed");
}

function normalizeLocalFontFamily(family: string) {
  return family.trim().replace(/^[\u200e\u200f\u202a-\u202e\u2066-\u2069]+/, "");
}

export function groupInstalledFontFaces(fonts: ReadonlyArray<LocalFontData>) {
  const grouped = new Map<string, LocalFontData[]>();
  for (const font of fonts) {
    if (typeof font?.family !== "string") continue;
    const normalizedFamily = normalizeLocalFontFamily(font.family);
    if (!normalizedFamily || normalizedFamily.startsWith(".")) continue;
    const key = normalizedFamily.toLocaleLowerCase();
    const existing = grouped.get(key);
    if (existing) existing.push(font);
    else grouped.set(key, [font]);
  }
  return grouped;
}

export async function loadInstalledResumeFonts(): Promise<InstalledResumeFonts> {
  const queryLocalFonts = getQueryLocalFonts();
  if (!queryLocalFonts) {
    throw new Error("当前浏览器不支持读取本地已安装字体，请使用 Chrome 或 Edge 103 及以上版本。");
  }
  const fonts = await queryLocalFonts();
  return {
    options: collectInstalledResumeFonts(fonts),
    facesByFamily: groupInstalledFontFaces(fonts),
  };
}

function pickInspectionFaces(faces: ReadonlyArray<LocalFontData>) {
  const regular = faces.find((face) => REGULAR_STYLE_HINT.test(face.style));
  const bold = faces.find((face) => BOLD_STYLE_HINT.test(face.style));
  const picked = [regular ?? faces[0], bold ?? faces[0]].filter((face): face is LocalFontData =>
    Boolean(face),
  );
  const seen = new Set<string>();
  return picked.filter((face) => {
    const key = face.postscriptName || face.fullName || face.family;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function readFontSignature(face: LocalFontData): Promise<ResumeFontSfntSignature | null> {
  try {
    const blob = await face.blob();
    if (!blob || blob.size <= 0) return null;
    const prefix = await blob.slice(0, Math.min(blob.size, FONT_HEADER_BYTES)).arrayBuffer();
    return parseSfntSignature(prefix);
  } catch {
    return null;
  }
}

export async function inspectInstalledFontFamily(
  family: string,
  faces: ReadonlyArray<LocalFontData>,
): Promise<ResumeFontInspection> {
  const signatures = (
    await Promise.all(pickInspectionFaces(faces).map((face) => readFontSignature(face)))
  ).filter((signature): signature is ResumeFontSfntSignature => signature !== null);
  return buildResumeFontInspection({ family, faces, signatures });
}

export function describeLocalFontError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return "未获得读取本地字体权限；请允许权限后重试。";
    }
    if (error.name === "AbortError") return "已取消读取本地字体。";
  }
  return error instanceof Error && error.message
    ? error.message
    : "读取本地已安装字体失败，请重试。";
}
