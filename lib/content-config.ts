import rawConfig from "../content/config.yaml";
import { type ContentConfig, contentConfigSchema } from "./content-config-schema";

const config: ContentConfig = contentConfigSchema.parse(rawConfig);

export function getContentConfig(): ContentConfig {
  return config;
}

export type { ContentConfig };
