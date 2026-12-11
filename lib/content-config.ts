import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { type BrandThemeId, isBrandThemeId } from "./brand-themes";
import { type DevThemeId, isDevThemeId } from "./dev-themes";

const codeBlockConfigSchema = z.object({
  lineNumbers: z.boolean().default(false),
  showLanguage: z.boolean().default(true),
  noHeader: z.boolean().default(false),
});

const siteConfigSchema = z.object({
  name: z.string().trim().min(1),
  github: z.object({
    url: z
      .string()
      .url()
      .refine((value) => {
        const url = new URL(value);
        return url.hostname === "github.com" && url.pathname.split("/").filter(Boolean).length >= 2;
      }, "Expected a GitHub repository URL"),
    branch: z.string().trim().min(1).default("main"),
  }),
  theme: z
    .custom<DevThemeId>((value) => typeof value === "string" && isDevThemeId(value), {
      message: "Expected a valid theme id",
    })
    .default("neutral"),
  brandTheme: z
    .custom<BrandThemeId>((value) => typeof value === "string" && isBrandThemeId(value), {
      message: "Expected a valid brand theme id",
    })
    .default("classic"),
});

const fileExplorerConfigSchema = z.object({
  sidebarOpen: z.boolean().default(true),
});

const pageFooterConfigSchema = z.object({
  gitInfo: z.boolean().default(true),
});

const contentConfigSchema = z.object({
  site: siteConfigSchema,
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
