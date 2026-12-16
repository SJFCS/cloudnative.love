import { constants } from "node:fs";
import { access, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ImageResponseOptions } from "next/server";

let fontOptionsPromise: Promise<ImageResponseOptions["fonts"]> | undefined;

async function exists(path: string | undefined): Promise<boolean> {
  if (!path) return false;

  try {
    await access(path, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

async function readOptionalFont(path: string | undefined, fallback: Buffer | Promise<Buffer>) {
  return (await exists(path)) && path ? readFile(path) : fallback;
}

export async function getOgFontOptions(): Promise<ImageResponseOptions["fonts"]> {
  fontOptionsPromise ??= loadFontOptions().catch((error) => {
    fontOptionsPromise = undefined;
    throw error;
  });
  return fontOptionsPromise;
}

async function loadFontOptions(): Promise<ImageResponseOptions["fonts"]> {
  const fallbackRegularPath = join(process.cwd(), "lib/og/JetBrainsMono-Regular.ttf");
  const fallbackBoldPath = join(process.cwd(), "lib/og/JetBrainsMono-Bold.ttf");
  const fallbackRegular = readFile(fallbackRegularPath);
  const fallbackBold = readFile(fallbackBoldPath);
  const mapleCandidates = [
    process.env.OG_FONT_PATH,
    join(process.cwd(), "lib/og/MapleMono-NF-CN-Regular.ttf"),
    join(homedir(), "Library/Fonts/MapleMono-NF-CN-Regular.ttf"),
    join(homedir(), ".local/share/fonts/MapleMono-NF-CN-Regular.ttf"),
    "/usr/share/fonts/truetype/maple/MapleMono-NF-CN-Regular.ttf",
    "/usr/local/share/fonts/MapleMono-NF-CN-Regular.ttf",
  ];
  const mapleBoldCandidates = [
    process.env.OG_FONT_BOLD_PATH,
    join(process.cwd(), "lib/og/MapleMono-NF-CN-Bold.ttf"),
    join(homedir(), "Library/Fonts/MapleMono-NF-CN-Bold.ttf"),
    join(homedir(), ".local/share/fonts/MapleMono-NF-CN-Bold.ttf"),
    "/usr/share/fonts/truetype/maple/MapleMono-NF-CN-Bold.ttf",
    "/usr/local/share/fonts/MapleMono-NF-CN-Bold.ttf",
  ];
  const mapleRegularPath = (
    await Promise.all(
      mapleCandidates.map(async (path) => ((await exists(path)) ? path : undefined)),
    )
  ).find(Boolean);
  const mapleBoldPath = (
    await Promise.all(
      mapleBoldCandidates.map(async (path) => ((await exists(path)) ? path : undefined)),
    )
  ).find(Boolean);
  const regular = await readOptionalFont(mapleRegularPath, fallbackRegular);
  const bold = await readOptionalFont(mapleBoldPath, mapleRegularPath ? regular : fallbackBold);

  return [
    { name: "OG", data: regular, weight: 400, style: "normal" },
    { name: "OG", data: bold, weight: 700, style: "normal" },
  ];
}
