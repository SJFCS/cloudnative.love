export function indentYamlSelection(source, selectionStart, selectionEnd, outdent = false) {
  const start = clamp(selectionStart, 0, source.length);
  const end = clamp(selectionEnd, start, source.length);

  if (start === end) {
    if (!outdent) {
      return {
        value: `${source.slice(0, start)}  ${source.slice(end)}`,
        selectionStart: start + 2,
        selectionEnd: start + 2,
      };
    }

    const lineStart = findLineStart(source, start);
    const lineEnd = findLineEnd(source, lineStart);
    const line = source.slice(lineStart, lineEnd);
    const removeCount = leadingIndentRemoval(line);
    if (removeCount === 0) {
      return { value: source, selectionStart: start, selectionEnd: end };
    }

    const value = `${source.slice(0, lineStart)}${line.slice(removeCount)}${source.slice(lineEnd)}`;
    const cursor = Math.max(lineStart, start - Math.min(removeCount, start - lineStart));
    return { value, selectionStart: cursor, selectionEnd: cursor };
  }

  const firstLineStart = findLineStart(source, start);
  const lastLineStart = findLineStart(source, end - 1);
  const lineStarts = [firstLineStart];
  let cursor = firstLineStart;
  while (cursor < lastLineStart) {
    const nextBreak = source.indexOf("\n", cursor);
    if (nextBreak === -1) break;
    cursor = nextBreak + 1;
    lineStarts.push(cursor);
  }

  const edits = [];
  for (const lineStart of lineStarts) {
    const lineEnd = findLineEnd(source, lineStart);
    const line = source.slice(lineStart, lineEnd);
    if (!outdent) {
      if (line.length === 0) continue;
      edits.push({ index: lineStart, removeCount: 0, insert: "  " });
      continue;
    }

    const removeCount = leadingIndentRemoval(line);
    if (removeCount === 0) continue;
    edits.push({ index: lineStart, removeCount, insert: "" });
  }

  if (edits.length === 0) {
    return { value: source, selectionStart: start, selectionEnd: end };
  }

  let value = source;
  for (let index = edits.length - 1; index >= 0; index -= 1) {
    const edit = edits[index];
    value = `${value.slice(0, edit.index)}${edit.insert}${value.slice(edit.index + edit.removeCount)}`;
  }

  return {
    value,
    selectionStart: mapSelectionPosition(start, edits),
    selectionEnd: mapSelectionPosition(end, edits),
  };
}

function findLineStart(source, position) {
  const safePosition = clamp(position, 0, source.length);
  if (safePosition === 0) return 0;
  return source.lastIndexOf("\n", safePosition - 1) + 1;
}

function findLineEnd(source, lineStart) {
  const nextBreak = source.indexOf("\n", lineStart);
  return nextBreak === -1 ? source.length : nextBreak;
}

function leadingIndentRemoval(line) {
  if (line.startsWith("\t")) return 1;
  const spaces = line.match(/^ {1,2}/);
  return spaces ? spaces[0].length : 0;
}

function mapSelectionPosition(position, edits) {
  let mapped = position;
  for (const edit of edits) {
    if (position < edit.index) break;
    if (edit.removeCount === 0) {
      mapped += edit.insert.length;
      continue;
    }
    if (position >= edit.index + edit.removeCount) {
      mapped += edit.insert.length - edit.removeCount;
      continue;
    }
    if (position > edit.index) {
      mapped = edit.index + edit.insert.length;
      break;
    }
  }
  return mapped;
}

function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum);
}
