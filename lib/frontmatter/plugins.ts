import { readFileSync } from "node:fs";
import type { LoaderPlugin } from "fumadocs-core/source";
import { extractAutoDescription, isAutoDescription } from "./auto-description";

export const autoDescriptionPlugin = {
  name: "auto-description",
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
} satisfies LoaderPlugin;

export const sidebarLabelPlugin = {
  name: "docs:sidebar-label",
  transformPageTree: {
    file(node, filePath) {
      if (!filePath) return node;

      const file = this.storage.read(filePath);
      if (file?.format !== "page") return node;

      if ("sidebar_label" in file.data && typeof file.data.sidebar_label === "string") {
        node.name = file.data.sidebar_label;
      }

      return node;
    },
  },
} satisfies LoaderPlugin;
