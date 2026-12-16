import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parse } from "yaml";

export const CONTENT_CONFIG_FILE = "content/config.yaml";

export async function readSealedFeatures(projectRoot) {
  const configPath = resolve(projectRoot, CONTENT_CONFIG_FILE);
  let text;
  try {
    text = await readFile(configPath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return { encryptionEnabled: true, resumeEnabled: true };
    }
    throw error;
  }

  let config;
  try {
    config = parse(text) ?? {};
  } catch (error) {
    throw new Error(
      `Unable to parse ${CONTENT_CONFIG_FILE}: ${error instanceof Error ? error.message : "invalid YAML"}`,
    );
  }

  const encryptionEnabled = readFeatureToggle(config, "encryption");
  const resumeEnabled = readFeatureToggle(config, "resume");
  if (resumeEnabled && !encryptionEnabled) {
    throw new Error("site.resume.enabled requires site.encryption.enabled in content/config.yaml.");
  }

  return { encryptionEnabled, resumeEnabled };
}

function readFeatureToggle(config, section) {
  const site = config?.site;
  if (site === undefined) return true;
  if (!site || typeof site !== "object" || Array.isArray(site)) {
    throw new Error(`site must be a mapping in ${CONTENT_CONFIG_FILE}.`);
  }

  const value = site[section];
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`site.${section} must be a mapping in ${CONTENT_CONFIG_FILE}.`);
  }
  if (value.enabled === undefined) return true;
  if (typeof value.enabled !== "boolean") {
    throw new Error(`site.${section}.enabled must be a boolean in ${CONTENT_CONFIG_FILE}.`);
  }
  return value.enabled;
}
