import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const DEFAULT_KEYRING_PATH = ".sealed/keys.json";
const RESUME_KEY_ID = "resume";
const RESUME_SHARE_PATH = "/resume/";
const BASE64URL_KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/;

type KeyringFile = {
  version: 1;
  keys: Record<string, unknown>;
};

function isKeyringFile(value: unknown): value is KeyringFile {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;

  const candidate = value as Partial<KeyringFile>;
  return (
    candidate.version === 1 &&
    typeof candidate.keys === "object" &&
    candidate.keys !== null &&
    !Array.isArray(candidate.keys)
  );
}

export function getDevResumeShareHref(): string | null {
  if (process.env.NODE_ENV !== "development") return null;

  const keyringPath = process.env.SEALED_PAGES_KEYRING?.trim() || DEFAULT_KEYRING_PATH;

  try {
    const parsed: unknown = JSON.parse(readFileSync(resolve(process.cwd(), keyringPath), "utf8"));
    if (!isKeyringFile(parsed)) return null;

    const key = parsed.keys[RESUME_KEY_ID];
    if (typeof key !== "string" || !BASE64URL_KEY_PATTERN.test(key)) return null;

    return `${RESUME_SHARE_PATH}#key=${key}`;
  } catch {
    return null;
  }
}
