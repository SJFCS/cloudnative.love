import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { getOgFontOptions } from "./fonts";

const OG_CACHE_VERSION = "og-v1";
const OG_RENDER_SOURCE_FILES = [
  "background-utils.ts",
  "blog.ts",
  "cache.ts",
  "docs.ts",
  "extra-compositions.ts",
  "fonts.ts",
  "home.ts",
  "render.tsx",
];
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export interface OgImageCacheContent {
  seed: string;
  title: string;
  description?: string;
  site: string;
  composition?: string;
  palette?: number;
}

let renderFingerprintPromise: Promise<string> | undefined;

export function getOgImageCacheDirectory(): string {
  return resolve(
    process.env.CLOUDNATIVE_OG_CACHE_DIR?.trim() ||
      join(process.cwd(), ".next/cache/cloudnative-og"),
  );
}

export async function getOgImageCacheKey(content: OgImageCacheContent): Promise<string> {
  const renderFingerprint = await getOgRenderFingerprint();
  return createHash("sha256")
    .update(
      JSON.stringify({
        render: renderFingerprint,
        content: {
          seed: content.seed,
          title: content.title,
          description: content.description ?? null,
          site: content.site,
          composition: content.composition ?? null,
          palette: content.palette ?? null,
        },
      }),
    )
    .digest("hex");
}

export async function readOgImageCache(key: string): Promise<Uint8Array<ArrayBuffer> | undefined> {
  try {
    const bytes = await readFile(join(getOgImageCacheDirectory(), `${key}.png`));
    if (bytes.length < PNG_SIGNATURE.length) return undefined;
    if (!PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return undefined;
    const copy = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(copy).set(bytes);
    return new Uint8Array(copy);
  } catch {
    return undefined;
  }
}

export async function writeOgImageCache(key: string, bytes: Uint8Array): Promise<void> {
  const directory = getOgImageCacheDirectory();
  const destination = join(directory, `${key}.png`);
  const temporary = join(directory, `.${key}.${process.pid}.${randomUUID()}.tmp`);

  try {
    await mkdir(directory, { recursive: true });
    await writeFile(temporary, bytes);
    await rename(temporary, destination);
  } catch {
    await rm(temporary, { force: true }).catch(() => {});
  }
}

function getOgRenderFingerprint(): Promise<string> {
  renderFingerprintPromise ??= computeOgRenderFingerprint().catch((error) => {
    renderFingerprintPromise = undefined;
    throw error;
  });
  return renderFingerprintPromise;
}

async function computeOgRenderFingerprint(): Promise<string> {
  const hash = createHash("sha256");
  hash.update(OG_CACHE_VERSION);
  hash.update("\0");

  for (const dependency of ["next", "react"]) {
    hash.update(`${dependency}:`);
    try {
      const packageJson = JSON.parse(
        await readFile(join(process.cwd(), "node_modules", dependency, "package.json"), "utf8"),
      ) as { version?: string };
      hash.update(packageJson.version ?? "unknown");
    } catch {
      hash.update("missing");
    }
    hash.update("\0");
  }

  for (const fileName of OG_RENDER_SOURCE_FILES) {
    hash.update(fileName);
    hash.update("\0");
    try {
      hash.update(await readFile(join(process.cwd(), "lib/og", fileName)));
    } catch {
      hash.update("missing");
    }
    hash.update("\0");
  }

  for (const font of (await getOgFontOptions()) ?? []) {
    hash.update(`${font.name ?? ""}:${font.weight ?? ""}:${font.style ?? ""}\0`);
    hash.update(toBytes(font.data));
    hash.update("\0");
  }

  return hash.digest("hex");
}

function toBytes(data: unknown): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return new Uint8Array();
}
