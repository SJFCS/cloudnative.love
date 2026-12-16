import { createHash } from "node:crypto";
import type { Node, Root } from "fumadocs-core/page-tree";
import { llms, loader } from "fumadocs-core/source";
import { metaSchema } from "fumadocs-core/source/schema";
import { defineCollections, defineDocs } from "fumadocs-mdx/macro";
import { isValidElement, type ReactNode } from "react";
import { i18n } from "@/lib/i18n";
import { README_INDEX } from "./folder-index";
import { folderMetaPlugin } from "./folder-meta";
import { autoDescriptionPlugin, sidebarLabelPlugin } from "./frontmatter/plugins";
import { blogPageSchema, docsPageSchema } from "./frontmatter/schemas";
import { parseContentSlug } from "./frontmatter/slug";
import { resolveIconifyIcon } from "./iconify";
import { docsRoute } from "./shared";

const docs = defineDocs({
  dir: ".sealed/content/docs",
  docs: {
    schema: docsPageSchema,
  },
  meta: {
    schema: metaSchema,
  },
});

const blog = defineCollections({
  type: "doc",
  dir: ".sealed/content/blog",
  schema: blogPageSchema,
});

// See https://fumadocs.dev/docs/headless/source-api for more info
export const source = loader({
  baseUrl: docsRoute,
  source: docs.toFumadocsSource(),
  i18n,
  icon: resolveIconifyIcon,
  plugins: [autoDescriptionPlugin, sidebarLabelPlugin, folderMetaPlugin],
  slugs(file, next) {
    const customSlugs = parseContentSlug((file.data as { slug?: unknown }).slug);
    if (customSlugs) return customSlugs;

    const slugs = next();
    if (slugs.at(-1)?.toLowerCase() === README_INDEX) slugs.pop();
    return slugs;
  },
});

interface DocsPageTree extends Root {
  $id: string;
  $stableId: string;
}

export function getDocsPageTree(lang: string): DocsPageTree {
  const tree = source.getPageTree(lang);
  const stableId = tree.$id ?? `${lang}:root`;

  return {
    ...tree,
    $id: `${stableId}:${pageTreeHash(tree)}`,
    $stableId: stableId,
  };
}

function pageTreeHash(tree: Root) {
  return createHash("sha1")
    .update(JSON.stringify(treeValue(tree)))
    .digest("hex");
}

function treeValue(node: Root | Node): unknown {
  const icon = "icon" in node ? node.icon : undefined;
  const base = {
    name: reactNodeValue(node.name),
    icon: reactNodeValue(icon),
    description: "description" in node ? reactNodeValue(node.description) : undefined,
  };

  if (node.type === "folder") {
    return {
      ...base,
      children: node.children.map(treeValue),
      collapsible: node.collapsible,
      defaultOpen: node.defaultOpen,
      index: node.index ? treeValue(node.index) : undefined,
      root: node.root,
      type: node.type,
    };
  }

  if (node.type === "root" || node.type === undefined) {
    return {
      ...base,
      children: node.children.map(treeValue),
      fallback: node.fallback ? treeValue(node.fallback) : undefined,
      type: node.type,
    };
  }

  if (node.type === "page") {
    return {
      ...base,
      external: node.external,
      type: node.type,
      url: node.url,
    };
  }

  return { ...base, type: node.type };
}

function reactNodeValue(value: ReactNode): unknown {
  if (typeof value === "string" || typeof value === "number") return value;
  if (!isValidElement(value)) return undefined;

  const props = value.props as {
    children?: ReactNode;
    icon?: unknown;
    name?: unknown;
  };

  return {
    children: reactNodeValue(props.children),
    icon: typeof props.icon === "string" ? props.icon : undefined,
    name: typeof props.name === "string" ? props.name : undefined,
    type: typeof value.type === "string" ? value.type : "element",
  };
}

export const blogSource = loader({
  baseUrl: "/blog",
  source: blog.toFumadocsSource(),
  i18n,
  plugins: [autoDescriptionPlugin],
  slugs(file, next) {
    const customSlugs = parseContentSlug((file.data as { slug?: unknown }).slug);
    const slugs = customSlugs ?? next();
    if (slugs.length !== 1) {
      throw new Error(`Blog slug "${slugs.join("/")}" must contain exactly one segment.`);
    }
    return slugs;
  },
});

export const contentCollections = [
  { name: "docs", dir: "content/docs", source },
  { name: "blog", dir: "content/blog", source: blogSource },
] as const;

export const docsLlms = llms(source, {
  renderPage: async (page) => {
    if (page.data.encrypted) {
      return `# ${page.data.title} (${page.url})

> This document is encrypted. Unlock it in the browser to read the body.`;
    }
    return `# ${page.data.title} (${page.url})

${await page.data.getText("processed")}`;
  },
  renderUrl: (item) => `/llms.mdx${item.url}`,
});

export const blogLlms = llms(blogSource, {
  renderPage: async (page) => {
    if (page.data.encrypted) {
      return `# ${page.data.title} (${page.url})

> This document is encrypted. Unlock it in the browser to read the body.`;
    }
    return `# ${page.data.title} (${page.url})

${await page.data.getText("processed")}`;
  },
  renderUrl: (item) => `/llms.mdx${item.url}`,
});
