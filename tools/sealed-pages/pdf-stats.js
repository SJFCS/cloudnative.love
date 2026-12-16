import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { DEFAULT_KEYRING_FILE, RESUME_ARTIFACT_FILE } from "./content.js";
import { decryptPageBytes } from "./format.js";
import { loadKeyring } from "./node.js";
import {
  RESUME_PDF_METADATA_FILE,
  RESUME_PDF_PUBLIC_DIRECTORY,
  RESUME_PDF_PUBLIC_URL_PREFIX,
} from "./resume-artifacts.js";
import { resolveColorMode, styleText, TERMINAL_STYLES } from "./site.js";

const PDF_WHITESPACE = new Set([0, 9, 10, 12, 13, 32]);
const PDF_DELIMITERS = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);
const OBJECT_HEADER_PATTERN = /(\d+)[\t\n\f\r ]+(\d+)[\t\n\f\r ]+obj(?=[\t\n\f\r /<[(%]|$)/g;
const SUBSET_PREFIX_PATTERN = /^[A-Z]{6}\+/;
const FONT_TYPE_LABELS = new Map([
  ["Type3", "Type 3"],
  ["CIDFontType2", "CID TrueType"],
  ["TrueType", "TrueType"],
  ["CIDFontType0", "CID CFF/OpenType"],
  ["Type0", "Type 0"],
  ["Type1", "Type 1"],
  ["MMType1", "MMType 1"],
  ["Type1C", "CFF"],
  ["CIDFontType0C", "CID CFF/OpenType"],
  ["OpenType", "OpenType"],
]);

function createDictionary(entries = new Map()) {
  return { kind: "dict", entries };
}

function createName(value) {
  return { kind: "name", value };
}

function createNumber(value) {
  return { kind: "number", value };
}

function createReference(id, generation) {
  return { kind: "ref", id, generation };
}

function isDictionary(value) {
  return value?.kind === "dict";
}

function isName(value, expected) {
  return value?.kind === "name" && (expected === undefined || value.value === expected);
}

function getEntry(dict, key) {
  return isDictionary(dict) ? dict.entries.get(key) : undefined;
}

function getName(value) {
  return isName(value) ? value.value : undefined;
}

function getNumber(value) {
  return value?.kind === "number" ? value.value : undefined;
}

function getReference(value) {
  return value?.kind === "ref" ? value : undefined;
}

function normalizeBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof ArrayBuffer) return Buffer.from(input);
  if (ArrayBuffer.isView(input)) {
    return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  }
  throw new TypeError("Expected PDF bytes as a Buffer, Uint8Array, or ArrayBuffer.");
}

function isTokenBoundary(byte) {
  return byte === undefined || PDF_WHITESPACE.has(byte) || PDF_DELIMITERS.has(byte);
}

function hexValue(byte) {
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30;
  if (byte >= 0x41 && byte <= 0x46) return byte - 0x37;
  if (byte >= 0x61 && byte <= 0x66) return byte - 0x57;
  return -1;
}

class PdfValueReader {
  constructor(bytes, offset = 0) {
    this.bytes = bytes;
    this.offset = offset;
  }

  skipWhitespaceAndComments() {
    while (this.offset < this.bytes.length) {
      const byte = this.bytes[this.offset];
      if (PDF_WHITESPACE.has(byte)) {
        this.offset += 1;
        continue;
      }
      if (byte === 0x25) {
        while (this.offset < this.bytes.length) {
          const commentByte = this.bytes[this.offset];
          this.offset += 1;
          if (commentByte === 10 || commentByte === 13) break;
        }
        continue;
      }
      break;
    }
  }

  parseValue(depth = 0) {
    if (depth > 100) throw new Error("PDF value nesting is too deep.");
    this.skipWhitespaceAndComments();
    const byte = this.bytes[this.offset];
    if (byte === undefined) throw new Error("Unexpected end of PDF object.");
    if (byte === 0x2f) return this.parseName();
    if (byte === 0x3c) {
      return this.bytes[this.offset + 1] === 0x3c
        ? this.parseDictionary(depth + 1)
        : this.parseHexString();
    }
    if (byte === 0x5b) return this.parseArray(depth + 1);
    if (byte === 0x28) {
      this.skipLiteralString();
      return { kind: "string", value: "" };
    }
    if (byte === 0x2b || byte === 0x2d || byte === 0x2e || (byte >= 0x30 && byte <= 0x39)) {
      return this.parseNumberOrReference();
    }
    const keyword = this.readKeyword();
    if (keyword === "true" || keyword === "false")
      return { kind: "boolean", value: keyword === "true" };
    if (keyword === "null") return { kind: "null" };
    throw new Error(`Unexpected PDF token "${keyword}".`);
  }

  parseName() {
    this.offset += 1;
    const bytes = [];
    while (this.offset < this.bytes.length) {
      const byte = this.bytes[this.offset];
      if (PDF_WHITESPACE.has(byte) || PDF_DELIMITERS.has(byte)) break;
      if (byte === 0x23) {
        const high = hexValue(this.bytes[this.offset + 1] ?? -1);
        const low = hexValue(this.bytes[this.offset + 2] ?? -1);
        if (high >= 0 && low >= 0) {
          bytes.push((high << 4) | low);
          this.offset += 3;
          continue;
        }
      }
      bytes.push(byte);
      this.offset += 1;
    }
    return createName(String.fromCharCode(...bytes));
  }

  parseNumberToken() {
    const start = this.offset;
    let sign = 1;
    if (this.bytes[this.offset] === 0x2b || this.bytes[this.offset] === 0x2d) {
      if (this.bytes[this.offset] === 0x2d) sign = -1;
      this.offset += 1;
    }
    let integerPart = 0;
    let fractionPart = 0;
    let fractionScale = 1;
    let hasDigits = false;
    let isInteger = true;
    while (this.offset < this.bytes.length) {
      const byte = this.bytes[this.offset];
      if (byte >= 0x30 && byte <= 0x39) {
        integerPart = integerPart * 10 + (byte - 0x30);
        hasDigits = true;
        this.offset += 1;
        continue;
      }
      break;
    }
    if (this.bytes[this.offset] === 0x2e) {
      isInteger = false;
      this.offset += 1;
      while (this.offset < this.bytes.length) {
        const byte = this.bytes[this.offset];
        if (byte < 0x30 || byte > 0x39) break;
        fractionPart = fractionPart * 10 + (byte - 0x30);
        fractionScale *= 10;
        hasDigits = true;
        this.offset += 1;
      }
    }
    if (!hasDigits || this.offset === start) throw new Error("Invalid PDF number.");
    const value = sign * (integerPart + fractionPart / fractionScale);
    return { value, isInteger };
  }

  parseNumberOrReference() {
    const first = this.parseNumberToken();
    if (first.isInteger && first.value >= 0) {
      const savedOffset = this.offset;
      this.skipWhitespaceAndComments();
      try {
        const second = this.parseNumberToken();
        if (second.isInteger && second.value >= 0) {
          this.skipWhitespaceAndComments();
          if (this.bytes[this.offset] === 0x52 && isTokenBoundary(this.bytes[this.offset + 1])) {
            this.offset += 1;
            return createReference(first.value, second.value);
          }
        }
      } catch {
        this.offset = savedOffset;
      }
      this.offset = savedOffset;
    }
    return createNumber(first.value);
  }

  parseArray(depth) {
    this.offset += 1;
    const values = [];
    while (this.offset < this.bytes.length) {
      this.skipWhitespaceAndComments();
      if (this.bytes[this.offset] === 0x5d) {
        this.offset += 1;
        return values;
      }
      values.push(this.parseValue(depth));
    }
    throw new Error("Unterminated PDF array.");
  }

  parseDictionary(depth) {
    this.offset += 2;
    const entries = new Map();
    while (this.offset < this.bytes.length) {
      this.skipWhitespaceAndComments();
      if (this.bytes[this.offset] === 0x3e && this.bytes[this.offset + 1] === 0x3e) {
        this.offset += 2;
        return createDictionary(entries);
      }
      const key = this.parseName();
      entries.set(key.value, this.parseValue(depth));
    }
    throw new Error("Unterminated PDF dictionary.");
  }

  parseHexString() {
    this.offset += 1;
    while (this.offset < this.bytes.length) {
      if (this.bytes[this.offset] === 0x3e) {
        this.offset += 1;
        return { kind: "string", value: "" };
      }
      this.offset += 1;
    }
    throw new Error("Unterminated PDF hex string.");
  }

  skipLiteralString() {
    this.offset += 1;
    let depth = 1;
    while (this.offset < this.bytes.length && depth > 0) {
      const byte = this.bytes[this.offset];
      this.offset += 1;
      if (byte === 0x5c) {
        this.offset += 1;
      } else if (byte === 0x28) {
        depth += 1;
      } else if (byte === 0x29) {
        depth -= 1;
      }
    }
    if (depth !== 0) throw new Error("Unterminated PDF string.");
  }

  readKeyword() {
    const start = this.offset;
    while (this.offset < this.bytes.length) {
      const byte = this.bytes[this.offset];
      if (PDF_WHITESPACE.has(byte) || PDF_DELIMITERS.has(byte)) break;
      this.offset += 1;
    }
    if (this.offset === start) throw new Error("Expected a PDF token.");
    return this.bytes.toString("latin1", start, this.offset);
  }
}

function startsWithAscii(buffer, offset, text) {
  if (offset < 0 || offset + text.length > buffer.length) return false;
  for (let index = 0; index < text.length; index += 1) {
    if (buffer[offset + index] !== text.charCodeAt(index)) return false;
  }
  return true;
}

function skipStreamLineBreak(buffer, offset) {
  if (buffer[offset] === 13 && buffer[offset + 1] === 10) return offset + 2;
  if (buffer[offset] === 10 || buffer[offset] === 13) return offset + 1;
  return offset;
}

function findEndObject(buffer, offset) {
  const position = buffer.indexOf("endobj", offset);
  return position === -1 ? offset : position + 6;
}

function locateStream(buffer, value, valueEnd) {
  if (!isDictionary(value)) return null;
  const reader = new PdfValueReader(buffer, valueEnd);
  reader.skipWhitespaceAndComments();
  if (!startsWithAscii(buffer, reader.offset, "stream")) return null;
  const afterKeyword = reader.offset + 6;
  if (!isTokenBoundary(buffer[afterKeyword])) return null;
  const streamStart = skipStreamLineBreak(buffer, afterKeyword);
  const declaredLength = getNumber(getEntry(value, "Length"));

  let streamEnd = null;
  let endstreamOffset = null;
  if (Number.isInteger(declaredLength) && declaredLength >= 0) {
    const candidateEnd = streamStart + declaredLength;
    if (candidateEnd <= buffer.length) {
      let probe = skipStreamLineBreak(buffer, candidateEnd);
      while (PDF_WHITESPACE.has(buffer[probe])) probe += 1;
      if (startsWithAscii(buffer, probe, "endstream")) {
        streamEnd = candidateEnd;
        endstreamOffset = probe;
      }
    }
  }

  if (streamEnd === null) {
    endstreamOffset = buffer.indexOf("endstream", streamStart);
    if (endstreamOffset === -1) return null;
    streamEnd = endstreamOffset;
    if (buffer[streamEnd - 1] === 10) streamEnd -= 1;
    if (buffer[streamEnd - 1] === 13) streamEnd -= 1;
  }

  const endOffset = findEndObject(buffer, endstreamOffset + 9);
  return {
    streamBytes: buffer.subarray(streamStart, streamEnd),
    endOffset,
  };
}

function parseIndirectObject(buffer, id, generation, objectOffset, bodyStart) {
  const reader = new PdfValueReader(buffer, bodyStart);
  const value = reader.parseValue();
  const valueEnd = reader.offset;
  const stream = locateStream(buffer, value, valueEnd);
  const endOffset = stream?.endOffset ?? findEndObject(buffer, valueEnd);
  return {
    id,
    generation,
    objectOffset,
    value,
    streamBytes: stream?.streamBytes ?? null,
    rawBytes: Math.max(0, endOffset - objectOffset),
    inlineBytes: valueEnd - bodyStart,
    compressed: false,
    endOffset: Math.max(endOffset, valueEnd),
  };
}

function scanDirectObjects(buffer) {
  const source = buffer.toString("latin1");
  const objects = new Map();
  let searchOffset = 0;
  while (searchOffset < buffer.length) {
    OBJECT_HEADER_PATTERN.lastIndex = searchOffset;
    const match = OBJECT_HEADER_PATTERN.exec(source);
    if (!match) break;
    const id = Number(match[1]);
    const generation = Number(match[2]);
    const objectOffset = match.index;
    const bodyStart = OBJECT_HEADER_PATTERN.lastIndex;
    try {
      const record = parseIndirectObject(buffer, id, generation, objectOffset, bodyStart);
      const existing = objects.get(id);
      if (!existing || record.objectOffset >= existing.objectOffset) objects.set(id, record);
      searchOffset = Math.max(record.endOffset, OBJECT_HEADER_PATTERN.lastIndex);
    } catch {
      searchOffset = Math.max(bodyStart, OBJECT_HEADER_PATTERN.lastIndex);
    }
  }
  return objects;
}

function resolveValue(value, objects, seen = new Set()) {
  let current = value;
  while (current?.kind === "ref") {
    if (seen.has(current.id)) return current;
    seen.add(current.id);
    current = objects.get(current.id)?.value;
  }
  return current;
}

function resolveRecord(value, objects) {
  if (value?.kind === "ref") return objects.get(value.id) ?? null;
  return null;
}

function applyPngPredictor(data, params) {
  const predictor = getNumber(getEntry(params, "Predictor")) ?? 1;
  if (predictor <= 1) return data;
  const colors = getNumber(getEntry(params, "Colors")) ?? 1;
  const bitsPerComponent = getNumber(getEntry(params, "BitsPerComponent")) ?? 8;
  const columns = getNumber(getEntry(params, "Columns")) ?? 1;
  const bytesPerPixel = Math.max(1, Math.ceil((colors * bitsPerComponent) / 8));
  const rowBytes = Math.ceil((colors * bitsPerComponent * columns) / 8);
  if (predictor === 2) return data;
  if (predictor < 10 || predictor > 15 || rowBytes <= 0) return data;

  const rows = Math.floor(data.length / (rowBytes + 1));
  const output = Buffer.alloc(rows * rowBytes);
  let previous = Buffer.alloc(rowBytes);
  for (let rowIndex = 0; rowIndex < rows; rowIndex += 1) {
    const inputStart = rowIndex * (rowBytes + 1);
    const filter = data[inputStart];
    const row = Buffer.alloc(rowBytes);
    for (let index = 0; index < rowBytes; index += 1) {
      const raw = data[inputStart + 1 + index];
      const left = index >= bytesPerPixel ? row[index - bytesPerPixel] : 0;
      const up = previous[index];
      const upperLeft = index >= bytesPerPixel ? previous[index - bytesPerPixel] : 0;
      if (filter === 1) row[index] = (raw + left) & 0xff;
      else if (filter === 2) row[index] = (raw + up) & 0xff;
      else if (filter === 3) row[index] = (raw + Math.floor((left + up) / 2)) & 0xff;
      else if (filter === 4) {
        const estimate = left + up - upperLeft;
        const leftDistance = Math.abs(estimate - left);
        const upDistance = Math.abs(estimate - up);
        const upperLeftDistance = Math.abs(estimate - upperLeft);
        const peak =
          leftDistance <= upDistance && leftDistance <= upperLeftDistance
            ? left
            : upDistance <= upperLeftDistance
              ? up
              : upperLeft;
        row[index] = (raw + peak) & 0xff;
      } else {
        row[index] = raw;
      }
    }
    row.copy(output, rowIndex * rowBytes);
    previous = row;
  }
  return output;
}

function decodePdfStream(record, objects, warnings) {
  if (!record?.streamBytes) return null;
  const filterValue = resolveValue(getEntry(record.value, "Filter"), objects);
  if (!filterValue) return record.streamBytes;
  const filters = Array.isArray(filterValue) ? filterValue : [filterValue];
  const parametersValue = resolveValue(getEntry(record.value, "DecodeParms"), objects);
  const parameterList = Array.isArray(parametersValue) ? parametersValue : [parametersValue];
  let data = record.streamBytes;

  for (let index = filters.length - 1; index >= 0; index -= 1) {
    const filter = getName(resolveValue(filters[index], objects));
    if (filter !== "FlateDecode" && filter !== "Fl") {
      warnings.add(`Unsupported PDF stream filter: ${filter ?? "unknown"}.`);
      return null;
    }
    try {
      data = inflateSync(data);
      const params = resolveValue(parameterList[index], objects);
      if (isDictionary(params)) data = applyPngPredictor(data, params);
    } catch {
      warnings.add("Unable to decode a compressed PDF object stream.");
      return null;
    }
  }
  return data;
}

function expandObjectStreams(objects, warnings) {
  const objectStreams = [...objects.values()].filter(
    (record) =>
      isName(getEntry(record.value, "Type"), "ObjStm") && record.streamBytes && !record.compressed,
  );
  for (const container of objectStreams) {
    const decoded = decodePdfStream(container, objects, warnings);
    if (!decoded) continue;
    const count = getNumber(resolveValue(getEntry(container.value, "N"), objects));
    const first = getNumber(resolveValue(getEntry(container.value, "First"), objects));
    if (!Number.isInteger(count) || count < 0 || count > 100_000 || !Number.isInteger(first)) {
      warnings.add(`Invalid object stream ${container.id}.`);
      continue;
    }
    try {
      const header = new PdfValueReader(decoded, 0);
      const entries = [];
      for (let index = 0; index < count; index += 1) {
        const objectId = header.parseNumberToken().value;
        const relativeOffset = header.parseNumberToken().value;
        entries.push({ objectId, relativeOffset });
      }
      for (let index = 0; index < entries.length; index += 1) {
        const entry = entries[index];
        const start = first + entry.relativeOffset;
        const nextOffset =
          index + 1 < entries.length ? first + entries[index + 1].relativeOffset : decoded.length;
        if (start < 0 || start >= decoded.length || nextOffset < start) continue;
        const reader = new PdfValueReader(decoded, start);
        const value = reader.parseValue();
        const existing = objects.get(entry.objectId);
        if (existing && !existing.compressed && existing.objectOffset >= container.objectOffset) {
          continue;
        }
        objects.set(entry.objectId, {
          id: entry.objectId,
          generation: 0,
          objectOffset: container.objectOffset,
          value,
          streamBytes: null,
          rawBytes: 0,
          inlineBytes: Math.max(0, nextOffset - start),
          compressed: true,
          endOffset: container.endOffset,
        });
      }
    } catch {
      warnings.add(`Unable to parse object stream ${container.id}.`);
    }
  }
}

function parsePdfObjects(buffer) {
  const warnings = new Set();
  const objects = scanDirectObjects(buffer);
  expandObjectStreams(objects, warnings);
  return { objects, warnings };
}

function objectByteSize(record) {
  if (!record) return 0;
  return record.compressed ? record.inlineBytes : record.rawBytes;
}

function collectReferenceIds(value, target = new Set()) {
  if (value?.kind === "ref") {
    target.add(value.id);
    return target;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectReferenceIds(item, target);
    return target;
  }
  if (isDictionary(value)) {
    for (const entry of value.entries.values()) collectReferenceIds(entry, target);
  }
  return target;
}

function fontTypeLabel(subtype) {
  return FONT_TYPE_LABELS.get(subtype) ?? subtype ?? "Unknown";
}

function normalizeFontName(name) {
  if (!name) return "(unnamed)";
  return name.replace(SUBSET_PREFIX_PATTERN, "");
}

function resolveInheritedResources(pageRecord, objects) {
  let current = pageRecord;
  const seen = new Set();
  while (current) {
    const resources = getEntry(current.value, "Resources");
    if (resources) {
      const reference = getReference(resources);
      return {
        value: resolveValue(resources, objects),
        id: reference?.id ?? null,
      };
    }
    const parentReference = getReference(getEntry(current.value, "Parent"));
    if (!parentReference || seen.has(parentReference.id)) return null;
    seen.add(parentReference.id);
    current = objects.get(parentReference.id) ?? null;
  }
  return null;
}

function collectResourceEntries(pageRecords, objects, warnings) {
  const fontEntries = [];
  const imageRecords = new Map();
  const seenFontKeys = new Set();
  const seenResourceIds = new Set();
  let sawResources = false;

  const visitResources = (resourcesValue, resourcesId, fallbackKey) => {
    const resources = resolveValue(resourcesValue, objects);
    if (!isDictionary(resources)) return;
    if (resourcesId !== null) {
      if (seenResourceIds.has(resourcesId)) return;
      seenResourceIds.add(resourcesId);
    }
    sawResources = true;

    const fontMap = resolveValue(getEntry(resources, "Font"), objects);
    if (isDictionary(fontMap)) {
      for (const [resourceName, fontValue] of fontMap.entries) {
        const reference = getReference(fontValue);
        const fontDictionary = resolveValue(fontValue, objects);
        if (!isDictionary(fontDictionary)) continue;
        const key = reference
          ? `ref:${reference.id}`
          : `${fallbackKey}:font:${resourceName}:${fontEntries.length}`;
        if (seenFontKeys.has(key)) continue;
        seenFontKeys.add(key);
        fontEntries.push({
          key,
          resourceName,
          referenceId: reference?.id ?? null,
          value: fontDictionary,
        });
      }
    }

    const visitXObjectValue = (xObjectValue, resourceName, contextKey) => {
      const reference = getReference(xObjectValue);
      const record = reference ? (objects.get(reference.id) ?? null) : null;
      const dictionary = record?.value ?? resolveValue(xObjectValue, objects);
      if (!isDictionary(dictionary)) return;
      const subtype = getName(getEntry(dictionary, "Subtype"));
      if (subtype === "Image") {
        const key = reference?.id ?? `${contextKey}:image:${resourceName}`;
        if (!imageRecords.has(key)) {
          imageRecords.set(key, { record, dictionary, resourceName });
        }
      } else if (subtype === "Form") {
        const formResources = getEntry(dictionary, "Resources");
        if (formResources) {
          const formReference = getReference(formResources);
          visitResources(
            formResources,
            formReference?.id ?? null,
            `${contextKey}:form:${reference?.id ?? resourceName}`,
          );
        }
      }
    };

    const xObjectMap = resolveValue(getEntry(resources, "XObject"), objects);
    if (isDictionary(xObjectMap)) {
      for (const [resourceName, xObjectValue] of xObjectMap.entries) {
        visitXObjectValue(xObjectValue, resourceName, fallbackKey);
      }
    }

    const extGStateMap = resolveValue(getEntry(resources, "ExtGState"), objects);
    if (isDictionary(extGStateMap)) {
      for (const [resourceName, stateValue] of extGStateMap.entries) {
        const stateDictionary = resolveValue(stateValue, objects);
        if (!isDictionary(stateDictionary)) continue;
        const softMaskValue = resolveValue(getEntry(stateDictionary, "SMask"), objects);
        if (!isDictionary(softMaskValue)) continue;
        const maskGroup = getEntry(softMaskValue, "G");
        if (maskGroup) {
          visitXObjectValue(maskGroup, `smask:${resourceName}`, `${fallbackKey}:extgstate`);
        }
      }
    }
  };

  for (const page of pageRecords) {
    const resolved = resolveInheritedResources(page, objects);
    if (resolved) visitResources(resolved.value, resolved.id, `page:${page.id}`);
  }

  if (!sawResources) {
    warnings.add("Page resources were not found; font and image counts use all objects.");
    return { fontEntries: null, imageRecords: null };
  }
  return { fontEntries, imageRecords };
}

function collectFallbackFontEntries(objects) {
  const descendants = new Set();
  for (const record of objects.values()) {
    if (!isDictionary(record.value) || !isName(getEntry(record.value, "Type"), "Font")) continue;
    if (!isName(getEntry(record.value, "Subtype"), "Type0")) continue;
    const descendantValue = resolveValue(getEntry(record.value, "DescendantFonts"), objects);
    if (!Array.isArray(descendantValue)) continue;
    for (const descendant of descendantValue) {
      const reference = getReference(descendant);
      if (reference) descendants.add(reference.id);
    }
  }
  return [...objects.values()]
    .filter(
      (record) =>
        !descendants.has(record.id) &&
        isDictionary(record.value) &&
        isName(getEntry(record.value, "Type"), "Font") &&
        isName(getEntry(record.value, "Subtype")),
    )
    .sort((left, right) => left.id - right.id)
    .map((record) => ({
      key: `ref:${record.id}`,
      resourceName: null,
      referenceId: record.id,
      value: record.value,
    }));
}

function collectFallbackImageRecords(objects) {
  const images = new Map();
  for (const record of objects.values()) {
    if (isDictionary(record.value) && isName(getEntry(record.value, "Subtype"), "Image")) {
      images.set(record.id, { record, dictionary: record.value, resourceName: null });
    }
  }
  return images;
}

function describeLogicalFont(entry, objects) {
  const topRecord = entry.referenceId === null ? null : (objects.get(entry.referenceId) ?? null);
  const topSubtype = getName(getEntry(entry.value, "Subtype")) ?? "Unknown";
  let effectiveSubtype = topSubtype;
  let baseName = getName(getEntry(entry.value, "BaseFont"));
  let targetDictionary = entry.value;
  let targetRecord = topRecord;

  if (topSubtype === "Type0") {
    const descendantValue = resolveValue(getEntry(entry.value, "DescendantFonts"), objects);
    const firstDescendant = Array.isArray(descendantValue) ? descendantValue[0] : null;
    const descendantRecord = resolveRecord(firstDescendant, objects);
    const descendantDictionary = descendantRecord?.value ?? resolveValue(firstDescendant, objects);
    if (isDictionary(descendantDictionary)) {
      effectiveSubtype = getName(getEntry(descendantDictionary, "Subtype")) ?? topSubtype;
      baseName = getName(getEntry(descendantDictionary, "BaseFont")) ?? baseName;
      targetDictionary = descendantDictionary;
      targetRecord = descendantRecord;
    }
  }

  if (!baseName) {
    const descriptor = resolveValue(getEntry(targetDictionary, "FontDescriptor"), objects);
    baseName = getName(getEntry(descriptor, "FontName"));
  }

  return {
    entry,
    topRecord,
    targetRecord,
    topSubtype,
    effectiveSubtype,
    name: normalizeFontName(baseName),
    targetDictionary,
  };
}

function addGroupedCount(map, key, create, increment = {}) {
  let current = map.get(key);
  if (!current) {
    current = { ...create, count: 0, bytes: 0 };
    map.set(key, current);
  }
  current.count += 1;
  for (const [field, value] of Object.entries(increment)) current[field] += value;
  return current;
}

function ratioOf(bytes, total) {
  return total > 0 ? bytes / total : 0;
}

export function analyzePdfBytes(input, options = {}) {
  const buffer = normalizeBuffer(input);
  const headerWindow = buffer.subarray(0, Math.min(buffer.length, 1024));
  if (headerWindow.indexOf("%PDF-") === -1) {
    throw new Error("Not a PDF file: missing %PDF- header.");
  }

  const { objects, warnings } = parsePdfObjects(buffer);
  const records = [...objects.values()];
  const pageRecords = records
    .filter(
      (record) => isDictionary(record.value) && isName(getEntry(record.value, "Type"), "Page"),
    )
    .sort((left, right) => left.id - right.id);

  const collected = collectResourceEntries(pageRecords, objects, warnings);
  const fontEntries = collected.fontEntries ?? collectFallbackFontEntries(objects);
  const imageRecords = collected.imageRecords ?? collectFallbackImageRecords(objects);
  const logicalFonts = fontEntries
    .map((entry) => describeLogicalFont(entry, objects))
    .sort((left, right) => (left.topRecord?.id ?? 0) - (right.topRecord?.id ?? 0));

  const fontsByType = new Map();
  const fontGroups = new Map();
  const type3Groups = new Map();
  const type3AssignedIds = new Set();
  const embeddedFontIds = new Set();
  const ownedObjectKinds = new Map();

  const registerOwnedObject = (objectId, information) => {
    if (objectId !== null && objectId !== undefined && !ownedObjectKinds.has(objectId)) {
      ownedObjectKinds.set(objectId, information);
    }
  };

  for (const font of logicalFonts) {
    addGroupedCount(fontsByType, font.effectiveSubtype, {
      subtype: font.effectiveSubtype,
      type: fontTypeLabel(font.effectiveSubtype),
    });
    addGroupedCount(fontGroups, `${font.effectiveSubtype}\u0000${font.name}`, {
      name: font.name,
      subtype: font.effectiveSubtype,
      type: fontTypeLabel(font.effectiveSubtype),
    });

    const descriptorValue = resolveValue(
      getEntry(font.targetDictionary, "FontDescriptor"),
      objects,
    );
    if (isDictionary(descriptorValue)) {
      for (const field of ["FontFile", "FontFile2", "FontFile3"]) {
        const streamReference = getReference(getEntry(descriptorValue, field));
        if (!streamReference) continue;
        const streamRecord = objects.get(streamReference.id);
        if (!streamRecord?.streamBytes) continue;
        embeddedFontIds.add(streamReference.id);
        registerOwnedObject(streamReference.id, {
          kind: "Embedded font stream",
          label: font.name,
        });
      }
    }

    if (font.effectiveSubtype !== "Type3") continue;

    const relatedIds = new Set();
    if (font.topRecord) relatedIds.add(font.topRecord.id);
    for (const field of ["CharProcs", "Encoding", "ToUnicode", "FontDescriptor"]) {
      collectReferenceIds(getEntry(font.targetDictionary, field), relatedIds);
    }

    let allocatedBytes = 0;
    for (const objectId of relatedIds) {
      if (type3AssignedIds.has(objectId)) continue;
      type3AssignedIds.add(objectId);
      const record = objects.get(objectId);
      allocatedBytes += objectByteSize(record);
      if (record?.streamBytes) {
        registerOwnedObject(objectId, {
          kind: "Type 3 glyph stream",
          label: font.name,
        });
      } else {
        registerOwnedObject(objectId, {
          kind: "Type 3 font object",
          label: font.name,
        });
      }
    }
    if (font.topRecord) {
      registerOwnedObject(font.topRecord.id, {
        kind: "Type 3 font object",
        label: font.name,
      });
    }
    addGroupedCount(
      type3Groups,
      font.name,
      { name: font.name, type: "Type 3" },
      { bytes: allocatedBytes },
    );

    const group = fontGroups.get(`Type3\u0000${font.name}`);
    if (group) group.bytes += allocatedBytes;
  }

  let type3RelatedBytes = 0;
  const type3OwnedObjects = new Set();
  for (const font of logicalFonts) {
    if (font.effectiveSubtype !== "Type3") continue;
    const relatedIds = new Set();
    if (font.topRecord) relatedIds.add(font.topRecord.id);
    for (const field of ["CharProcs", "Encoding", "ToUnicode", "FontDescriptor"]) {
      collectReferenceIds(getEntry(font.targetDictionary, field), relatedIds);
    }
    for (const objectId of relatedIds) {
      if (type3OwnedObjects.has(objectId)) continue;
      type3OwnedObjects.add(objectId);
      type3RelatedBytes += objectByteSize(objects.get(objectId));
    }
  }

  const imageIds = new Set();
  let imageBytes = 0;
  for (const [key, image] of imageRecords) {
    if (imageIds.has(key)) continue;
    imageIds.add(key);
    const record = image.record;
    const bytes = objectByteSize(record);
    imageBytes += bytes;
    if (record) {
      registerOwnedObject(record.id, { kind: "Image", label: image.resourceName ?? "Image" });
    }
  }

  let embeddedFontBytes = 0;
  for (const objectId of embeddedFontIds) {
    embeddedFontBytes += objectByteSize(objects.get(objectId));
  }

  const type3Fonts = [...type3Groups.values()].sort(
    (left, right) => right.count - left.count || right.bytes - left.bytes,
  );
  const type3Count = logicalFonts.filter((font) => font.effectiveSubtype === "Type3").length;
  const largestObjects = records
    .filter((record) => record.rawBytes > 0)
    .sort((left, right) => right.rawBytes - left.rawBytes)
    .slice(0, 8)
    .map((record) => {
      const owned = ownedObjectKinds.get(record.id);
      let kind = owned?.kind;
      let label = owned?.label;
      if (!kind && record.streamBytes) {
        kind = "Stream";
        label =
          getName(getEntry(record.value, "Subtype")) ?? getName(getEntry(record.value, "Type"));
      }
      if (!kind) {
        kind = getName(getEntry(record.value, "Type")) ?? "Object";
        label = getName(getEntry(record.value, "Subtype")) ?? null;
      }
      return {
        objectId: record.id,
        bytes: record.rawBytes,
        ratio: ratioOf(record.rawBytes, buffer.length),
        kind,
        label,
      };
    });

  return {
    source: typeof options.source === "string" ? options.source : null,
    bytes: buffer.length,
    pages: pageRecords.length,
    objects: objects.size,
    fonts: {
      total: logicalFonts.length,
      fontObjects: records.filter(
        (record) => isDictionary(record.value) && isName(getEntry(record.value, "Type"), "Font"),
      ).length,
      byType: [...fontsByType.values()]
        .map(({ subtype, type, count }) => ({ subtype, type, count }))
        .sort((left, right) => right.count - left.count || left.type.localeCompare(right.type)),
      groups: [...fontGroups.values()].sort(
        (left, right) => right.count - left.count || right.bytes - left.bytes,
      ),
      embedded: {
        count: embeddedFontIds.size,
        bytes: embeddedFontBytes,
        ratio: ratioOf(embeddedFontBytes, buffer.length),
      },
    },
    type3: {
      detected: type3Count > 0,
      count: type3Count,
      relatedObjects: type3OwnedObjects.size,
      relatedBytes: type3RelatedBytes,
      ratio: ratioOf(type3RelatedBytes, buffer.length),
      fonts: type3Fonts,
    },
    images: {
      count: imageRecords.size,
      bytes: imageBytes,
      ratio: ratioOf(imageBytes, buffer.length),
    },
    largestObjects,
    warnings: [...warnings],
  };
}

export async function analyzePdfFile(path, options = {}) {
  const absolutePath = resolve(options.projectRoot ?? process.cwd(), path);
  const bytes = await readFile(absolutePath);
  return analyzePdfBytes(bytes, { source: options.source ?? path });
}

export async function analyzePublishedResumePdfs(options = {}) {
  const projectRoot = resolve(options.projectRoot ?? process.cwd());
  const keyringPath = resolve(
    projectRoot,
    options.keyringPath ?? process.env.SEALED_PAGES_KEYRING ?? DEFAULT_KEYRING_FILE,
  );
  const [pdfArtifactText, resumeArtifactText] = await Promise.all([
    readFile(resolve(projectRoot, RESUME_PDF_METADATA_FILE), "utf8"),
    readFile(resolve(projectRoot, RESUME_ARTIFACT_FILE), "utf8"),
  ]);
  const pdfArtifact = JSON.parse(pdfArtifactText);
  const resumeArtifact = JSON.parse(resumeArtifactText);
  if (!Array.isArray(pdfArtifact?.documents) || typeof resumeArtifact?.keyId !== "string") {
    throw new Error('Published resume PDF metadata is invalid. Run "pnpm sealed:pdf" again.');
  }
  const keys = await loadKeyring(keyringPath);
  const key = keys.get(resumeArtifact.keyId);
  if (!key) {
    throw new Error(`No key exists for "${resumeArtifact.keyId}" in ${keyringPath}.`);
  }

  const documents = [];
  for (const document of pdfArtifact.documents) {
    if (
      typeof document?.kind !== "string" ||
      typeof document?.artifactId !== "string" ||
      typeof document?.buildId !== "string" ||
      typeof document?.ciphertextUrl !== "string" ||
      !document.ciphertextUrl.startsWith(`${RESUME_PDF_PUBLIC_URL_PREFIX}/`)
    ) {
      throw new Error("Published resume PDF metadata contains an invalid document.");
    }
    const relativePath = document.ciphertextUrl.slice(RESUME_PDF_PUBLIC_URL_PREFIX.length + 1);
    const envelope = await readFile(
      resolve(projectRoot, RESUME_PDF_PUBLIC_DIRECTORY, relativePath),
    );
    const plaintext = await decryptPageBytes(envelope, key, {
      pageId: document.artifactId,
      buildId: document.buildId,
    });
    documents.push(
      analyzePdfBytes(plaintext, {
        source: document.kind,
      }),
    );
  }
  return documents;
}

export function formatPdfByteCount(bytes) {
  if (!Number.isFinite(bytes)) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatPercent(ratio) {
  return `${(ratio * 100).toFixed(1)}%`;
}

export function formatPdfStatistics(documents, options = {}) {
  const useColor = resolveColorMode(options.color);
  const paint = (text, style) => styleText(text, style, useColor);
  const label = (text) => paint(text, TERMINAL_STYLES.dim);
  const separator = paint("·", TERMINAL_STYLES.dim);
  const lines = [
    `${paint("PDF statistics", TERMINAL_STYLES.boldCyan)} ${paint(
      "(report only; Type 3 does not set a failure exit code)",
      TERMINAL_STYLES.dim,
    )}`,
  ];
  for (const stat of documents) {
    lines.push("");
    lines.push(
      `${paint(stat.source ?? "PDF", TERMINAL_STYLES.boldYellow)} ${separator} ${paint(
        formatPdfByteCount(stat.bytes),
        TERMINAL_STYLES.cyan,
      )} ${paint(`(${stat.bytes.toLocaleString("en-US")} bytes)`, TERMINAL_STYLES.dim)}`,
    );
    lines.push(
      `  ${label("Pages:")} ${paint(String(stat.pages), TERMINAL_STYLES.cyan)} ${separator} ${label(
        "Objects:",
      )} ${paint(String(stat.objects), TERMINAL_STYLES.cyan)}`,
    );
    lines.push(
      `  ${label("Fonts:")} ${paint(String(stat.fonts.total), TERMINAL_STYLES.cyan)} ${paint(
        "logical",
        TERMINAL_STYLES.dim,
      )} ${paint(`(${stat.fonts.fontObjects} font objects)`, TERMINAL_STYLES.dim)}`,
    );
    if (stat.fonts.byType.length === 0) {
      lines.push(`    ${paint("none", TERMINAL_STYLES.dim)}`);
    } else {
      for (const item of stat.fonts.byType) {
        const typeStyle = item.subtype === "Type3" ? TERMINAL_STYLES.red : TERMINAL_STYLES.cyan;
        lines.push(
          `    ${paint(item.type, typeStyle)}${paint(":", TERMINAL_STYLES.dim)} ${paint(
            String(item.count),
            typeStyle,
          )}`,
        );
      }
    }
    const type3Message = stat.type3.detected
      ? `${paint(String(stat.type3.count), TERMINAL_STYLES.boldRed)} ${separator} ${paint(
          `related ${formatPdfByteCount(stat.type3.relatedBytes)} (${formatPercent(stat.type3.ratio)})`,
          TERMINAL_STYLES.red,
        )}`
      : paint("0", TERMINAL_STYLES.green);
    lines.push(
      `  ${paint(
        "Type 3:",
        stat.type3.detected ? TERMINAL_STYLES.boldRed : TERMINAL_STYLES.dim,
      )} ${type3Message}`,
    );
    for (const font of stat.type3.fonts.slice(0, 12)) {
      lines.push(
        `    ${paint(font.name, TERMINAL_STYLES.red)} ${paint(
          `×${font.count}`,
          TERMINAL_STYLES.boldRed,
        )} ${separator} ${paint(formatPdfByteCount(font.bytes), TERMINAL_STYLES.yellow)}`,
      );
    }
    if (stat.type3.fonts.length > 12) {
      lines.push(`    ${paint(`… ${stat.type3.fonts.length - 12} more`, TERMINAL_STYLES.dim)}`);
    }
    lines.push(
      `  ${label("Embedded font data:")} ${paint(
        String(stat.fonts.embedded.count),
        TERMINAL_STYLES.cyan,
      )} ${paint("stream(s)", TERMINAL_STYLES.dim)} ${separator} ${paint(
        formatPdfByteCount(stat.fonts.embedded.bytes),
        TERMINAL_STYLES.cyan,
      )} ${paint(`(${formatPercent(stat.fonts.embedded.ratio)})`, TERMINAL_STYLES.dim)}`,
    );
    lines.push(
      `  ${label("Images:")} ${paint(String(stat.images.count), TERMINAL_STYLES.magenta)} ${separator} ${paint(
        formatPdfByteCount(stat.images.bytes),
        TERMINAL_STYLES.magenta,
      )} ${paint(`(${formatPercent(stat.images.ratio)})`, TERMINAL_STYLES.dim)}`,
    );
    if (stat.largestObjects.length > 0) {
      lines.push(`  ${label("Largest objects:")}`);
      for (const object of stat.largestObjects.slice(0, 5)) {
        const objectLabel = object.label
          ? ` ${separator} ${paint(object.label, TERMINAL_STYLES.dim)}`
          : "";
        const kindStyle = object.kind.startsWith("Type 3")
          ? TERMINAL_STYLES.red
          : TERMINAL_STYLES.cyan;
        lines.push(
          `    ${paint(`object ${object.objectId}`, TERMINAL_STYLES.dim)}${paint(":", TERMINAL_STYLES.dim)} ${paint(object.kind, kindStyle)}${objectLabel} ${separator} ${paint(
            formatPdfByteCount(object.bytes),
            TERMINAL_STYLES.yellow,
          )} ${paint(`(${formatPercent(object.ratio)})`, TERMINAL_STYLES.dim)}`,
        );
      }
    }
    if (stat.warnings.length > 0) {
      lines.push(`  ${paint("Warnings:", TERMINAL_STYLES.boldYellow)}`);
      for (const warning of stat.warnings) {
        lines.push(`    ${paint(warning, TERMINAL_STYLES.yellow)}`);
      }
    }
  }
  return lines.join("\n");
}
