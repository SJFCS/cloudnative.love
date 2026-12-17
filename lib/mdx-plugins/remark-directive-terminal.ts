import { readFile } from "node:fs/promises";
import path from "node:path";
import { type CastChapter, extractCastChapters } from "../asciinema/cast-chapters";
import { getContentConfigFromDisk, getContentConfigPath } from "../content-config-node";

interface MdastNode {
  type: string;
  name?: string;
  value?: unknown;
  children?: MdastNode[];
  attributes?: unknown;
  data?: {
    directiveLabel?: boolean;
    [key: string]: unknown;
  };
  position?: unknown;
  [key: string]: unknown;
}

interface ParentNode extends MdastNode {
  children: MdastNode[];
}

interface DirectiveNode extends ParentNode {
  type: "containerDirective" | "leafDirective";
  name: string;
}

interface TerminalChapter extends CastChapter {
  label?: string;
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

const booleanOptions = new Set([
  "adaptivePalette",
  "autoPlay",
  "autoplay",
  "boldIsBright",
  "collapsed",
  "keystrokeOverlay",
  "pauseOnMarkers",
  "preload",
]);

const numberOptions = new Set([
  "cols",
  "idleTimeLimit",
  "inputOffset",
  "maxLines",
  "minFrameTime",
  "rows",
  "speed",
  "terminalLineHeight",
]);

export function remarkDirectiveTerminal() {
  return async (tree: unknown, file: MdxFile) => {
    file.data?._compiler?.addDependency?.(getContentConfigPath());
    if (!isParent(tree)) return;

    const context: TransformContext = {
      imports: [],
      importedCasts: new Map(),
    };
    await transformChildren(tree, file, context);
    tree.children.unshift(...context.imports);
  };
}

interface TransformContext {
  imports: MdastNode[];
  importedCasts: Map<string, string>;
}

async function transformChildren(parent: ParentNode, file: MdxFile, context: TransformContext) {
  for (const child of parent.children) {
    if (isParent(child)) await transformChildren(child, file, context);
  }

  for (let index = 0; index < parent.children.length; index++) {
    const node = parent.children[index];
    if (!isTerminal(node)) continue;

    parent.children.splice(index, 1, await toPlayer(node, file, context));
  }
}

async function toPlayer(
  node: DirectiveNode,
  file: MdxFile,
  context: TransformContext,
): Promise<MdastNode> {
  const options = readAttributes(node.attributes);
  const src = options.src;
  if (!src) {
    throw new Error(
      'The "terminal" directive requires src, for example: ::terminal[Label]{src=../../assets/casts/demo.cast}',
    );
  }

  const label = readLabel(node) || options.label || options["aria-label"];
  const manualChapters =
    node.type === "containerDirective" ? readChapters(node.children) : ([] as TerminalChapter[]);
  const chapters = manualChapters.length > 0 ? manualChapters : await readCastChapters(src, file);
  const attributes: JsxAttribute[] = [];
  const srcAttribute = isRelativeLocalSource(src) ? importSource(src, file, context) : undefined;

  if (label) attributes.push(stringAttribute("aria-label", label));
  if (chapters.length > 0)
    attributes.push(expressionAttribute("chapters", JSON.stringify(chapters), chapters));

  for (const [name, value] of Object.entries(getContentConfigFromDisk().components.terminal)) {
    if (!(name in options)) attributes.push(configAttribute(name, value));
  }

  for (const [name, value] of Object.entries(options)) {
    if (name === "aria-label" || name === "label") continue;
    if (name === "src" && srcAttribute) {
      attributes.push(srcAttribute);
      continue;
    }
    attributes.push(toAttribute(name, value));
  }

  return {
    type: "mdxJsxFlowElement",
    name: "AsciinemaPlayer",
    attributes,
    children: [],
    position: node.position,
  };
}

function isRelativeLocalSource(src: string) {
  return !/^(?:[a-z]+:)?\/\//i.test(src) && !src.startsWith("data:") && !src.startsWith("/");
}

function importSource(src: string, file: MdxFile, context: TransformContext): JsxAttribute {
  const baseDir = file.dirname ?? file.cwd ?? process.cwd();
  const absolutePath = path.resolve(baseDir, src);
  const existing = context.importedCasts.get(absolutePath);
  if (existing) return identifierAttribute("src", existing);

  const identifier = `__cast${context.importedCasts.size}`;
  const importPath = toImportPath(absolutePath, baseDir);
  context.importedCasts.set(absolutePath, identifier);
  context.imports.push(importDeclaration(identifier, importPath));
  return identifierAttribute("src", identifier);
}

function toImportPath(filePath: string, dir: string) {
  const relativePath = path.relative(dir, filePath);
  const posixPath = relativePath.split(path.sep).join("/");
  if (path.isAbsolute(relativePath) || posixPath.startsWith("../")) return posixPath;
  return `./${posixPath}`;
}

function importDeclaration(identifier: string, importPath: string): MdastNode {
  return {
    type: "mdxjsEsm",
    data: {
      estree: {
        type: "Program",
        sourceType: "module",
        body: [
          {
            type: "ImportDeclaration",
            source: { type: "Literal", value: importPath },
            specifiers: [
              {
                type: "ImportDefaultSpecifier",
                local: { type: "Identifier", name: identifier },
              },
            ],
          },
        ],
      },
    },
  };
}

async function readCastChapters(src: string, file: MdxFile) {
  const castPath = resolveCastPath(src, file);
  if (!castPath) return [];

  const cast = await readFile(castPath, "utf8");
  file.data?._compiler?.addDependency?.(castPath);
  return extractCastChapters(cast);
}

function resolveCastPath(src: string, file: MdxFile) {
  if (/^(?:[a-z]+:)?\/\//i.test(src) || src.startsWith("data:")) return;

  if (src.startsWith("/")) {
    return path.resolve(process.cwd(), "public", src.slice(1));
  }

  return path.resolve(file.dirname ?? file.cwd ?? process.cwd(), src);
}

function readLabel(node: DirectiveNode) {
  if (node.type === "leafDirective") return textContent(node).trim();

  const label = node.children.find(
    (child) => child.type === "paragraph" && child.data?.directiveLabel,
  );
  return label ? textContent(label).trim() : "";
}

function readChapters(children: MdastNode[]): TerminalChapter[] {
  const chapters: TerminalChapter[] = [];

  for (const child of children) {
    if (child.type !== "list" || !child.children) continue;

    for (const item of child.children) {
      const chapter = readChapter(item);
      if (chapter) chapters.push(chapter);
    }
  }

  const hasContent = children.some((child) => textContent(child).trim() !== "");
  if (chapters.length === 0 && hasContent) {
    throw new Error(
      'The "terminal" directive body must be a list like "- `0:03` `command` Description".',
    );
  }

  return chapters;
}

function readChapter(node: MdastNode): TerminalChapter | undefined {
  if (node.type !== "listItem" || !node.children) return;

  const paragraph = node.children.find((child) => child.type === "paragraph");
  if (!paragraph?.children) return;

  const first = paragraph.children[0];
  const parsed = readTime(first);
  if (!parsed) return;

  const rest = paragraph.children.slice(1);
  const inlineCommands = rest
    .filter((child) => child.type === "inlineCode")
    .map(textContent)
    .filter(Boolean);

  if (inlineCommands.length === 0) {
    const command = [parsed.leadingText, ...rest.map(textContent)].join(" ").trim();
    return command ? { time: parsed.time, command } : undefined;
  }

  const label = [
    parsed.leadingText,
    ...rest.filter((child) => child.type !== "inlineCode").map(textContent),
  ]
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    time: parsed.time,
    command: inlineCommands.join(" "),
    ...(label ? { label } : {}),
  };
}

function readTime(node: MdastNode | undefined) {
  if (node?.type === "inlineCode" && typeof node.value === "string") {
    return isTime(node.value) ? { time: parseTime(node.value), leadingText: "" } : undefined;
  }

  if (node?.type !== "text" || typeof node.value !== "string") return;

  const match = /^\s*(\d+(?::\d{1,2}){0,2}(?:\.\d+)?)\s*(.*)$/.exec(node.value);
  return match ? { time: parseTime(match[1]), leadingText: match[2].trim() } : undefined;
}

function isTime(value: string) {
  return /^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(value.trim());
}

function parseTime(value: string) {
  return value
    .split(":")
    .map(Number)
    .reduce((total, part) => total * 60 + part, 0);
}

function readAttributes(attributes: unknown): Record<string, string> {
  if (typeof attributes !== "object" || attributes === null || Array.isArray(attributes)) return {};

  return Object.fromEntries(
    Object.entries(attributes).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

function toAttribute(name: string, value: string): JsxAttribute {
  if (booleanOptions.has(name)) return booleanAttribute(name, parseBoolean(value));
  if (name === "loop") return loopAttribute(value);
  if (name === "controls") return controlsAttribute(value);
  if (name === "fit" && value === "false") return booleanAttribute("fit", false);
  if (name === "startAt" && isNumber(value)) return numberAttribute(name, Number(value));
  if (numberOptions.has(name) && isNumber(value)) return numberAttribute(name, Number(value));

  return stringAttribute(name, value);
}

function configAttribute(name: string, value: string | number | boolean): JsxAttribute {
  if (typeof value === "boolean") return booleanAttribute(name, value);
  if (typeof value === "number") return numberAttribute(name, value);
  return stringAttribute(name, value);
}

function parseBoolean(value: string) {
  return value !== "false" && value !== "0";
}

function loopAttribute(value: string): JsxAttribute {
  if (isNumber(value)) return numberAttribute("loop", Number(value));
  return booleanAttribute("loop", parseBoolean(value));
}

function controlsAttribute(value: string): JsxAttribute {
  if (value === "true" || value === "false") return booleanAttribute("controls", value === "true");
  return stringAttribute("controls", value);
}

function booleanAttribute(name: string, value: boolean): JsxAttribute {
  if (value) return { type: "mdxJsxAttribute", name, value: null };
  return expressionAttribute(name, "false", false);
}

function numberAttribute(name: string, value: number): JsxAttribute {
  return expressionAttribute(name, String(value), value);
}

function identifierAttribute(name: string, identifier: string): JsxAttribute {
  return {
    type: "mdxJsxAttribute",
    name,
    value: {
      type: "mdxJsxAttributeValueExpression",
      value: identifier,
      data: {
        estree: {
          type: "Program",
          sourceType: "module",
          body: [
            {
              type: "ExpressionStatement",
              expression: { type: "Identifier", name: identifier },
            },
          ],
        },
      },
    },
  };
}

function expressionAttribute(name: string, value: string, expression: unknown): JsxAttribute {
  return {
    type: "mdxJsxAttribute",
    name,
    value: {
      type: "mdxJsxAttributeValueExpression",
      value,
      data: {
        estree: {
          type: "Program",
          sourceType: "module",
          body: [
            {
              type: "ExpressionStatement",
              expression: valueToEstree(expression),
            },
          ],
        },
      },
    },
  };
}

function valueToEstree(value: unknown): MdastNode {
  if (Array.isArray(value)) {
    return {
      type: "ArrayExpression",
      elements: value.map(valueToEstree),
    };
  }

  if (typeof value === "object" && value !== null) {
    return {
      type: "ObjectExpression",
      properties: Object.entries(value).map(([key, entry]) => ({
        type: "Property",
        kind: "init",
        method: false,
        shorthand: false,
        computed: false,
        key: { type: "Identifier", name: key },
        value: valueToEstree(entry),
      })),
    };
  }

  return { type: "Literal", value };
}

function stringAttribute(name: string, value: string): JsxAttribute {
  return { type: "mdxJsxAttribute", name, value };
}

function isNumber(value: string) {
  return value.trim() !== "" && Number.isFinite(Number(value));
}

function textContent(node: MdastNode): string {
  if (typeof node.value === "string") return node.value;
  return node.children?.map(textContent).join("") ?? "";
}

function isParent(value: unknown): value is ParentNode {
  return (
    typeof value === "object" &&
    value !== null &&
    "children" in value &&
    Array.isArray(value.children)
  );
}

function isTerminal(value: unknown): value is DirectiveNode {
  return (
    isParent(value) &&
    (value.type === "leafDirective" || value.type === "containerDirective") &&
    value.name === "terminal"
  );
}
