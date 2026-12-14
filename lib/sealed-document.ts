export type SealedInlineNode =
  | { type: "text"; value: string }
  | { type: "strong"; children: SealedInlineNode[] }
  | { type: "emphasis"; children: SealedInlineNode[] }
  | { type: "delete"; children: SealedInlineNode[] }
  | { type: "code"; value: string }
  | { type: "break" }
  | {
      type: "link";
      href: string;
      title?: string;
      external: boolean;
      children: SealedInlineNode[];
    }
  | { type: "image"; src: string; alt: string; title?: string };

export type SealedBlockNode =
  | { type: "paragraph"; children: SealedInlineNode[] }
  | { type: "heading"; depth: 1 | 2 | 3 | 4 | 5 | 6; id: string; children: SealedInlineNode[] }
  | { type: "code"; language: string; title?: string; code: string }
  | { type: "blockquote"; children: SealedBlockNode[] }
  | {
      type: "list";
      ordered: boolean;
      start?: number;
      items: Array<{ checked?: boolean; children: SealedBlockNode[] }>;
    }
  | { type: "thematicBreak" }
  | {
      type: "table";
      align: Array<"left" | "center" | "right" | null>;
      head: SealedInlineNode[][];
      rows: SealedInlineNode[][][];
    }
  | {
      type: "callout";
      tone: "info" | "warn" | "warning" | "error" | "success" | "idea";
      title?: SealedInlineNode[];
      children: SealedBlockNode[];
    }
  | {
      type: "accordion";
      groupId?: string;
      defaultValue: string[];
      items: Array<{
        id?: string;
        value: string;
        title: SealedInlineNode[];
        defaultOpen: boolean;
        children: SealedBlockNode[];
      }>;
    }
  | {
      type: "tabs";
      group: string;
      defaultValue: string;
      items: Array<{
        value: string;
        label: SealedInlineNode[];
        children: SealedBlockNode[];
      }>;
    }
  | { type: "image"; src: string; alt: string; title?: string };

export interface SealedTOCItem {
  title: string;
  url: string;
  depth: number;
}

export interface SealedDocumentPayload {
  version: 1;
  blocks: SealedBlockNode[];
  toc: SealedTOCItem[];
}

const MAX_BLOCKS = 20_000;
const MAX_INLINE_NODES = 100_000;
const MAX_DEPTH = 40;
const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

export function parseSealedDocumentPayload(value: unknown): SealedDocumentPayload | null {
  const state = { blocks: 0, inline: 0 };
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.blocks)) return null;
  if (!Array.isArray(value.toc) || value.toc.length > MAX_BLOCKS) return null;

  const blocks = parseBlocks(value.blocks, 0, state);
  if (!blocks) return null;
  const toc: SealedTOCItem[] = [];
  for (const item of value.toc) {
    if (
      !isRecord(item) ||
      typeof item.title !== "string" ||
      typeof item.url !== "string" ||
      !item.url.startsWith("#") ||
      typeof item.depth !== "number" ||
      !Number.isInteger(item.depth) ||
      item.depth < 1 ||
      item.depth > 6
    ) {
      return null;
    }
    toc.push({ title: item.title, url: item.url, depth: item.depth });
  }

  return { version: 1, blocks, toc };
}

function parseBlocks(value: unknown, depth: number, state: State): SealedBlockNode[] | null {
  if (!Array.isArray(value) || depth > MAX_DEPTH) return null;
  const blocks: SealedBlockNode[] = [];

  for (const item of value) {
    state.blocks += 1;
    if (state.blocks > MAX_BLOCKS) return null;
    const block = parseBlock(item, depth, state);
    if (!block) return null;
    blocks.push(block);
  }

  return blocks;
}

function parseBlock(value: unknown, depth: number, state: State): SealedBlockNode | null {
  if (!isRecord(value) || typeof value.type !== "string") return null;

  switch (value.type) {
    case "paragraph": {
      const children = parseInlines(value.children, depth, state);
      return children ? { type: "paragraph", children } : null;
    }
    case "heading": {
      if (
        typeof value.depth !== "number" ||
        !Number.isInteger(value.depth) ||
        value.depth < 1 ||
        value.depth > 6 ||
        typeof value.id !== "string" ||
        !value.id
      ) {
        return null;
      }
      const children = parseInlines(value.children, depth, state);
      return children
        ? {
            type: "heading",
            depth: value.depth as 1 | 2 | 3 | 4 | 5 | 6,
            id: value.id,
            children,
          }
        : null;
    }
    case "code": {
      if (typeof value.code !== "string") return null;
      if (typeof value.language !== "string") return null;
      if (value.title !== undefined && typeof value.title !== "string") return null;
      return {
        type: "code",
        language: value.language,
        ...(typeof value.title === "string" ? { title: value.title } : {}),
        code: value.code,
      };
    }
    case "blockquote": {
      const children = parseBlocks(value.children, depth + 1, state);
      return children ? { type: "blockquote", children } : null;
    }
    case "list": {
      if (typeof value.ordered !== "boolean" || !Array.isArray(value.items)) return null;
      if (
        value.start !== undefined &&
        (typeof value.start !== "number" || !Number.isInteger(value.start))
      ) {
        return null;
      }
      const items = [];
      for (const item of value.items) {
        if (!isRecord(item)) return null;
        if (item.checked !== undefined && typeof item.checked !== "boolean") return null;
        const children = parseBlocks(item.children, depth + 1, state);
        if (!children) return null;
        items.push({
          ...(typeof item.checked === "boolean" ? { checked: item.checked } : {}),
          children,
        });
      }
      return {
        type: "list",
        ordered: value.ordered,
        ...(typeof value.start === "number" ? { start: value.start } : {}),
        items,
      };
    }
    case "thematicBreak":
      return { type: "thematicBreak" };
    case "table": {
      if (!Array.isArray(value.align) || !Array.isArray(value.head) || !Array.isArray(value.rows)) {
        return null;
      }
      const align = [];
      for (const entry of value.align) {
        if (entry !== null && entry !== "left" && entry !== "center" && entry !== "right") {
          return null;
        }
        align.push(entry);
      }
      const head = parseInlineRows(value.head, depth, state);
      if (!head) return null;
      const rows = [];
      for (const row of value.rows) {
        const parsed = parseInlineRows(row, depth, state);
        if (!parsed) return null;
        rows.push(parsed);
      }
      return { type: "table", align, head, rows };
    }
    case "callout": {
      if (!["info", "warn", "warning", "error", "success", "idea"].includes(value.tone as string)) {
        return null;
      }
      let title: SealedInlineNode[] | undefined;
      if (value.title !== undefined) {
        const parsed = parseInlines(value.title, depth, state);
        if (!parsed) return null;
        title = parsed;
      }
      const children = parseBlocks(value.children, depth + 1, state);
      if (!children) return null;
      return {
        type: "callout",
        tone: value.tone as "info" | "warn" | "warning" | "error" | "success" | "idea",
        ...(title ? { title } : {}),
        children,
      };
    }
    case "accordion": {
      if (
        !Array.isArray(value.items) ||
        !Array.isArray(value.defaultValue) ||
        !value.defaultValue.every((item) => typeof item === "string")
      ) {
        return null;
      }
      if (value.groupId !== undefined && typeof value.groupId !== "string") return null;
      const items = [];
      for (const item of value.items) {
        if (!isRecord(item) || typeof item.value !== "string") return null;
        if (item.id !== undefined && typeof item.id !== "string") return null;
        if (typeof item.defaultOpen !== "boolean") return null;
        const title = parseInlines(item.title, depth, state);
        const children = parseBlocks(item.children, depth + 1, state);
        if (!title || !children) return null;
        items.push({
          ...(typeof item.id === "string" ? { id: item.id } : {}),
          value: item.value,
          title,
          defaultOpen: item.defaultOpen,
          children,
        });
      }
      return {
        type: "accordion",
        ...(typeof value.groupId === "string" ? { groupId: value.groupId } : {}),
        defaultValue: value.defaultValue as string[],
        items,
      };
    }
    case "tabs": {
      if (
        typeof value.group !== "string" ||
        typeof value.defaultValue !== "string" ||
        !Array.isArray(value.items)
      ) {
        return null;
      }
      const items = [];
      for (const item of value.items) {
        if (!isRecord(item) || typeof item.value !== "string") return null;
        const label = parseInlines(item.label, depth, state);
        const children = parseBlocks(item.children, depth + 1, state);
        if (!label || !children) return null;
        items.push({ value: item.value, label, children });
      }
      return {
        type: "tabs",
        group: value.group,
        defaultValue: value.defaultValue,
        items,
      };
    }
    case "image": {
      if (
        typeof value.src !== "string" ||
        !/^data:image\/(?:png|jpeg|gif|webp|avif);base64,/i.test(value.src) ||
        typeof value.alt !== "string"
      ) {
        return null;
      }
      if (value.title !== undefined && typeof value.title !== "string") return null;
      return {
        type: "image",
        src: value.src,
        alt: value.alt,
        ...(typeof value.title === "string" ? { title: value.title } : {}),
      };
    }
    default:
      return null;
  }
}

function parseInlineRows(value: unknown, depth: number, state: State): SealedInlineNode[][] | null {
  if (!Array.isArray(value)) return null;
  const rows: SealedInlineNode[][] = [];
  for (const cell of value) {
    const parsed = parseInlines(cell, depth, state);
    if (!parsed) return null;
    rows.push(parsed);
  }
  return rows;
}

function parseInlines(value: unknown, depth: number, state: State): SealedInlineNode[] | null {
  if (!Array.isArray(value) || depth > MAX_DEPTH) return null;
  const nodes: SealedInlineNode[] = [];
  for (const item of value) {
    state.inline += 1;
    if (state.inline > MAX_INLINE_NODES) return null;
    const node = parseInline(item, depth, state);
    if (!node) return null;
    nodes.push(node);
  }
  return nodes;
}

function parseInline(value: unknown, depth: number, state: State): SealedInlineNode | null {
  if (!isRecord(value) || typeof value.type !== "string") return null;

  switch (value.type) {
    case "text":
      return typeof value.value === "string" ? { type: "text", value: value.value } : null;
    case "strong":
    case "emphasis":
    case "delete": {
      if (value.type === "strong" || value.type === "emphasis" || value.type === "delete") {
        const children = parseInlines(value.children, depth + 1, state);
        return children ? { type: value.type, children } : null;
      }
      return null;
    }
    case "code":
      return typeof value.value === "string" ? { type: "code", value: value.value } : null;
    case "break":
      return { type: "break" };
    case "link": {
      if (
        typeof value.href !== "string" ||
        !isSafeHref(value.href) ||
        typeof value.external !== "boolean"
      ) {
        return null;
      }
      if (value.title !== undefined && typeof value.title !== "string") return null;
      const children = parseInlines(value.children, depth + 1, state);
      return children
        ? {
            type: "link",
            href: value.href,
            external: value.external,
            ...(typeof value.title === "string" ? { title: value.title } : {}),
            children,
          }
        : null;
    }
    case "image":
      if (
        typeof value.src !== "string" ||
        !/^data:image\/(?:png|jpeg|gif|webp|avif);base64,/i.test(value.src) ||
        typeof value.alt !== "string"
      ) {
        return null;
      }
      if (value.title !== undefined && typeof value.title !== "string") return null;
      return {
        type: "image",
        src: value.src,
        alt: value.alt,
        ...(typeof value.title === "string" ? { title: value.title } : {}),
      };
    default:
      return null;
  }
}

function isSafeHref(value: string): boolean {
  const href = value.trim();
  if (!href) return false;
  if (href.startsWith("#") || href.startsWith("?") || href.startsWith("/")) {
    return !href.startsWith("//") || /^\/\/[A-Za-z0-9.-]+/.test(href);
  }
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(href)?.[1]?.toLowerCase();
  return scheme === undefined || SAFE_PROTOCOLS.has(`${scheme}:`);
}

interface State {
  blocks: number;
  inline: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
