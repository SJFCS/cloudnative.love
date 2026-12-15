import { isAlias, isMap, isScalar, isSeq, parseDocument } from "yaml";

export function resolveResumeYamlPath(source, offset) {
  if (typeof source !== "string" || !source.trim()) return null;
  const cursor = Math.min(
    Math.max(Number.isFinite(offset) ? Math.round(offset) : 0, 0),
    source.length,
  );
  let document;
  try {
    document = parseDocument(source, { keepSourceTokens: false });
  } catch {
    return null;
  }

  const candidates = [];
  collectCandidates(document.contents, "", candidates, source.length);
  if (candidates.length === 0) return null;

  const lineStart = findLineStart(source, cursor);
  const lineEnd = findLineEnd(source, lineStart);
  const tokenStart = findLineTokenStart(source, lineStart, lineEnd);
  if (tokenStart === null) return null;
  const overlapping = candidates.filter(
    (candidate) => candidate.start <= tokenStart && candidate.end > tokenStart,
  );
  if (overlapping.length === 0) return null;

  overlapping.sort((left, right) => {
    if (right.depth !== left.depth) return right.depth - left.depth;
    const leftContains = left.start <= cursor && cursor <= left.end;
    const rightContains = right.start <= cursor && cursor <= right.end;
    if (leftContains !== rightContains) return rightContains ? 1 : -1;
    const leftSpan = left.end - left.start;
    const rightSpan = right.end - right.start;
    if (leftSpan !== rightSpan) return leftSpan - rightSpan;
    return right.start - left.start;
  });

  return overlapping[0].path;
}

function collectCandidates(node, path, candidates, sourceLength) {
  if (!node) return;

  if (isMap(node)) {
    for (const pair of node.items) {
      const keyNode = pair.key;
      if (!isScalar(keyNode) || keyNode.value === null || keyNode.value === undefined) continue;
      const key = String(keyNode.value);
      const childPath = path ? `${path}.${key}` : key;
      const keyRange = readRange(keyNode.range, sourceLength);
      const valueRange = pair.value ? readRange(pairedRange(pair.value), sourceLength) : null;
      const start = keyRange ? keyRange[0] : valueRange?.[0];
      if (start === undefined) continue;
      const end = Math.max(keyRange?.[1] ?? start, valueRange?.[1] ?? start);
      pushCandidate(candidates, childPath, start, end);
      if (pair.value) collectCandidates(pair.value, childPath, candidates, sourceLength);
    }
    return;
  }

  if (isSeq(node)) {
    node.items.forEach((item, index) => {
      if (!item) return;
      const childPath = path ? `${path}.${index}` : String(index);
      const itemRange = readRange(pairedRange(item), sourceLength);
      if (itemRange) pushCandidate(candidates, childPath, itemRange[0], itemRange[1]);
      collectCandidates(item, childPath, candidates, sourceLength);
    });
    return;
  }

  if (isScalar(node) || isAlias(node)) {
    const range = readRange(pairedRange(node), sourceLength);
    if (range && path) pushCandidate(candidates, path, range[0], range[1]);
  }
}

function pairedRange(node) {
  const range = node?.range;
  if (!Array.isArray(range) || range.length === 0) return null;
  const start = range[0];
  const end = range.length > 1 && Number.isFinite(range[1]) ? range[1] : range[2];
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return [start, end];
}

function readRange(range, sourceLength) {
  if (!range) return null;
  const start = clamp(range[0], 0, sourceLength);
  const end = clamp(range[1], start, sourceLength);
  if (end <= start) return null;
  return [start, end];
}

function pushCandidate(candidates, path, start, end) {
  if (end <= start) return;
  candidates.push({
    path,
    start,
    end,
    depth: path.split(".").length,
  });
}

function findLineStart(source, offset) {
  const lineBreak = source.lastIndexOf("\n", Math.max(0, offset - 1));
  return lineBreak === -1 ? 0 : lineBreak + 1;
}

function findLineEnd(source, lineStart) {
  const lineBreak = source.indexOf("\n", lineStart);
  return lineBreak === -1 ? source.length : lineBreak;
}

function findLineTokenStart(source, lineStart, lineEnd) {
  let index = lineStart;
  while (index < lineEnd && (source[index] === " " || source[index] === "\t")) index += 1;
  if (index >= lineEnd) return null;
  if (source[index] === "-" && (index + 1 >= lineEnd || /\s/.test(source[index + 1]))) {
    index += 1;
    while (index < lineEnd && (source[index] === " " || source[index] === "\t")) index += 1;
    if (index >= lineEnd) return null;
  }
  return index;
}

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(Math.max(value, min), max);
}
