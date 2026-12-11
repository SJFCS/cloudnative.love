interface MdastNode {
  type: string;
  name?: string;
  value?: unknown;
  children?: MdastNode[];
  attributes?: unknown;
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

interface TerminalChapter {
  time: number;
  command: string;
  label?: string;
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
  "keystrokeOverlay",
  "pauseOnMarkers",
  "preload",
]);

const numberOptions = new Set([
  "cols",
  "idleTimeLimit",
  "inputOffset",
  "minFrameTime",
  "rows",
  "speed",
  "terminalLineHeight",
]);

export function remarkDirectiveTerminal() {
  return (tree: unknown) => {
    if (isParent(tree)) transformChildren(tree);
  };
}

function transformChildren(parent: ParentNode) {
  for (const child of parent.children) {
    if (isParent(child)) transformChildren(child);
  }

  for (let index = 0; index < parent.children.length; index++) {
    const node = parent.children[index];
    if (!isTerminal(node)) continue;

    parent.children.splice(index, 1, toPlayer(node));
  }
}

function toPlayer(node: DirectiveNode): MdastNode {
  const options = readAttributes(node.attributes);
  const src = options.src;
  if (!src) {
    throw new Error(
      'The "terminal" directive requires src, for example: ::terminal[Label]{src=/casts/demo.cast}',
    );
  }

  const label = textContent(node).trim() || options.label || options["aria-label"];
  const chapters =
    node.type === "containerDirective" ? readChapters(node.children) : ([] as TerminalChapter[]);
  const attributes: JsxAttribute[] = [];

  if (label) attributes.push(stringAttribute("aria-label", label));
  if (!("fit" in options)) attributes.push(stringAttribute("fit", "width"));
  if (chapters.length > 0) attributes.push(expressionAttribute("chapters", JSON.stringify(chapters)));

  for (const [name, value] of Object.entries(options)) {
    if (name === "aria-label" || name === "label") continue;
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
      'The "terminal" directive body must be a list like "- 0:03 `command` Description".',
    );
  }

  return chapters;
}

function readChapter(node: MdastNode): TerminalChapter | undefined {
  if (node.type !== "listItem" || !node.children) return;

  const paragraph = node.children.find((child) => child.type === "paragraph");
  if (!paragraph?.children) return;

  const first = paragraph.children[0];
  if (first?.type !== "text" || typeof first.value !== "string") return;

  const match = /^\s*(\d+(?::\d{1,2}){0,2}(?:\.\d+)?)\s+(.*)$/.exec(first.value);
  if (!match) return;

  const time = parseTime(match[1]);
  const leadingText = match[2].trim();
  const rest = paragraph.children.slice(1);
  const inlineCommands = rest
    .filter((child) => child.type === "inlineCode")
    .map(textContent)
    .filter(Boolean);

  if (inlineCommands.length === 0) {
    const command = [leadingText, ...rest.map(textContent)].join(" ").trim();
    return command ? { time, command } : undefined;
  }

  const label = [leadingText, ...rest.filter((child) => child.type !== "inlineCode").map(textContent)]
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    time,
    command: inlineCommands.join(" "),
    ...(label ? { label } : {}),
  };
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
  return expressionAttribute(name, "false");
}

function numberAttribute(name: string, value: number): JsxAttribute {
  return expressionAttribute(name, String(value));
}

function expressionAttribute(name: string, value: string): JsxAttribute {
  return {
    type: "mdxJsxAttribute",
    name,
    value: { type: "mdxJsxAttributeValueExpression", value },
  };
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
