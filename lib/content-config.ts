import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

const codeBlockConfigSchema = z.object({
  lineNumbers: z.boolean().default(false),
  showLanguage: z.boolean().default(true),
  noHeader: z.boolean().default(false),
});

const fileExplorerConfigSchema = z.object({
  sidebarOpen: z.boolean().default(true),
});

const pageFooterConfigSchema = z.object({
  gitInfo: z.boolean().default(true),
});

const contentConfigSchema = z.object({
  codeBlock: codeBlockConfigSchema.default({
    lineNumbers: false,
    showLanguage: true,
    noHeader: false,
  }),
  fileExplorer: fileExplorerConfigSchema.default({
    sidebarOpen: true,
  }),
  pageFooter: pageFooterConfigSchema.default({
    gitInfo: true,
  }),
});

export type ContentConfig = z.infer<typeof contentConfigSchema>;

let productionCache: ContentConfig | undefined;

export function getContentConfigPath() {
  return join(process.cwd(), "content/config.yaml");
}

export function getContentConfig(): ContentConfig {
  if (productionCache) return productionCache;

  const file = getContentConfigPath();
  const config = contentConfigSchema.parse(parse(readFileSync(file, "utf8")));

  if (process.env.NODE_ENV === "production") productionCache = config;
  return config;
}
