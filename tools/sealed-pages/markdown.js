import GithubSlugger from "github-slugger";
import remarkDirective from "remark-directive";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import { unified } from "unified";

const parser = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMdx)
  .use(remarkDirective)
  .freeze();

const CALLOUT_TYPES = new Set(["info", "warn", "warning", "error", "success", "idea"]);
const MAX_NESTING = 32;
const SAFE_LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

export function convertMarkdownDocument({
  body,
  sourceLabel = "encrypted document",
  resolveLink = (href) => href,
  resolveImage,
}) {
  if (typeof body !== "string") throw new TypeError("Expected encrypted Markdown source.");
  if (typeof resolveImage !== "function") {
    throw new TypeError("An image resolver is required for encrypted documents.");
  }

  let tree;
  try {
    tree = parser.parse(body);
  } catch (error) {
    throw new Error(`${sourceLabel}: unable to parse Markdown: ${error.message}`);
  }

  const definitions = collectDefinitions(tree);
  const slugger = new GithubSlugger();
  const toc = [];
  const blocks = convertBlocks(tree.children, {
    sourceLabel,
    definitions,
    resolveLink,
    resolveImage,
    slugger,
    toc,
    groupCounter: 0,
    blockDepth: 0,
    inlineDepth: 0,
  });

  if (blocks.length === 0) {
    throw new Error(`${sourceLabel}: encrypted document body is empty.`);
  }

  return {
    version: 1,
    blocks,
    toc,
  };
}

function convertBlocks(nodes, context) {
  const blocks = [];

  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];

    if (node.type === "definition") continue;

    if (node.type === "containerDirective" && node.name === "tab") {
      const group = [];
      let groupName = directiveAttribute(node, "group");

      while (index < nodes.length) {
        const candidate = nodes[index];
        if (
          candidate.type !== "containerDirective" ||
          candidate.name !== "tab" ||
          directiveAttribute(candidate, "group") !== groupName
        ) {
          break;
        }
        group.push(candidate);
        index += 1;
      }
      index -= 1;

      if (groupName === undefined) {
        groupName = `tabs-${context.groupCounter}`;
        context.groupCounter += 1;
      }
      blocks.push(convertTabGroup(group, groupName, context));
      continue;
    }

    if (node.type === "containerDirective" && node.name === "details") {
      const group = [];
      const groupId = directiveAttribute(node, "id");

      while (index < nodes.length) {
        const candidate = nodes[index];
        if (
          candidate.type !== "containerDirective" ||
          candidate.name !== "details" ||
          directiveAttribute(candidate, "id") !== groupId
        ) {
          break;
        }
        group.push(candidate);
        index += 1;
      }
      index -= 1;

      blocks.push(convertAccordionGroup(group, groupId, context));
      continue;
    }

    blocks.push(convertBlock(node, context));
  }

  return blocks;
}

function convertBlock(node, context) {
  switch (node.type) {
    case "paragraph": {
      const meaningful = node.children.filter(
        (child) => child.type !== "text" || child.value.trim().length > 0,
      );
      if (
        meaningful.length === 1 &&
        meaningful[0].type === "image" &&
        node.children.every(
          (child) => child.type === "image" || (child.type === "text" && !child.value.trim()),
        )
      ) {
        return convertImageBlock(meaningful[0], context);
      }
      return {
        type: "paragraph",
        children: convertInlineChildren(node.children, context),
      };
    }
    case "heading": {
      if (!Number.isInteger(node.depth) || node.depth < 1 || node.depth > 6) {
        fail(node, context, "Heading depth must be between 1 and 6.");
      }
      const headingChildren = [...node.children];
      let customId;
      const last = headingChildren.at(-1);
      if (last?.type === "text") {
        const match = /\s*\{#([A-Za-z0-9_-]+)\}\s*$/.exec(last.value);
        if (match) {
          customId = match[1];
          const value = last.value.slice(0, match.index);
          if (value) headingChildren[headingChildren.length - 1] = { ...last, value };
          else headingChildren.pop();
        }
      }
      const plainTitle = plainText({ type: "paragraph", children: headingChildren }).trim();
      if (!plainTitle) fail(node, context, "Encrypted headings must contain text.");
      const id = customId ?? context.slugger.slug(plainTitle) ?? "section";
      context.toc.push({ title: plainTitle, url: `#${id}`, depth: node.depth });
      return {
        type: "heading",
        depth: node.depth,
        id,
        children: convertInlineChildren(headingChildren, context),
      };
    }
    case "code":
      return {
        type: "code",
        language: typeof node.lang === "string" ? node.lang.trim() : "",
        ...(codeTitle(node.meta) ? { title: codeTitle(node.meta) } : {}),
        code: node.value.replace(/\n$/, ""),
      };
    case "blockquote":
      return {
        type: "blockquote",
        children: nestedBlocks(node.children, node, context),
      };
    case "list":
      return {
        type: "list",
        ordered: Boolean(node.ordered),
        ...(node.ordered && typeof node.start === "number" && node.start !== 1
          ? { start: node.start }
          : {}),
        items: node.children.map((item) => ({
          ...(item.checked === null || item.checked === undefined
            ? {}
            : { checked: Boolean(item.checked) }),
          children: nestedBlocks(item.children, item, context),
        })),
      };
    case "thematicBreak":
      return { type: "thematicBreak" };
    case "table": {
      const [head, ...rows] = node.children;
      if (!head) fail(node, context, "Encrypted tables must contain a header row.");
      return {
        type: "table",
        align: (node.align ?? []).map((value) =>
          value === "left" || value === "center" || value === "right" ? value : null,
        ),
        head: head.children.map((cell) => convertInlineChildren(cell.children, context)),
        rows: rows.map((row) =>
          row.children.map((cell) => convertInlineChildren(cell.children, context)),
        ),
      };
    }
    case "containerDirective":
      return convertContainerDirective(node, context);
    case "html":
      fail(
        node,
        context,
        "Raw HTML is not supported in encrypted documents. Use Markdown or site directives.",
      );
      break;
    case "mdxjsEsm":
      fail(node, context, "MDX imports and exports are not supported in encrypted documents.");
      break;
    case "mdxFlowExpression":
    case "mdxTextExpression":
    case "mdxJsxFlowElement":
    case "mdxJsxTextElement":
      fail(
        node,
        context,
        "MDX JSX and JavaScript expressions are not supported in encrypted documents. Use Markdown or :::info / :::details / :::tab directives.",
      );
      break;
    case "footnoteDefinition":
      fail(node, context, "Footnotes are not supported in encrypted documents.");
      break;
    default:
      fail(node, context, `Unsupported Markdown block "${node.type}".`);
  }
}

function convertContainerDirective(node, context) {
  const name = String(node.name ?? "").toLowerCase();
  if (CALLOUT_TYPES.has(name)) {
    const { label, children } = splitDirectiveLabel(node);
    const title =
      (label ? convertInlineChildren(label, context) : null) ??
      (directiveAttribute(node, "title")
        ? [{ type: "text", value: directiveAttribute(node, "title") }]
        : null);
    return {
      type: "callout",
      tone: name,
      ...(title ? { title } : {}),
      children: nestedBlocks(children, node, context),
    };
  }

  if (name === "tabs") {
    const tabNodes = node.children.filter(
      (child) => child.type === "containerDirective" && child.name === "tab",
    );
    if (tabNodes.length !== node.children.length || tabNodes.length === 0) {
      fail(node, context, 'The "tabs" directive may only contain non-empty "tab" directives.');
    }
    const groupName =
      directiveAttribute(node, "group") ??
      (() => {
        const value = `tabs-${context.groupCounter}`;
        context.groupCounter += 1;
        return value;
      })();
    return convertTabGroup(tabNodes, groupName, context);
  }

  fail(
    node,
    context,
    `Unsupported directive ":::${name}". Encrypted documents support :::info, :::warn, :::warning, :::error, :::success, :::idea, :::details, :::tab, and :::tabs.`,
  );
}

function convertTabGroup(nodes, groupName, context) {
  const items = [];
  const usedValues = new Set();
  let defaultValue;

  for (const node of nodes) {
    const { label, children } = splitDirectiveLabel(node);
    const labelText = label ? plainText({ type: "paragraph", children: label }).trim() : "";
    const title =
      labelText || directiveAttribute(node, "title") || directiveAttribute(node, "value");
    if (!title) {
      fail(node, context, 'The "tab" directive requires a label, for example: :::tab[pnpm].');
    }
    const rawValue = directiveAttribute(node, "value") ?? title;
    const value = rawValue.toLowerCase().replace(/\s+/g, "-");
    if (usedValues.has(value)) {
      fail(node, context, `Duplicate tab value "${value}" in group "${groupName}".`);
    }
    usedValues.add(value);
    if (isTruthyAttribute(node, "default")) {
      if (defaultValue !== undefined) {
        fail(node, context, `Tab group "${groupName}" has more than one default tab.`);
      }
      defaultValue = value;
    }
    items.push({
      value,
      label: label ? convertInlineChildren(label, context) : [{ type: "text", value: title }],
      children: nestedBlocks(children, node, context),
    });
  }

  return {
    type: "tabs",
    group: groupName,
    defaultValue: defaultValue ?? items[0].value,
    items,
  };
}

function convertAccordionGroup(nodes, groupId, context) {
  const items = nodes.map((node, index) => {
    const { label, children } = splitDirectiveLabel(node);
    const titleText =
      (label ? plainText({ type: "paragraph", children: label }).trim() : "") ||
      directiveAttribute(node, "title") ||
      directiveAttribute(node, "value") ||
      directiveAttribute(node, "id");
    if (!titleText) {
      fail(
        node,
        context,
        'The "details" directive requires a title, for example: :::details[Title].',
      );
    }
    const id = directiveAttribute(node, "id");
    return {
      ...(id ? { id } : {}),
      value: directiveAttribute(node, "value") ?? titleText,
      title: label ? convertInlineChildren(label, context) : [{ type: "text", value: titleText }],
      defaultOpen: isTruthyAttribute(node, "defaultOpen"),
      children: nestedBlocks(children, node, context),
      key: `${id ?? "group"}-${index}`,
    };
  });

  return {
    type: "accordion",
    ...(groupId ? { groupId } : {}),
    defaultValue: items.filter((item) => item.defaultOpen).map((item) => item.value),
    items: items.map(({ key, ...item }) => item),
  };
}

function splitDirectiveLabel(node) {
  const labelNode = node.children.find(
    (child) => child.type === "paragraph" && child.data?.directiveLabel === true,
  );
  return {
    label: labelNode ? labelNode.children : null,
    children: node.children.filter((child) => child !== labelNode),
  };
}

function convertImageBlock(node, context) {
  return {
    type: "image",
    src: resolveImageUrl(node.url, node, context),
    alt: typeof node.alt === "string" ? node.alt : "",
    ...(node.title ? { title: node.title } : {}),
  };
}

function convertInlineChildren(nodes, context) {
  if (context.inlineDepth >= MAX_NESTING) {
    throw new Error(`${context.sourceLabel}: inline Markdown nesting is too deep.`);
  }
  context.inlineDepth += 1;
  try {
    return nodes.flatMap((node) => convertInline(node, context)).filter(Boolean);
  } finally {
    context.inlineDepth -= 1;
  }
}

function nestedBlocks(nodes, parent, context) {
  if (context.blockDepth >= MAX_NESTING) {
    fail(parent, context, "Markdown nesting is too deep.");
  }
  context.blockDepth += 1;
  try {
    return convertBlocks(nodes, context);
  } finally {
    context.blockDepth -= 1;
  }
}

function convertInline(node, context) {
  switch (node.type) {
    case "text":
      return node.value ? [{ type: "text", value: node.value }] : [];
    case "strong":
      return [{ type: "strong", children: convertInlineChildren(node.children, context) }];
    case "emphasis":
      return [{ type: "emphasis", children: convertInlineChildren(node.children, context) }];
    case "delete":
      return [{ type: "delete", children: convertInlineChildren(node.children, context) }];
    case "inlineCode":
      return [{ type: "code", value: node.value }];
    case "break":
      return [{ type: "break" }];
    case "link": {
      const href = resolveLinkHref(node.url, node, context);
      return [
        {
          type: "link",
          href,
          ...(node.title ? { title: node.title } : {}),
          external: isExternalHref(href),
          children: convertInlineChildren(node.children, context),
        },
      ];
    }
    case "image":
      return [
        {
          type: "image",
          src: resolveImageUrl(node.url, node, context),
          alt: typeof node.alt === "string" ? node.alt : "",
          ...(node.title ? { title: node.title } : {}),
        },
      ];
    case "linkReference": {
      const definition = context.definitions.get(node.identifier);
      if (!definition)
        fail(node, context, `Missing link reference "[${node.label ?? node.identifier}]".`);
      const href = resolveLinkHref(definition.url, node, context);
      return [
        {
          type: "link",
          href,
          ...(definition.title ? { title: definition.title } : {}),
          external: isExternalHref(href),
          children: convertInlineChildren(node.children, context),
        },
      ];
    }
    case "imageReference": {
      const definition = context.definitions.get(node.identifier);
      if (!definition) {
        fail(node, context, `Missing image reference "[${node.label ?? node.identifier}]".`);
      }
      return [
        {
          type: "image",
          src: resolveImageUrl(definition.url, node, context),
          alt: typeof node.alt === "string" ? node.alt : "",
          ...(definition.title ? { title: definition.title } : {}),
        },
      ];
    }
    case "html":
      fail(node, context, "Raw inline HTML is not supported in encrypted documents.");
      break;
    case "mdxJsxTextElement":
    case "mdxTextExpression":
      fail(
        node,
        context,
        "Inline MDX JSX and expressions are not supported in encrypted documents.",
      );
      break;
    case "footnoteReference":
      fail(node, context, "Footnotes are not supported in encrypted documents.");
      break;
    default:
      fail(node, context, `Unsupported inline Markdown node "${node.type}".`);
  }
}

function resolveImageUrl(rawUrl, node, context) {
  const value = typeof rawUrl === "string" ? rawUrl.trim() : "";
  if (!value) fail(node, context, "Encrypted images require a source path.");
  try {
    const result = context.resolveImage(value);
    if (
      typeof result !== "string" ||
      !/^data:image\/(?:png|jpeg|gif|webp|avif);base64,/i.test(result)
    ) {
      throw new Error("unsupported image result");
    }
    return result;
  } catch (error) {
    fail(
      node,
      context,
      `Unable to encrypt image "${value}": ${error instanceof Error ? error.message : "invalid image"}. Encrypted documents can embed local raster images only.`,
    );
  }
}

function resolveLinkHref(rawUrl, node, context) {
  const value = typeof rawUrl === "string" ? rawUrl.trim() : "";
  if (!value) fail(node, context, "Encrypted links require a destination.");
  let resolved;
  try {
    resolved = context.resolveLink(value);
  } catch (error) {
    fail(node, context, `Unable to resolve link "${value}": ${error.message}`);
  }
  if (!isSafeHref(resolved)) {
    fail(node, context, `Unsafe link destination "${resolved}" in encrypted document.`);
  }
  return resolved;
}

function isSafeHref(value) {
  if (typeof value !== "string") return false;
  const href = value.trim();
  if (!href) return false;
  if (href.startsWith("#") || href.startsWith("?") || href.startsWith("/")) {
    return !href.startsWith("//") || /^\/\/[A-Za-z0-9.-]+/.test(href);
  }
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(href)?.[1]?.toLowerCase();
  if (!scheme) return true;
  return SAFE_LINK_PROTOCOLS.has(`${scheme}:`);
}

function isExternalHref(value) {
  return /^(?:https?:)?\/\//i.test(value);
}

function collectDefinitions(root) {
  const definitions = new Map();
  walk(root, (node) => {
    if (node.type === "definition" && typeof node.identifier === "string") {
      definitions.set(node.identifier, {
        url: node.url,
        title: node.title,
      });
    }
  });
  return definitions;
}

function walk(node, visit) {
  visit(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) walk(child, visit);
  }
}

function plainText(node) {
  if (typeof node.value === "string") return node.value;
  if (node.type === "image") return node.alt ?? "";
  return Array.isArray(node.children) ? node.children.map(plainText).join("") : "";
}

function directiveAttribute(node, name) {
  const attributes = node.attributes;
  if (!attributes || typeof attributes !== "object" || Array.isArray(attributes)) return undefined;
  const value = attributes[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function isTruthyAttribute(node, name) {
  const attributes = node.attributes;
  if (!attributes || typeof attributes !== "object" || Array.isArray(attributes)) return false;
  if (!Object.hasOwn(attributes, name)) return false;
  const value = attributes[name];
  return value !== false && value !== "false" && value !== "0";
}

function codeTitle(meta) {
  if (typeof meta !== "string" || !meta.trim()) return undefined;
  const match = /\btitle=(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(meta);
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim() || undefined;
}

function fail(node, context, message) {
  const line = node?.position?.start?.line;
  const column = node?.position?.start?.column;
  const location = line ? `:${line}${column ? `:${column}` : ""}` : "";
  throw new Error(`${context.sourceLabel}${location}: ${message}`);
}

export { MAX_NESTING };
