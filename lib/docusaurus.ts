import { readFileSync } from "node:fs";
import type { LoaderPlugin } from "fumadocs-core/source";
import { pageSchema } from "fumadocs-core/source/schema";
import { z } from "zod";
import { extractAutoDescription, isAutoDescription } from "./auto-description";

const docusaurusAuthorSchema = z.object({
  name: z.string().min(1),
  title: z.string().optional(),
  url: z.string().optional(),
  image_url: z.string().optional(),
  image: z.string().optional(),
});

/**
 * Common Docusaurus frontmatter fields, accepted without a separate JSON file.
 *
 * Fields that have no direct Fumadocs equivalent (`sidebar_position`,
 * `displayed_sidebar`) are kept in the page data so existing content keeps
 * building; navigation and URLs still follow the content tree and `meta.json`.
 * `pin` is parsed as the blog pinning priority.
 */
export const docusaurusPageSchema = pageSchema.extend({
  date: z.coerce.date().optional(),
  tags: z.array(z.string()).optional(),
  authors: z.array(docusaurusAuthorSchema).optional(),
  image: z.string().optional(),
  pin: z.number().finite().optional(),
  sidebar_label: z.string().optional(),
  sidebar_position: z.number().optional(),
  displayed_sidebar: z.string().optional(),
  hide_table_of_contents: z.boolean().optional(),
});

export const docusaurusFrontmatterPlugin = {
  name: "docusaurus:frontmatter",
  transformStorage({ storage }) {
    for (const file of storage.files.values()) {
      if (file.format !== "page" || !isAutoDescription(file.data.description)) continue;

      const absolutePath = file.absolutePath;
      if (!absolutePath) {
        delete file.data.description;
        continue;
      }

      try {
        const description = extractAutoDescription(readFileSync(absolutePath, "utf8"));
        if (description) file.data.description = description;
        else delete file.data.description;
      } catch {
        delete file.data.description;
      }
    }
  },
  transformPageTree: {
    file(node, filePath) {
      if (!filePath) return node;

      const file = this.storage.read(filePath);
      if (file?.format !== "page") return node;

      const data = file.data as {
        sidebar_label?: unknown;
        frontmatter?: { sidebar_label?: unknown };
      };
      const label = data.frontmatter?.sidebar_label ?? data.sidebar_label;
      if (typeof label === "string") node.name = label;

      return node;
    },
  },
} satisfies LoaderPlugin;
