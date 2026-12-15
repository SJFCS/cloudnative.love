export function toggleYamlComment(source, selectionStart, selectionEnd) {
  const start = clamp(selectionStart, 0, source.length);
  const end = clamp(selectionEnd, start, source.length);
  const lineStart = start === 0 ? 0 : source.lastIndexOf("\n", start - 1) + 1;

  let lastPosition = end;
  if (end > start && source[end - 1] === "\n") lastPosition = end - 1;
  const nextBreak = source.indexOf("\n", lastPosition);
  const lineEnd = nextBreak === -1 ? source.length : nextBreak;
  const originalBlock = source.slice(lineStart, lineEnd);
  const lines = originalBlock.split("\n");
  const nonEmptyLines = lines.filter((line) => line.trim().length > 0);

  if (nonEmptyLines.length === 0) {
    return { value: source, selectionStart: start, selectionEnd: end };
  }

  const uncomment = nonEmptyLines.every((line) => /^\s*#/.test(line));
  const nextLines = lines.map((line) => {
    if (line.trim().length === 0) return line;
    if (uncomment) return line.replace(/^(\s*)# ?/, "$1");
    return line.replace(/^(\s*)/, "$1# ");
  });
  const nextBlock = nextLines.join("\n");
  const value = `${source.slice(0, lineStart)}${nextBlock}${source.slice(lineEnd)}`;

  if (start === end) {
    const previousLine = lines[0] ?? "";
    const nextLine = nextLines[0] ?? "";
    const column = clamp(
      start - lineStart + (nextLine.length - previousLine.length),
      0,
      nextLine.length,
    );
    const position = lineStart + column;
    return { value, selectionStart: position, selectionEnd: position };
  }

  return {
    value,
    selectionStart: lineStart,
    selectionEnd: lineStart + nextBlock.length,
  };
}

function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum);
}
