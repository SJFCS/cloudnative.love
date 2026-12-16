const CSS_MAPPED_BOLD_FAMILIES = new Set([
  "kaiti sc",
  "kaiti tc",
  "stkaiti",
  "kaiti",
  "biaukai",
  "yuanti sc",
  "yuanti tc",
]);
const BOLD_LATIN_PATTERN =
  /\b(?:bold|black|heavy|semibold|semi-bold|demibold|demi-bold|extrabold|extra-bold|ultrabold|ultra-bold|w[6-9]|[6-9]00)\b/i;
const BOLD_CJK_PATTERN = /粗/;
const BITMAP_TABLE_TAGS = new Set(["EBDT", "EBLC", "CBDT", "CBLC", "SBIT", "bdat", "bloc"]);
const OUTLINE_LABELS = Object.freeze({
  truetype: "TrueType",
  cff: "CFF",
  variable: "可变字体",
  bitmap: "位图字体",
  unknown: "未知轮廓",
});
const RISK_LABELS = Object.freeze({
  cff: "CFF",
  variable: "可变",
  "no-bold": "无粗体",
  bitmap: "位图",
  unknown: "未知轮廓",
});
const RISK_SUMMARIES = Object.freeze({
  cff: "CFF/OpenType 轮廓在 Chrome 导出 PDF 时会被转成 Type 3，体积明显增大；建议换用 TrueType 字体。",
  variable: "可变字体在 Chrome 导出 PDF 时可能被转成 Type 3；建议换用静态字重字体。",
  "no-bold":
    "该字体没有浏览器可识别的 600 及以上真实粗体字重（包括名称含 Bold、但 OS/2 字重仍为 400 的情况），标题与加粗文本会使用合成粗体并产生 Type 3。",
  bitmap: "位图字体不适合嵌入 PDF，可能无法正常导出。",
  unknown: "无法读取字体轮廓信息，导出前请实际测试。",
});

function createEmptySignature() {
  return {
    hasCff: false,
    hasVariable: false,
    hasTrueTypeOutlines: false,
    hasBitmap: false,
    facesParsed: 0,
    facesWithWeight: 0,
    faceWeights: [],
  };
}

function readAscii(bytes, offset, length) {
  let value = "";
  for (let index = 0; index < length; index += 1) {
    value += String.fromCharCode(bytes[offset + index] ?? 0);
  }
  return value;
}

function isInBounds(bytes, offset, length) {
  return (
    Number.isInteger(offset) && offset >= 0 && length >= 0 && offset + length <= bytes.byteLength
  );
}

function readUint32(bytes, offset) {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readUint16(bytes, offset) {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

export function parseSfntSignature(input) {
  const signature = createEmptySignature();
  if (!(input instanceof ArrayBuffer) && !ArrayBuffer.isView(input)) return signature;
  const bytes =
    input instanceof ArrayBuffer
      ? new Uint8Array(input)
      : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  if (!isInBounds(bytes, 0, 12)) return signature;

  const version = readAscii(bytes, 0, 4);
  let faceOffsets = [0];
  if (version === "ttcf") {
    const numFonts = readUint32(bytes, 8);
    if (numFonts <= 0 || numFonts > 512 || !isInBounds(bytes, 12, numFonts * 4)) {
      return signature;
    }
    faceOffsets = Array.from({ length: numFonts }, (_, index) => readUint32(bytes, 12 + index * 4));
  }

  for (const faceOffset of faceOffsets) {
    if (!isInBounds(bytes, faceOffset, 12)) continue;
    const numTables = readUint16(bytes, faceOffset + 4);
    if (numTables <= 0 || numTables > 256 || !isInBounds(bytes, faceOffset + 12, numTables * 16)) {
      continue;
    }
    signature.facesParsed += 1;
    if (readAscii(bytes, faceOffset, 4) === "OTTO") signature.hasCff = true;
    let faceHasWeight = false;
    for (let index = 0; index < numTables; index += 1) {
      const recordOffset = faceOffset + 12 + index * 16;
      const tag = readAscii(bytes, recordOffset, 4);
      if (tag === "CFF " || tag === "CFF2") signature.hasCff = true;
      else if (tag === "fvar") signature.hasVariable = true;
      else if (tag === "glyf") signature.hasTrueTypeOutlines = true;
      else if (BITMAP_TABLE_TAGS.has(tag)) signature.hasBitmap = true;
      else if (tag === "OS/2") {
        const tableOffset = readUint32(bytes, recordOffset + 8);
        const tableLength = readUint32(bytes, recordOffset + 12);
        if (tableOffset > 0 && tableLength >= 6 && isInBounds(bytes, tableOffset, 6)) {
          const weight = readUint16(bytes, tableOffset + 4);
          if (weight >= 1 && weight <= 1000) {
            signature.faceWeights.push(weight);
            faceHasWeight = true;
          }
        }
      }
    }
    if (faceHasWeight) signature.facesWithWeight += 1;
  }
  return signature;
}

function faceLooksBold(face) {
  const style = typeof face?.style === "string" ? face.style : "";
  const fullName = typeof face?.fullName === "string" ? face.fullName : "";
  const family = typeof face?.family === "string" ? face.family : "";
  return (
    BOLD_CJK_PATTERN.test(style) ||
    BOLD_LATIN_PATTERN.test(style) ||
    BOLD_LATIN_PATTERN.test(fullName) ||
    BOLD_LATIN_PATTERN.test(family)
  );
}

export function buildResumeFontInspection({ family, faces = [], signatures = [] }) {
  const normalizedFamily = typeof family === "string" ? family.trim() : "";
  const hasCompleteWeights =
    signatures.length > 0 &&
    signatures.every(
      (signature) =>
        signature?.facesParsed > 0 && signature.facesWithWeight === signature.facesParsed,
    );
  const hasBold =
    CSS_MAPPED_BOLD_FAMILIES.has(normalizedFamily.toLocaleLowerCase()) ||
    (hasCompleteWeights
      ? signatures.some(
          (signature) =>
            Array.isArray(signature.faceWeights) &&
            signature.faceWeights.some((weight) => weight >= 600),
        )
      : faces.some(faceLooksBold));
  const hasCff = signatures.some((signature) => signature?.hasCff);
  const hasVariable = signatures.some((signature) => signature?.hasVariable);
  const hasTrueTypeOutlines = signatures.some((signature) => signature?.hasTrueTypeOutlines);
  const hasBitmap =
    signatures.some((signature) => signature?.hasBitmap) && !hasTrueTypeOutlines && !hasCff;

  let outline = "unknown";
  if (hasCff) outline = "cff";
  else if (hasVariable) outline = "variable";
  else if (hasTrueTypeOutlines) outline = "truetype";
  else if (hasBitmap) outline = "bitmap";

  const risks = [];
  if (hasCff) risks.push("cff");
  if (hasVariable) risks.push("variable");
  if (!hasBold) risks.push("no-bold");
  if (outline === "bitmap") risks.push("bitmap");
  if (outline === "unknown") risks.push("unknown");

  const safeForPdf = risks.length === 0;
  const detectableRisks = risks.filter((risk) => risk !== "unknown");
  const badge = safeForPdf ? "PDF 友好" : detectableRisks.length > 0 ? "Type 3 风险" : "无法检测";
  const riskTags = safeForPdf
    ? [OUTLINE_LABELS[outline], hasBold ? "含粗体" : "无粗体"]
    : risks.map((risk) => RISK_LABELS[risk]);
  const summary = safeForPdf
    ? `${OUTLINE_LABELS[outline]} 轮廓 · 含真实粗体，Chrome 导出 PDF 时通常不会产生 Type 3。`
    : risks.map((risk) => RISK_SUMMARIES[risk]).join(" ");

  return Object.freeze({
    family: normalizedFamily,
    outline,
    outlineLabel: OUTLINE_LABELS[outline],
    hasBold,
    boldLabel: hasBold ? "含粗体" : "无粗体",
    risks: Object.freeze(risks),
    riskTags: Object.freeze(riskTags),
    safeForPdf,
    badge,
    summary,
  });
}

export function parseResumeFontInspection(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const family = typeof value.family === "string" ? value.family.trim() : "";
  if (!family || family.length > 120 || !Object.hasOwn(OUTLINE_LABELS, value.outline)) {
    return null;
  }
  if (
    typeof value.outlineLabel !== "string" ||
    typeof value.hasBold !== "boolean" ||
    typeof value.boldLabel !== "string" ||
    !Array.isArray(value.risks) ||
    !value.risks.every((risk) => Object.hasOwn(RISK_LABELS, risk)) ||
    !Array.isArray(value.riskTags) ||
    !value.riskTags.every((tag) => typeof tag === "string") ||
    typeof value.safeForPdf !== "boolean" ||
    typeof value.badge !== "string" ||
    typeof value.summary !== "string"
  ) {
    return null;
  }

  return Object.freeze({
    family,
    outline: value.outline,
    outlineLabel: value.outlineLabel,
    hasBold: value.hasBold,
    boldLabel: value.boldLabel,
    risks: Object.freeze([...value.risks]),
    riskTags: Object.freeze([...value.riskTags]),
    safeForPdf: value.safeForPdf,
    badge: value.badge,
    summary: value.summary,
  });
}

export function filterResumeFontOptionsByPdfSafety(options, inspectionsByFamily) {
  if (!Array.isArray(options)) return [];
  return options.filter((option) => {
    const family = typeof option?.family === "string" ? option.family.trim() : "";
    const inspection = inspectionsByFamily?.get(family.toLocaleLowerCase());
    if (inspection) return inspection.safeForPdf === true;
    return option?.source !== "installed";
  });
}
