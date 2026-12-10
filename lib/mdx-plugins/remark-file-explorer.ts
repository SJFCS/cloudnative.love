import { parseCodeBlockAttributes } from "fumadocs-core/mdx-plugins";
import { getContentConfig, getContentConfigPath } from "../content-config";

interface MdastNode {
  type: string;
  lang?: string | null;
  meta?: string | null;
  value?: unknown;
  children?: MdastNode[];
  [key: string]: unknown;
}

interface ParentNode extends MdastNode {
  children: MdastNode[];
}

interface MdxFile {
  data?: {
    _compiler?: {
      addDependency?: (file: string) => void;
    };
  };
}

interface JsxAttribute {
  type: "mdxJsxAttribute";
  name: string;
  value: string | null | MdastNode;
}

interface FileBlock {
  node: MdastNode;
  path: string;
  group?: string;
  title?: string;
  language?: string;
  default: boolean;
  noHeader: boolean;
  sidebarOpen?: boolean;
  meta: string;
}

interface FileGroup {
  group?: string;
  files: FileBlock[];
}

export function remarkFileExplorer() {
  return (tree: unknown, file: MdxFile) => {
    file.data?._compiler?.addDependency?.(getContentConfigPath());

    if (isParent(tree)) {
      transformChildren(tree, getContentConfig().fileExplorer.sidebarOpen);
    }
  };
}

function transformChildren(parent: ParentNode, defaultOpen: boolean) {
  for (const child of parent.children) {
    if (isParent(child)) transformChildren(child, defaultOpen);
  }

  let index = 0;
  while (index < parent.children.length) {
    const first = readFileBlock(parent.children[index]);
    if (!first) {
      index++;
      continue;
    }

    let end = index + 1;
    while (end < parent.children.length && readFileBlock(parent.children[end])) end++;

    const blocks = parent.children
      .slice(index, end)
      .map(readFileBlock)
      .filter((block): block is FileBlock => Boolean(block));
    const replacements = groupFiles(blocks).map((group, groupIndex) =>
      toFileExplorer(group, defaultOpen, groupIndex > 0 ? "mt-4" : undefined),
    );

    parent.children.splice(index, end - index, ...replacements);
    index += replacements.length;
  }
}

function readFileBlock(node: MdastNode): FileBlock | undefined {
  if (node.type !== "code" || typeof node.meta !== "string" || !node.meta) return;

  const meta = normalizeFileMeta(node.meta);
  const { attributes, rest } = parseCodeBlockAttributes(meta, [
    "file",
    "group",
    "default",
    "title",
    "noHeader",
    "sidebarOpen",
  ]);
  const path = readString(attributes.file);
  if (!path) return;

  return {
    node,
    path: normalizePath(path),
    group: readString(attributes.group),
    title: readString(attributes.title),
    language: typeof node.lang === "string" ? node.lang : undefined,
    default: hasFlag(attributes.default),
    noHeader: hasFlag(attributes.noHeader),
    sidebarOpen: readBoolean(attributes.sidebarOpen, "sidebarOpen"),
    meta: rest.trim(),
  };
}

function groupFiles(files: FileBlock[]): FileGroup[] {
  const groups: FileGroup[] = [];

  for (const file of files) {
    const current = groups.at(-1);
    if (current && current.group === file.group) current.files.push(file);
    else groups.push({ group: file.group, files: [file] });
  }

  return groups;
}

function toFileExplorer(group: FileGroup, defaultOpen: boolean, className?: string): MdastNode {
  const paths = new Set<string>();
  const defaults: FileBlock[] = [];
  let sidebarOpen: boolean | undefined;

  for (const file of group.files) {
    if (paths.has(file.path)) {
      throw new Error(`Duplicate file path "${file.path}" in file explorer.`);
    }
    paths.add(file.path);
    if (file.default) defaults.push(file);
    if (file.sidebarOpen !== undefined) {
      if (sidebarOpen !== undefined && sidebarOpen !== file.sidebarOpen) {
        throw new Error(
          `Conflicting sidebarOpen values in file explorer group "${group.group ?? "default"}".`,
        );
      }
      sidebarOpen = file.sidebarOpen;
    }
    file.node.meta = file.meta;
  }

  if (defaults.length > 1) {
    throw new Error("A file explorer group can have only one default file.");
  }

  const attributes: JsxAttribute[] = [
    expressionAttribute(
      "files",
      group.files.map((file) => file.path),
    ),
    stringAttribute("defaultValue", defaults[0]?.path ?? group.files[0].path),
    stringAttribute("defaultOpen", String(sidebarOpen ?? defaultOpen)),
  ];

  if (className) attributes.push(stringAttribute("className", className));

  return {
    type: "mdxJsxFlowElement",
    name: "FileExplorer",
    attributes,
    children: group.files.map((file) => toFilePreview(file)),
  };
}

function toFilePreview(file: FileBlock): MdastNode {
  const attributes: JsxAttribute[] = [stringAttribute("path", file.path)];

  if (file.title) attributes.push(stringAttribute("title", file.title));
  if (file.language) attributes.push(stringAttribute("language", file.language));
  if (file.noHeader) attributes.push(booleanAttribute("noHeader"));

  return {
    type: "mdxJsxFlowElement",
    name: "FilePreview",
    attributes,
    children: [file.node],
  };
}

function normalizePath(path: string) {
  return path
    .trim()
    .replace(/^\.?\/+/, "")
    .replace(/\/+/g, "/");
}

function normalizeFileMeta(meta: string) {
  return meta.replace(
    /(^|\s)(file|group|title|default|noHeader|sidebarOpen)=([^\s"']+)/g,
    (_match, prefix: string, name: string, value: string) => `${prefix}${name}="${value}"`,
  );
}

function readString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function hasFlag(value: unknown) {
  return value !== undefined && value !== "false" && value !== "0" && value !== 0;
}

function readBoolean(value: unknown, name: string) {
  if (value === undefined) return undefined;
  if (value === null || value === true || value === "true") return true;
  if (value === false || value === "false" || value === 0 || value === "0") return false;
  throw new Error(`Invalid ${name} value "${String(value)}". Use true or false.`);
}

function stringAttribute(name: string, value: string): JsxAttribute {
  return { type: "mdxJsxAttribute", name, value };
}

function booleanAttribute(name: string): JsxAttribute {
  return { type: "mdxJsxAttribute", name, value: null };
}

function expressionAttribute(name: string, values: string[]): JsxAttribute {
  return {
    type: "mdxJsxAttribute",
    name,
    value: {
      type: "mdxJsxAttributeValueExpression",
      value: JSON.stringify(values),
      data: {
        estree: {
          type: "Program",
          sourceType: "script",
          body: [
            {
              type: "ExpressionStatement",
              expression: {
                type: "ArrayExpression",
                elements: values.map((value) => ({ type: "Literal", value })),
              },
            },
          ],
        },
      },
    },
  };
}

function isParent(value: unknown): value is ParentNode {
  return (
    typeof value === "object" &&
    value !== null &&
    "children" in value &&
    Array.isArray(value.children)
  );
}
