const MAGIC = new TextEncoder().encode("CNSEAL01");
const PREFIX_LENGTH = MAGIC.byteLength + 4;
const TAG_LENGTH = 16;
const IV_LENGTH = 12;
const BUILD_ID_LENGTH = 16;
const KEY_LENGTH = 32;
const HEADER_KEYS = ["algorithm", "buildId", "iv", "pageId", "version"];
const PAGE_ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const BASE64URL_VALUES = new Map(
  [...BASE64URL_ALPHABET].map((character, index) => [character, index]),
);

export const MAX_ENVELOPE_BYTES = 128 * 1024 * 1024;
export const MAX_HEADER_BYTES = 16 * 1024;

export function assertPageId(pageId) {
  if (typeof pageId !== "string" || !PAGE_ID_PATTERN.test(pageId)) {
    throw new Error(
      "Sealed page IDs must contain 1–63 lowercase ASCII letters, digits, or inner hyphens.",
    );
  }
  return pageId;
}

export function encodeBase64Url(bytes) {
  let result = "";

  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    const value = (first << 16) | ((second ?? 0) << 8) | (third ?? 0);

    result += BASE64URL_ALPHABET[(value >>> 18) & 63];
    result += BASE64URL_ALPHABET[(value >>> 12) & 63];
    if (second !== undefined) result += BASE64URL_ALPHABET[(value >>> 6) & 63];
    if (third !== undefined) result += BASE64URL_ALPHABET[value & 63];
  }

  return result;
}

export function decodeBase64Url(value) {
  if (typeof value !== "string" || value.length % 4 === 1) {
    throw new Error("Invalid base64url value.");
  }

  const result = [];
  let accumulator = 0;
  let bitCount = 0;

  for (const character of value) {
    const digit = BASE64URL_VALUES.get(character);
    if (digit === undefined) throw new Error("Invalid base64url value.");

    accumulator = (accumulator << 6) | digit;
    bitCount += 6;

    if (bitCount >= 8) {
      bitCount -= 8;
      result.push((accumulator >>> bitCount) & 255);
      accumulator &= (1 << bitCount) - 1;
    }
  }

  if (bitCount > 0 && accumulator !== 0) {
    throw new Error("Invalid base64url value.");
  }

  return Uint8Array.from(result);
}

export function decodeKey(key) {
  const bytes = key instanceof Uint8Array ? key : decodeBase64Url(key);
  if (bytes.byteLength !== KEY_LENGTH) throw new Error("Invalid encrypted page key.");
  return bytes;
}

function encodeLength(length) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, length, false);
  return bytes;
}

function concatBytes(...parts) {
  const length = parts.reduce((total, part) => total + part.byteLength, 0);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.byteLength;
  }
  return result;
}

function validateHeader(header, expected = {}) {
  if (!header || typeof header !== "object" || Array.isArray(header)) {
    throw new Error("Invalid sealed page header.");
  }

  const keys = Object.keys(header).sort();
  if (
    keys.length !== HEADER_KEYS.length ||
    keys.some((key, index) => key !== HEADER_KEYS[index]) ||
    header.version !== 1 ||
    header.algorithm !== "AES-256-GCM"
  ) {
    throw new Error("Unsupported sealed page format.");
  }

  assertPageId(header.pageId);
  if (decodeBase64Url(header.iv).byteLength !== IV_LENGTH) {
    throw new Error("Invalid sealed page header.");
  }
  if (decodeBase64Url(header.buildId).byteLength !== BUILD_ID_LENGTH) {
    throw new Error("Invalid sealed page header.");
  }
  if (expected.pageId !== undefined && header.pageId !== expected.pageId) {
    throw new Error("Sealed page identity mismatch.");
  }
  if (expected.buildId !== undefined && header.buildId !== expected.buildId) {
    throw new Error("Sealed page revision mismatch.");
  }

  return header;
}

export function parseEnvelope(bytes, expected = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > MAX_ENVELOPE_BYTES) {
    throw new Error("Invalid sealed page payload.");
  }

  const minimumLength = PREFIX_LENGTH + TAG_LENGTH + 2;
  if (bytes.byteLength < minimumLength) throw new Error("Invalid sealed page payload.");
  if (!MAGIC.every((byte, index) => bytes[index] === byte)) {
    throw new Error("Unsupported sealed page format.");
  }

  const headerLength = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
    MAGIC.byteLength,
    false,
  );
  if (
    headerLength < 2 ||
    headerLength > MAX_HEADER_BYTES ||
    bytes.byteLength < PREFIX_LENGTH + headerLength + TAG_LENGTH
  ) {
    throw new Error("Invalid sealed page payload.");
  }

  const headerEnd = PREFIX_LENGTH + headerLength;
  const headerBytes = bytes.slice(PREFIX_LENGTH, headerEnd);
  let header;
  try {
    header = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(headerBytes));
  } catch {
    throw new Error("Invalid sealed page header.");
  }

  validateHeader(header, expected);
  const canonicalHeader = new TextEncoder().encode(JSON.stringify(header));
  if (
    canonicalHeader.byteLength !== headerBytes.byteLength ||
    !canonicalHeader.every((byte, index) => byte === headerBytes[index])
  ) {
    throw new Error("Invalid sealed page header.");
  }

  return {
    header,
    iv: decodeBase64Url(header.iv),
    additionalData: bytes.slice(0, headerEnd),
    ciphertext: bytes.slice(headerEnd),
  };
}

function createRandomBytes(length) {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function createKey() {
  return encodeBase64Url(createRandomBytes(KEY_LENGTH));
}

export async function encryptPageBytes(plaintext, keyValue, options = {}) {
  if (!(plaintext instanceof Uint8Array)) throw new TypeError("Expected page bytes.");

  const keyBytes = decodeKey(keyValue);
  const pageId = assertPageId(options.pageId);
  const iv = options.iv ? decodeKeyLikeIv(options.iv) : createRandomBytes(IV_LENGTH);
  const buildId = options.buildId
    ? decodeBuildId(options.buildId)
    : createRandomBytes(BUILD_ID_LENGTH);
  const header = {
    version: 1,
    algorithm: "AES-256-GCM",
    iv: encodeBase64Url(iv),
    pageId,
    buildId: encodeBase64Url(buildId),
  };
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  if (headerBytes.byteLength > MAX_HEADER_BYTES)
    throw new Error("Sealed page header is too large.");

  const prefix = concatBytes(MAGIC, encodeLength(headerBytes.byteLength), headerBytes);
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );
  const ciphertext = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: "AES-GCM", iv, tagLength: 128, additionalData: prefix },
      key,
      plaintext,
    ),
  );

  return concatBytes(prefix, ciphertext);
}

export async function decryptPageBytes(envelope, keyValue, expected = {}) {
  const { iv, additionalData, ciphertext } = parseEnvelope(envelope, expected);
  const keyBytes = decodeKey(keyValue);
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "AES-GCM" },
    false,
    ["decrypt"],
  );

  return new Uint8Array(
    await globalThis.crypto.subtle.decrypt(
      { name: "AES-GCM", iv, tagLength: 128, additionalData },
      key,
      ciphertext,
    ),
  );
}

function decodeKeyLikeIv(value) {
  const bytes = value instanceof Uint8Array ? value : decodeBase64Url(value);
  if (bytes.byteLength !== IV_LENGTH) throw new Error("Invalid sealed page IV.");
  return bytes;
}

function decodeBuildId(value) {
  const bytes = value instanceof Uint8Array ? value : decodeBase64Url(value);
  if (bytes.byteLength !== BUILD_ID_LENGTH) throw new Error("Invalid sealed page build ID.");
  return bytes;
}
