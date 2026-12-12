import { randomUUID } from "node:crypto";
import { readFile, rename, unlink, writeFile } from "node:fs/promises";
import { parseDocument } from "yaml";
import type { BrandThemeSelection } from "./brand-themes";
import { getContentConfigFromDisk, getContentConfigPath } from "./content-config-node";
import type { DevThemeId } from "./dev-themes";
import { normalizeGithubRepo } from "./github-repo";
import { isScrollValueValid, type ScrollModeId } from "./smooth-scroll-settings";

export type DevConfigSettings = {
  theme: DevThemeId;
  brandTheme: BrandThemeSelection;
  scrollMode: ScrollModeId;
  scrollValue: number;
  giscusEnabled: boolean;
  giscusRepo: string;
  giscusRepoId: string;
  giscusCategoryId: string;
};

export type DevConfigSnapshot = DevConfigSettings;

export type DevConfigPatch = Partial<
  Pick<
    DevConfigSettings,
    | "theme"
    | "brandTheme"
    | "scrollMode"
    | "scrollValue"
    | "giscusEnabled"
    | "giscusRepo"
    | "giscusRepoId"
    | "giscusCategoryId"
  >
>;

let writeQueue: Promise<void> = Promise.resolve();

export class DevConfigValidationError extends Error {}

export async function getDevConfigSnapshot(): Promise<DevConfigSnapshot> {
  const { site, smoothScroll } = getContentConfigFromDisk();

  return {
    theme: site.theme,
    brandTheme: site.brandTheme,
    scrollMode: smoothScroll.mode,
    scrollValue: smoothScroll.value,
    giscusEnabled: site.giscus.enabled,
    giscusRepo: site.giscus.repo,
    giscusRepoId: site.giscus.repoId,
    giscusCategoryId: site.giscus.categoryId,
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

    const nextGiscusEnabled = patch.giscusEnabled ?? current.site.giscus.enabled;
    const nextGiscusRepo = normalizeGithubRepo(patch.giscusRepo ?? current.site.giscus.repo);
    const nextGiscusRepoId = patch.giscusRepoId ?? current.site.giscus.repoId;
    const nextGiscusCategoryId = patch.giscusCategoryId ?? current.site.giscus.categoryId;
    if (!nextGiscusRepo) {
      throw new DevConfigValidationError("Expected a Giscus repository in owner/name format");
    }
    if (
      patch.giscusRepo !== undefined &&
      (patch.giscusRepoId === undefined || patch.giscusCategoryId === undefined)
    ) {
      throw new DevConfigValidationError(
        "Changing the Giscus repository requires repoId and categoryId",
      );
    }
    if (nextGiscusEnabled && (!nextGiscusRepoId || !nextGiscusCategoryId)) {
      throw new DevConfigValidationError(
        "repoId and categoryId are required when Giscus is enabled",
      );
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
      document.setIn(["site", "giscus", "enabled"], patch.giscusEnabled);
    }
    if (patch.giscusRepo !== undefined) document.setIn(["site", "giscus", "repo"], nextGiscusRepo);
    if (patch.giscusRepoId !== undefined) {
      document.setIn(["site", "giscus", "repoId"], nextGiscusRepoId);
    }
    if (patch.giscusCategoryId !== undefined) {
      document.setIn(["site", "giscus", "categoryId"], nextGiscusCategoryId);
    }

    await writeFile(tempFile, document.toString(), "utf8");
    await rename(tempFile, file);
    return getDevConfigSnapshot();
  } catch (error) {
    await unlink(tempFile).catch(() => undefined);
    throw error;
  }
}
