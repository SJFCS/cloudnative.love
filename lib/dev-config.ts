import { randomUUID } from "node:crypto";
import { readFile, rename, unlink, writeFile } from "node:fs/promises";
import { parseDocument } from "yaml";
import type { BrandThemeId } from "./brand-themes";
import { getContentConfigFromDisk, getContentConfigPath } from "./content-config-node";
import type { DevThemeId } from "./dev-themes";
import { isScrollValueValid, type ScrollModeId } from "./smooth-scroll-settings";

export type DevConfigSettings = {
  theme: DevThemeId;
  brandTheme: BrandThemeId;
  scrollMode: ScrollModeId;
  scrollValue: number;
  giscusEnabled: boolean;
};

export type DevConfigSnapshot = DevConfigSettings;

export type DevConfigPatch = Partial<DevConfigSettings>;

let writeQueue: Promise<void> = Promise.resolve();

export class DevConfigValidationError extends Error {}

export async function getDevConfigSnapshot(): Promise<DevConfigSnapshot> {
  const { site, smoothScroll, giscus } = getContentConfigFromDisk();

  return {
    theme: site.theme,
    brandTheme: site.brandTheme,
    scrollMode: smoothScroll.mode,
    scrollValue: smoothScroll.value,
    giscusEnabled: giscus.enabled,
  };
}

export function updateDevConfig(patch: DevConfigPatch): Promise<DevConfigSnapshot> {
  const operation = writeQueue.then(() => writeDevConfig(patch));
  writeQueue = operation.then(
    () => undefined,
    () => undefined,
  );
  return operation;
}

async function writeDevConfig(patch: DevConfigPatch): Promise<DevConfigSnapshot> {
  const file = getContentConfigPath();
  const tempFile = `${file}.${randomUUID()}.tmp`;

  try {
    const current = getContentConfigFromDisk();
    const nextMode = patch.scrollMode ?? current.smoothScroll.mode;
    const nextValue = patch.scrollValue ?? current.smoothScroll.value;
    if (!isScrollValueValid(nextMode, nextValue)) {
      throw new DevConfigValidationError(`Invalid value for ${nextMode} scroll mode`);
    }

    const document = parseDocument(await readFile(file, "utf8"));
    if (patch.theme !== undefined) document.setIn(["site", "theme"], patch.theme);
    if (patch.brandTheme !== undefined) {
      document.setIn(["site", "brandTheme"], patch.brandTheme);
    }
    if (patch.scrollMode !== undefined) {
      document.setIn(["smoothScroll", "mode"], patch.scrollMode);
    }
    if (patch.scrollValue !== undefined) {
      document.setIn(["smoothScroll", "value"], patch.scrollValue);
    }
    if (patch.giscusEnabled !== undefined) {
      document.setIn(["giscus", "enabled"], patch.giscusEnabled);
    }

    await writeFile(tempFile, document.toString(), "utf8");
    await rename(tempFile, file);
    return getDevConfigSnapshot();
  } catch (error) {
    await unlink(tempFile).catch(() => undefined);
    throw error;
  }
}
