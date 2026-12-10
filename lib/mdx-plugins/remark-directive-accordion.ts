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
  type: "containerDirective";
  name: string;
}

interface JsxAttribute {
  type: "mdxJsxAttribute";
  name: string;
  value: string | null | MdastNode;
}

interface AccordionGroup {
  id?: string;
  items: DirectiveNode[];
}

export function remarkDirectiveAccordion() {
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
    if (!isDetails(parent.children[index])) {
      index++;
      continue;
    }

    let end = index + 1;
    while (end < parent.children.length && isDetails(parent.children[end])) end++;

    const replacements = groupDetails(parent.children.slice(index, end) as DirectiveNode[]).map(
      (group, groupIndex) => toAccordions(group, groupIndex > 0 ? "mt-4" : undefined),
    );
    parent.children.splice(index, end - index, ...replacements);
    index += replacements.length;
  }
}

function groupDetails(items: DirectiveNode[]): AccordionGroup[] {
  const groups: AccordionGroup[] = [];

  for (const item of items) {
    const id = attribute(item, "id");
    const current = groups.at(-1);

    if (current && current.id === id) current.items.push(item);
    else groups.push({ id, items: [item] });
  }

  return groups;
}

function toAccordions(group: AccordionGroup, className?: string): MdastNode {
  const defaultValues = group.items.filter(isDefaultOpen).map(getValue);
  const attributes: JsxAttribute[] = [booleanAttribute("multiple")];

  if (group.id) attributes.push(stringAttribute("id", group.id));
  if (className) attributes.push(stringAttribute("className", className));
  if (defaultValues.length > 0) {
    attributes.push(expressionAttribute("defaultValue", defaultValues));
  }

  return {
    type: "mdxJsxFlowElement",
    name: "Accordions",
    attributes,
    children: group.items.map(toAccordion),
  };
}

function toAccordion(node: DirectiveNode): MdastNode {
  const title = getTitle(node);
  const value = attribute(node, "value");
  const attributes: JsxAttribute[] = [stringAttribute("title", title)];

  if (value) attributes.push(stringAttribute("value", value));

  return {
    type: "mdxJsxFlowElement",
    name: "Accordion",
    attributes,
    children: node.children.filter(
      (child) => !(child.type === "paragraph" && child.data?.directiveLabel),
    ),
  };
}

function getTitle(node: DirectiveNode) {
  const title = attribute(node, "title");
  if (title) return title;

  const label = node.children.find(
    (child) => child.type === "paragraph" && child.data?.directiveLabel,
  );
  const text = label ? textContent(label).trim() : "";
  if (text) return text;

  const fallback = attribute(node, "value") ?? attribute(node, "id");
  if (fallback) return fallback;

  throw new Error('The "details" directive requires a title, for example: :::details[Title]');
}

function getValue(node: DirectiveNode) {
  return attribute(node, "value") ?? getTitle(node);
}

function isDefaultOpen(node: DirectiveNode) {
  const value = rawAttribute(node, "defaultOpen");
  return value !== undefined && value !== null && value !== "false" && value !== "0";
}

function attribute(node: DirectiveNode, name: string) {
  const value = rawAttribute(node, name);
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function rawAttribute(node: DirectiveNode, name: string) {
  const attributes = node.attributes;
  if (typeof attributes !== "object" || attributes === null || Array.isArray(attributes)) {
    return undefined;
  }

  return (attributes as Record<string, string | null | undefined>)[name];
}

function textContent(node: MdastNode): string {
  if (typeof node.value === "string") return node.value;
  return node.children?.map(textContent).join("") ?? "";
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

function isDetails(value: unknown): value is DirectiveNode {
  return isParent(value) && value.type === "containerDirective" && value.name === "details";
}
