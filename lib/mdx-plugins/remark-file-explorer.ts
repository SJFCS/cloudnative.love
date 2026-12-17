import { realpathSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { parseCodeBlockAttributes } from "fumadocs-core/mdx-plugins";
import { getContentConfigFromDisk, getContentConfigPath } from "../content-config-node";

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
  dirname?: string;
  cwd?: string;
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
  path?: string;
  ref?: string;
  group?: string;
  title?: string;
  language?: string;
  default: boolean;
  noHeader: boolean;
  sidebarOpen?: boolean;
  meta: string;
}

interface ResolvedFileBlock extends FileBlock {
  path: string;
}

interface FileGroup {
  group?: string;
  files: ResolvedFileBlock[];
}

export function remarkFileExplorer() {
  return async (tree: unknown, file: MdxFile) => {
    file.data?._compiler?.addDependency?.(getContentConfigPath());

    if (isParent(tree)) {
      await transformChildren(
        tree,
        file,
        getContentConfigFromDisk().components.fileExplorer.sidebarOpen,
      );
    }
  };
}

async function transformChildren(parent: ParentNode, mdxFile: MdxFile, defaultOpen: boolean) {
  for (const child of parent.children) {
    if (isParent(child)) await transformChildren(child, mdxFile, defaultOpen);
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

    const blocks = (
      await Promise.all(
        parent.children.slice(index, end).map((node) => {
          const block = readFileBlock(node);
          return block ? resolveFileBlocks(block, mdxFile) : [];
        }),
      )
    ).flat();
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
    "ref",
    "group",
    "default",
    "title",
    "noHeader",
    "sidebarOpen",
  ]);
  const filePath = readString(attributes.file);
  const ref = readString(attributes.ref);
  if (!filePath && !ref) return;

  return {
    node,
    path: filePath ? normalizePath(filePath) : undefined,
    ref,
    group: readString(attributes.group),
    title: readString(attributes.title),
    language: typeof node.lang === "string" ? node.lang : undefined,
    default: hasFlag(attributes.default),
    noHeader: hasFlag(attributes.noHeader),
    sidebarOpen: readBoolean(attributes.sidebarOpen, "sidebarOpen"),
    meta: rest.trim(),
  };
}

async function resolveFileBlocks(block: FileBlock, mdxFile: MdxFile): Promise<ResolvedFileBlock[]> {
  if (!block.ref) {
    return block.path ? [{ ...block, path: block.path }] : [];
  }

  const baseDir = mdxFile.dirname ?? mdxFile.cwd ?? process.cwd();
  const target = path.resolve(baseDir, block.ref);

  const stats = await stat(target).catch(() => undefined);
  if (!stats) {
    throw new Error(`Cannot find the file or folder referenced by ref="${block.ref}".`);
  }

  if (stats.isDirectory()) {
    const referenced = await collectReferencedFiles(target, mdxFile);
    if (referenced.length === 0) {
      throw new Error(`The folder referenced by ref="${block.ref}" contains no text files.`);
    }

    const displayRoot = block.path ?? referencedDisplayPath(target, block.ref, mdxFile);
    return referenced.map((file, index) => {
      const language = languageForPath(file.absolutePath) ?? block.language;
      return {
        ...block,
        node: codeNode(file.content, language, block.meta),
        path: joinDisplayPath(displayRoot, file.relativePath),
        title: undefined,
        language,
        default: block.default && index === 0,
      };
    });
  }

  if (!stats.isFile()) {
    throw new Error(`ref="${block.ref}" must point to a file or folder.`);
  }

  mdxFile.data?._compiler?.addDependency?.(target);
  const content = trimTrailingNewline(await readFile(target, "utf8"));
  const language = languageForPath(target) ?? block.language;
  const displayPath = block.path ?? referencedDisplayPath(target, block.ref, mdxFile);
  block.node.value = content;
  block.node.lang = language ?? null;
  block.node.meta = block.meta;

  return [{ ...block, path: displayPath, language }];
}

interface ReferencedFile {
  absolutePath: string;
  relativePath: string;
  content: string;
}

const ignoredDirectoryNames = new Set([
  ".git",
  ".next",
  ".turbo",
  "build",
  "dist",
  "node_modules",
  "out",
]);

async function collectReferencedFiles(root: string, mdxFile: MdxFile) {
  const files: ReferencedFile[] = [];

  async function visit(directory: string) {
    const entries = await readdir(directory, { withFileTypes: true });

    for (const entry of entries) {
      if (entry.name.startsWith(".") || ignoredDirectoryNames.has(entry.name)) continue;

      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await visit(absolutePath);
        continue;
      }
      if (!entry.isFile()) continue;

      mdxFile.data?._compiler?.addDependency?.(absolutePath);
      const content = trimTrailingNewline(await readFile(absolutePath, "utf8"));
      if (content.includes("\0")) continue;

      files.push({
        absolutePath,
        relativePath: normalizePath(path.relative(root, absolutePath)),
        content,
      });
    }
  }

  await visit(root);
  return files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

function codeNode(value: string, language: string | undefined, meta: string): MdastNode {
  return {
    type: "code",
    lang: language ?? null,
    meta: meta || null,
    value,
  };
}

function referencedDisplayPath(target: string, ref: string, mdxFile: MdxFile) {
  const root = mdxFile.cwd ?? process.cwd();
  const relative = normalizePath(path.relative(safeRealpath(root), safeRealpath(target)));

  if (relative && !relative.startsWith("../") && !path.isAbsolute(relative)) return relative;
  return normalizePath(ref);
}

function safeRealpath(target: string) {
  try {
    return realpathSync(target);
  } catch {
    return target;
  }
}

function joinDisplayPath(root: string, relativePath: string) {
  return normalizePath([root.replace(/\/+$/, ""), relativePath].filter(Boolean).join("/"));
}

function trimTrailingNewline(value: string) {
  return value.replace(/\r?\n$/, "");
}

const languageByExtension: Record<string, string> = {
  astro: "astro",
  bash: "bash",
  bat: "bat",
  c: "c",
  cc: "cpp",
  cjs: "js",
  clj: "clojure",
  cljc: "clojure",
  cljs: "clojure",
  cmd: "bat",
  conf: "ini",
  cpp: "cpp",
  cs: "csharp",
  cts: "ts",
  css: "css",
  dart: "dart",
  edn: "clojure",
  erl: "erlang",
  ex: "elixir",
  exs: "elixir",
  fish: "fish",
  gql: "graphql",
  go: "go",
  gradle: "groovy",
  graphql: "graphql",
  groovy: "groovy",
  h: "c",
  hcl: "hcl",
  hpp: "cpp",
  html: "html",
  ini: "ini",
  java: "java",
  js: "js",
  json: "json",
  jsonc: "jsonc",
  jsx: "jsx",
  jl: "julia",
  kt: "kotlin",
  kts: "kotlin",
  less: "less",
  lua: "lua",
  md: "md",
  mdx: "mdx",
  mjs: "js",
  mts: "ts",
  nim: "nim",
  php: "php",
  prisma: "prisma",
  properties: "properties",
  proto: "protobuf",
  ps1: "powershell",
  py: "py",
  r: "r",
  rb: "ruby",
  rs: "rs",
  sc: "scala",
  scala: "scala",
  scss: "scss",
  sh: "bash",
  sql: "sql",
  svelte: "svelte",
  swift: "swift",
  tf: "terraform",
  toml: "toml",
  ts: "ts",
  tsx: "tsx",
  vue: "vue",
  xml: "xml",
  yaml: "yaml",
  yml: "yaml",
  zig: "zig",
  zsh: "bash",
};

function languageForPath(filePath: string) {
  const name = path.basename(filePath).toLowerCase();
  if (name === "dockerfile" || name.startsWith("dockerfile.")) return "docker";
  if (name === "makefile") return "make";

  const extension = path.extname(filePath).slice(1).toLowerCase();
  return languageByExtension[extension];
}

function groupFiles(files: ResolvedFileBlock[]): FileGroup[] {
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

function toFilePreview(file: ResolvedFileBlock): MdastNode {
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
    .replace(/\\/g, "/")
    .replace(/^\.?\/+/, "")
    .replace(/\/+/g, "/");
}

function normalizeFileMeta(meta: string) {
  return meta.replace(
    /(^|\s)(file|ref|group|title|default|noHeader|sidebarOpen)=([^\s"']+)/g,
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
