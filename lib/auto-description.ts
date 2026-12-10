const AUTO_DESCRIPTION = "auto";

const MAX_DESCRIPTION_LENGTH = 160;

export function isAutoDescription(value: unknown): value is string {
  return typeof value === "string" && value.trim().toLowerCase() === AUTO_DESCRIPTION;
}

/**
 * Use the prose before the first level-2 heading as a description.
 *
 * Imported components, frontmatter, code fences, and other non-prose blocks
 * never end up in the metadata.
 */
export function extractAutoDescription(source: string): string | undefined {
  const body = stripFrontmatter(source);
  const lines = body.split(/\r?\n/);
  const prose: string[] = [];
  let inFence = false;

  for (const line of lines) {
    const trimmed = line.trim();

    if (/^(```|~~~)/.test(trimmed)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    if (/^#{1,2}\s/.test(trimmed)) {
      if (/^##\s/.test(trimmed)) break;
      continue;
    }
    if (!trimmed || isNonProseLine(trimmed)) continue;

    prose.push(trimmed);
  }

  const text = toPlainText(prose.join("\n"));
  return text ? truncate(text) : undefined;
}

function stripFrontmatter(source: string): string {
  if (!source.startsWith("---")) return source;

  const match = source.match(/^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)\r?\n?/);
  return match ? source.slice(match[0].length) : source;
}

function isNonProseLine(line: string): boolean {
  return (
    /^(import|export)\s/.test(line) ||
    /^<\/?[A-Za-z]/.test(line) ||
    /^(<!--|\{\/\*|\{\/\/)/.test(line) ||
    /^[|:]/.test(line) ||
    /^[-*_]{3,}$/.test(line) ||
    /^\[\^[^\]]+\]:/.test(line) ||
    /^\[[^\]]+\]:/.test(line)
  );
}

function toPlainText(value: string): string {
  return value
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^[ \t]*(?:[-*+]|\d+\.)\s+/gm, "")
    .replace(/^[ \t]*>\s?/gm, "")
    .replace(/[*~`\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function truncate(value: string): string {
  const chars = Array.from(value);
  if (chars.length <= MAX_DESCRIPTION_LENGTH) return value;

  const slice = chars
    .slice(0, MAX_DESCRIPTION_LENGTH - 1)
    .join("")
    .trimEnd();
  const boundary = Math.max(
    slice.lastIndexOf("。"),
    slice.lastIndexOf("！"),
    slice.lastIndexOf("？"),
    slice.lastIndexOf("；"),
    slice.lastIndexOf(". "),
    slice.lastIndexOf("! "),
    slice.lastIndexOf("? "),
    slice.lastIndexOf("; "),
  );

  if (boundary > MAX_DESCRIPTION_LENGTH * 0.6) {
    return `${slice.slice(0, boundary + 1).trim()}…`;
  }

  return `${slice}…`;
}
