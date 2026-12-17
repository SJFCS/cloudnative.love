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
  [key: string]: unknown;
}

interface ParentNode extends MdastNode {
  children: MdastNode[];
}

interface DirectiveNode extends ParentNode {
  type: "containerDirective" | "leafDirective";
  name: string;
}

interface JsxAttribute {
  type: "mdxJsxAttribute";
  name: string;
  value: string | null | MdastNode;
}

export function remarkDirectiveCards() {
  return (tree: unknown) => {
    if (isParent(tree)) transformChildren(tree);
  };
}

function transformChildren(parent: ParentNode) {
  for (const child of parent.children) {
    if (isParent(child)) transformChildren(child);
  }

  let index = 0;
  while (index < parent.children.length) {
    const node = parent.children[index];

    if (isDirective(node, "cards")) {
      if (node.type === "containerDirective") {
        throw new Error("Use ::cards (two colons, no closing :::) for automatic cards.");
      }
      if (hasParameters(node)) {
        throw new Error(
          'The "cards" directive does not accept parameters. Use ::card[Title]{...} for custom cards.',
        );
      }

      parent.children[index] = toAutoCards();
      index++;
      continue;
    }

    if (!isCardDirective(node)) {
      index++;
      continue;
    }

    let end = index + 1;
    while (end < parent.children.length && isCardDirective(parent.children[end])) end++;

    const cards = parent.children.slice(index, end).map((item) => toCard(item as DirectiveNode));
    parent.children.splice(index, end - index, toCards(cards));
    index++;
  }
}

function toAutoCards(): MdastNode {
  return {
    type: "mdxJsxFlowElement",
    name: "AutoCards",
    attributes: [],
    children: [],
  };
}

function toCards(cards: MdastNode[]): MdastNode {
  return {
    type: "mdxJsxFlowElement",
    name: "Cards",
    attributes: [],
    children: cards,
  };
}

function toCard(node: DirectiveNode): MdastNode {
  const attrs = readAttributes(node);
  const title = readLabel(node) || readString(attrs.title);
  if (!title) {
    throw new Error(
      'The "card" directive requires a title, for example: ::card[Title]{description="..." href="./page.mdx"}',
    );
  }

  const attributes: JsxAttribute[] = [stringAttribute("title", title)];
  addStringAttribute(attributes, "description", attrs.description);
  addStringAttribute(attributes, "href", attrs.href);
  addStringAttribute(attributes, "icon", attrs.icon);

  const children =
    node.type === "containerDirective"
      ? node.children.filter((child) => !(child.type === "paragraph" && child.data?.directiveLabel))
      : [];

  return {
    type: "mdxJsxFlowElement",
    name: "Card",
    attributes,
    children,
  };
}

function hasParameters(node: DirectiveNode) {
  return Object.keys(readAttributes(node)).length > 0 || textContent(node).trim().length > 0;
}

function readLabel(node: DirectiveNode) {
  if (node.type === "leafDirective") return textContent(node).trim();

  const label = node.children.find(
    (child) => child.type === "paragraph" && child.data?.directiveLabel,
  );
  return label ? textContent(label).trim() : "";
}

function readAttributes(node: DirectiveNode) {
  const attributes = node.attributes;
  if (typeof attributes !== "object" || attributes === null || Array.isArray(attributes)) {
    return {} as Record<string, string | null | undefined>;
  }

  return attributes as Record<string, string | null | undefined>;
}

function readString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function textContent(node: MdastNode): string {
  if (typeof node.value === "string") return node.value;
  return node.children?.map(textContent).join("") ?? "";
}

function addStringAttribute(attributes: JsxAttribute[], name: string, value: unknown) {
  const stringValue = readString(value);
  if (stringValue) attributes.push(stringAttribute(name, stringValue));
}

function stringAttribute(name: string, value: string): JsxAttribute {
  return { type: "mdxJsxAttribute", name, value };
}

function isParent(value: unknown): value is ParentNode {
  return (
    typeof value === "object" &&
    value !== null &&
    "children" in value &&
    Array.isArray(value.children)
  );
}

function isDirective(value: unknown, name: string): value is DirectiveNode {
  return (
    isParent(value) &&
    (value.type === "containerDirective" || value.type === "leafDirective") &&
    value.name === name
  );
}

function isCardDirective(value: unknown): value is DirectiveNode {
  return isDirective(value, "card");
}
