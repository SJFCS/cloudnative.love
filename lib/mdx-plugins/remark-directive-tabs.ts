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

interface TabGroup {
  group?: string;
  items: DirectiveNode[];
}

interface TabMeta {
  node: DirectiveNode;
  label: MdastNode[];
  value: string;
}

export function remarkDirectiveTabs() {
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
    if (!isTab(parent.children[index])) {
      index++;
      continue;
    }

    let end = index + 1;
    while (end < parent.children.length && isTab(parent.children[end])) end++;

    const replacements = groupTabs(parent.children.slice(index, end) as DirectiveNode[]).map(
      (group, groupIndex) => toTabs(group, groupIndex > 0 ? "mt-4" : undefined),
    );
    parent.children.splice(index, end - index, ...replacements);
    index += replacements.length;
  }
}

function groupTabs(items: DirectiveNode[]): TabGroup[] {
  const groups: TabGroup[] = [];

  for (const item of items) {
    const group = attribute(item, "group");
    const current = groups.at(-1);

    if (current && current.group === group) current.items.push(item);
    else groups.push({ group, items: [item] });
  }

  return groups;
}

function toTabs(group: TabGroup, className?: string): MdastNode {
  const tabs = group.items.map(getTabMeta);
  const values = new Set<string>();

  for (const tab of tabs) {
    if (values.has(tab.value)) {
      throw new Error(
        `Duplicate tab value "${tab.value}" in group "${group.group ?? "default"}". Set a unique value="..." on each tab.`,
      );
    }
    values.add(tab.value);
  }

  const defaults = tabs.filter((tab) => isDefault(tab.node));
  if (defaults.length > 1) {
    throw new Error(
      `The tab group "${group.group ?? "default"}" has multiple default tabs. Use "default" on only one tab.`,
    );
  }

  const defaultValue = defaults[0]?.value ?? tabs[0].value;
  const attributes: JsxAttribute[] = [stringAttribute("defaultValue", defaultValue)];

  if (group.group) attributes.push(stringAttribute("groupId", group.group));
  if (className) attributes.push(stringAttribute("className", className));

  return {
    type: "mdxJsxFlowElement",
    name: "Tabs",
    attributes,
    children: [
      {
        type: "mdxJsxFlowElement",
        name: "TabsList",
        attributes: [],
        children: tabs.map((tab) => ({
          type: "mdxJsxFlowElement",
          name: "TabsTrigger",
          attributes: [stringAttribute("value", tab.value)],
          children: tab.label,
        })),
      },
      ...tabs.map(toTab),
    ],
  };
}

function toTab(tab: TabMeta): MdastNode {
  return {
    type: "mdxJsxFlowElement",
    name: "Tab",
    attributes: [stringAttribute("value", tab.value)],
    children: tab.node.children.filter(
      (child) => !(child.type === "paragraph" && child.data?.directiveLabel),
    ),
  };
}

function getTabMeta(node: DirectiveNode): TabMeta {
  const labelNode = node.children.find(
    (child) => child.type === "paragraph" && child.data?.directiveLabel,
  );
  const labelText = labelNode ? textContent(labelNode).trim() : "";
  const title = labelText || attribute(node, "title") || attribute(node, "value");
  if (!title) {
    throw new Error('The "tab" directive requires a label, for example: :::tab[pnpm]');
  }

  const value = normalizeValue(attribute(node, "value") ?? title);

  return {
    node,
    label: labelNode?.children ?? [{ type: "text", value: title }],
    value,
  };
}

function isDefault(node: DirectiveNode) {
  const value = rawAttribute(node, "default");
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

function normalizeValue(value: string) {
  return value.toLowerCase().replace(/\s+/g, "-");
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

function isTab(value: unknown): value is DirectiveNode {
  return isParent(value) && value.type === "containerDirective" && value.name === "tab";
}
