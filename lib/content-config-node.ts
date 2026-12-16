import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { type ContentConfig, contentConfigSchema } from "./content-config-schema";

let productionCache: ContentConfig | undefined;

export function getContentConfigPath() {
  return join(process.cwd(), "content/config.yaml");
}

/** Read content/config.yaml directly for loader plugins and the development API. */
export function getContentConfigFromDisk(): ContentConfig {
  if (productionCache) return productionCache;

  const file = getContentConfigPath();
  const config = contentConfigSchema.parse(parse(readFileSync(file, "utf8")));

  if (process.env.NODE_ENV === "production") productionCache = config;
  return config;
}

export function isResumeFeatureEnabled(): boolean {
  const site = getContentConfigFromDisk().site;
  return site.encryption.enabled && site.resume.enabled;
}
