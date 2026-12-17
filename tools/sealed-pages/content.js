import { createHash, createHmac } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, readdir, readFile, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parseDocument, parse as parseYaml } from "yaml";
import {
  detectImageMime,
  imageMimeForExtension,
  MAX_IMAGE_BYTES,
  MAX_TOTAL_IMAGE_BYTES,
} from "../../lib/image-signature.mjs";
import {
  RESUME_ICON_CACHE_RELATIVE,
  resolveResumeIconifyAssets,
} from "../../lib/resume-iconify.mjs";
import { isResumeIconifyIconName, MAX_RESUME_ICONIFY_ICONS } from "../../lib/resume-icons.mjs";
import {
  collectResumeIconReferences,
  mapResumeImages,
  parseResumeData,
  RESUME_PAYLOAD_VERSION,
} from "../../lib/resume-model.mjs";
import { parseResumeNextYaml, parseResumeYaml } from "../../lib/resume-source.mjs";
import { readSealedFeatures } from "./features.js";
import { assertPageId, encryptPageBytes, parseEnvelope } from "./format.js";
import { convertMarkdownDocument } from "./markdown.js";
import { createOrUpdateKey, loadKeyring } from "./node.js";
import { clearResumePdfArtifacts } from "./resume-artifacts.js";

export const STAGED_CONTENT_DIR = ".sealed/content";
export const STAGED_DOCS_DIR = ".sealed/content/docs";
export const STAGED_BLOG_DIR = ".sealed/content/blog";
export const SEALED_PUBLIC_DIR = "public/sealed-content";
export const SEALED_MANIFEST_FILE = ".sealed/manifest.json";
export const DEFAULT_KEYRING_FILE = ".sealed/keys.json";
export const RESUME_SOURCE_FILE = "content/resume.yaml";
export const RESUME_CERTIFICATES_SOURCE_FILE = "content/certificates.yaml";
export const RESUME_IMAGES_DIR = "content/assets/resume/images";
export const RESUME_ROUTE = "/resume/";
export const RESUME_ARTIFACT_FILE = ".sealed/resume-artifact.json";

const SUPPORTED_LANGUAGES = ["zh", "en"];
const DEFAULT_LANGUAGE = "zh";
const PAGE_EXTENSIONS = new Set([".md", ".mdx"]);
const MAX_PAYLOAD_BYTES = 120 * 1024 * 1024;
const ROOT_REFERENCE_SKIP = new Set(["app", "cache", "content", "node_modules", "out"]);
const CONTENT_REFERENCE_SKIP = new Set(["blog", "docs"]);
const COLLECTIONS = [
  {
    name: "docs",
    sourceDir: "content/docs",
    stagedDir: STAGED_DOCS_DIR,
    basePath: "/docs",
  },
  {
    name: "blog",
    sourceDir: "content/blog",
    stagedDir: STAGED_BLOG_DIR,
    basePath: "/blog",
  },
];

export async function prepareSealedContent(options = {}) {
  const projectRoot = resolve(options.projectRoot ?? process.cwd());
  const autoGenerateKeys = options.autoGenerateKeys === true;
  const { encryptionEnabled, resumeEnabled } = await readSealedFeatures(projectRoot);
  const keyringPath = resolve(
    projectRoot,
    options.keyringPath ?? process.env.SEALED_PAGES_KEYRING ?? DEFAULT_KEYRING_FILE,
  );
  const languages = options.languages ?? SUPPORTED_LANGUAGES;
  const defaultLanguage = options.defaultLanguage ?? DEFAULT_LANGUAGE;

  const entries = [];
  for (const collection of COLLECTIONS) {
    entries.push(
      ...(await scanCollection({
        projectRoot,
        collection,
        languages,
        defaultLanguage,
        encryptionEnabled,
      })),
    );
  }

  const resumeSource =
    encryptionEnabled && resumeEnabled
      ? await readResumeSource(projectRoot, {
          strictEnv: options.strictResumeEnv ?? !autoGenerateKeys,
        })
      : null;
  const pageEntries = entries.filter((entry) => entry.kind === "page");
  const entriesByPath = new Map(pageEntries.map((entry) => [entry.sourcePath, entry]));
  const encryptedEntries = encryptionEnabled
    ? pageEntries.filter((entry) => entry.frontmatter.encrypted !== undefined)
    : [];

  const keys = await resolveKeys({
    keyIds: [
      ...encryptedEntries.map((entry) => entry.frontmatter.encrypted.id),
      ...(resumeSource ? [resumeSource.keyId] : []),
    ],
    keyringPath,
    autoGenerateKeys,
  });

  const stagedFiles = new Map();
  const publicFiles = new Map();
  const manifestPages = [];

  for (const entry of entries) {
    if (entry.kind === "meta") {
      stagedFiles.set(entry.targetPath, entry.sourceBytes);
      continue;
    }

    if (entry.frontmatter.encrypted === undefined) {
      stagedFiles.set(entry.targetPath, entry.sourceBytes);
      continue;
    }

    const keyId = assertPageId(entry.frontmatter.encrypted.id);
    const key = keys.get(keyId);
    if (!key) throw new Error(`No key found for encrypted document "${keyId}".`);

    const artifactId = deriveArtifactId(
      keyId,
      entry.collection.name,
      relative(projectRoot, entry.sourcePath),
    );
    const imageContext = {
      projectRoot,
      publicRoot: resolve(projectRoot, "public"),
      cache: new Map(),
      totalBytes: 0,
    };
    const content = convertMarkdownDocument({
      body: entry.body,
      sourceLabel: relative(projectRoot, entry.sourcePath),
      resolveLink: (href) => resolveContentHref(entry, href, { projectRoot, entriesByPath }),
      resolveImage: (url) => readImageAsDataUrl(url, entry, imageContext),
    });

    const plaintext = new TextEncoder().encode(JSON.stringify(content));
    if (plaintext.byteLength > MAX_PAYLOAD_BYTES) {
      throw new Error(
        `Encrypted document "${relative(projectRoot, entry.sourcePath)}" exceeds the ${MAX_PAYLOAD_BYTES} byte payload limit.`,
      );
    }

    const envelope = await encryptPageBytes(plaintext, key, {
      pageId: artifactId,
      ...deriveDeterministicEncryption(plaintext, key, artifactId),
    });
    const parsed = parseEnvelope(envelope, { pageId: artifactId });
    const ciphertextHash = sha256(envelope);
    const ciphertextRelativePath = `sealed-content/v1/${artifactId}/${ciphertextHash}.bin`;
    const ciphertextUrl = `/${ciphertextRelativePath}`;

    publicFiles.set(resolve(projectRoot, "public", ciphertextRelativePath), envelope);
    stagedFiles.set(
      entry.targetPath,
      createStub(entry, {
        artifactId,
        buildId: parsed.header.buildId,
        ciphertextUrl,
        locale: entry.locale,
      }),
    );

    manifestPages.push({
      collection: entry.collection.name,
      source: relative(projectRoot, entry.sourcePath).split(sep).join("/"),
      route: entry.route,
      locale: entry.locale,
      keyId,
      artifactId,
      buildId: parsed.header.buildId,
      ciphertextUrl,
      ciphertextHash,
    });
  }

  let resumeArtifact;
  if (resumeSource) {
    const key = keys.get(resumeSource.keyId);
    if (!key) throw new Error(`No key found for encrypted document "${resumeSource.keyId}".`);

    const artifactId = deriveArtifactId(resumeSource.keyId, "resume", resumeSource.sourceRelative);
    const imageContext = {
      projectRoot,
      publicRoot: resolve(projectRoot, "public"),
      cache: new Map(),
      totalBytes: 0,
    };
    const resolvedData = mapResumeImages(resumeSource.data, (imagePath) =>
      readResumeImageAsDataUrl(imagePath, { projectRoot, context: imageContext }),
    );
    const validatedData = parseResumeData(resolvedData, { imageMode: "dataUrl" });
    const iconReferences =
      collectResumeIconReferences(validatedData).filter(isResumeIconifyIconName);
    if (iconReferences.length > MAX_RESUME_ICONIFY_ICONS) {
      throw new Error(`Resume references more than ${MAX_RESUME_ICONIFY_ICONS} Iconify icons.`);
    }
    const iconAssets =
      iconReferences.length > 0
        ? await resolveResumeIconifyAssets(iconReferences, {
            cachePath:
              options.iconCachePath === undefined
                ? resolve(projectRoot, RESUME_ICON_CACHE_RELATIVE)
                : options.iconCachePath,
            fetch: options.fetch,
            signal: options.signal,
          })
        : {};
    const plaintext = new TextEncoder().encode(
      JSON.stringify({
        version: RESUME_PAYLOAD_VERSION,
        data: validatedData,
        ...(Object.keys(iconAssets).length > 0 ? { icons: iconAssets } : {}),
      }),
    );
    if (plaintext.byteLength > MAX_PAYLOAD_BYTES) {
      throw new Error(
        `Encrypted document "${RESUME_CERTIFICATES_SOURCE_FILE}" exceeds the ${MAX_PAYLOAD_BYTES} byte payload limit.`,
      );
    }

    const envelope = await encryptPageBytes(plaintext, key, {
      pageId: artifactId,
      ...deriveDeterministicEncryption(plaintext, key, artifactId),
    });
    const parsed = parseEnvelope(envelope, { pageId: artifactId });
    const ciphertextHash = sha256(envelope);
    const ciphertextRelativePath = `sealed-content/v1/${artifactId}/${ciphertextHash}.bin`;
    const ciphertextUrl = `/${ciphertextRelativePath}`;

    publicFiles.set(resolve(projectRoot, "public", ciphertextRelativePath), envelope);
    resumeArtifact = {
      collection: "resume",
      source: resumeSource.sourceRelative,
      route: RESUME_ROUTE,
      locale: "zh",
      keyId: resumeSource.keyId,
      artifactId,
      buildId: parsed.header.buildId,
      ciphertextUrl,
      ciphertextHash,
    };
    manifestPages.push(resumeArtifact);
  }

  const stagingRoot = resolve(projectRoot, STAGED_CONTENT_DIR);
  const publicRoot = resolve(projectRoot, SEALED_PUBLIC_DIR);

  await syncDirectory(stagingRoot, stagedFiles, { preserveRoot: true });
  await syncDirectory(publicRoot, publicFiles);
  await syncStagingReferences(projectRoot);

  const manifestPath = resolve(projectRoot, SEALED_MANIFEST_FILE);
  const manifest = {
    version: 1,
    pages: manifestPages.sort((left, right) =>
      `${left.route}:${left.artifactId}`.localeCompare(`${right.route}:${right.artifactId}`),
    ),
  };
  await writeIfChanged(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  const resumeArtifactPath = resolve(projectRoot, RESUME_ARTIFACT_FILE);
  if (resumeArtifact) {
    await writeIfChanged(
      resumeArtifactPath,
      `${JSON.stringify({ version: 1, ...resumeArtifact }, null, 2)}\n`,
    );
  } else {
    await rm(resumeArtifactPath, { force: true });
  }
  if (!encryptionEnabled || !resumeEnabled) {
    await clearResumePdfArtifacts({ projectRoot });
  }

  return {
    keyringPath,
    manifestPath,
    pages: manifest.pages,
    stagedRoot: stagingRoot,
    publicRoot,
  };
}

async function resolveKeys({ keyIds, keyringPath, autoGenerateKeys }) {
  if (keyIds.length === 0) return new Map();

  let keys = new Map();
  if (existsSync(keyringPath)) {
    keys = await loadKeyring(keyringPath);
  }

  const missing = [...new Set(keyIds.filter((keyId) => !keys.has(keyId)))];

  if (missing.length > 0 && autoGenerateKeys) {
    for (const keyId of missing) {
      await createOrUpdateKey(keyringPath, keyId);
    }
    keys = await loadKeyring(keyringPath);
  }

  const remaining = missing.filter((keyId) => !keys.has(keyId));
  if (remaining.length > 0) {
    throw new Error(
      `Missing sealed-page key(s) for: ${remaining.join(", ")}. Run "pnpm sealed:key -- --page <id>" or provide a keyring through SEALED_PAGES_KEYRING.`,
    );
  }

  return keys;
}

async function readResumeSource(projectRoot, options = {}) {
  const certificatesPath = resolve(projectRoot, RESUME_CERTIFICATES_SOURCE_FILE);
  if (!existsSync(certificatesPath)) return null;

  const certificatesBytes = await readFile(certificatesPath);
  let certificatesText;
  try {
    certificatesText = new TextDecoder("utf-8", { fatal: true }).decode(certificatesBytes);
  } catch {
    throw new Error(`${RESUME_CERTIFICATES_SOURCE_FILE} must be valid UTF-8.`);
  }
  const parsed = parseResumeYaml(certificatesText, RESUME_CERTIFICATES_SOURCE_FILE);
  const resumePath = resolve(projectRoot, RESUME_SOURCE_FILE);
  let next;
  if (existsSync(resumePath)) {
    const nextBytes = await readFile(resumePath);
    let nextText;
    try {
      nextText = new TextDecoder("utf-8", { fatal: true }).decode(nextBytes);
    } catch {
      throw new Error(`${RESUME_SOURCE_FILE} must be valid UTF-8.`);
    }
    next = parseResumeNextYaml(nextText, RESUME_SOURCE_FILE, {
      env: process.env,
      strictEnv: options.strictEnv === true,
    });
  }
  return {
    sourcePath: certificatesPath,
    sourceRelative: RESUME_CERTIFICATES_SOURCE_FILE,
    keyId: parsed.encrypted.id,
    data: next ? { ...parsed.data, next } : parsed.data,
  };
}

async function scanCollection({
  projectRoot,
  collection,
  languages,
  defaultLanguage,
  encryptionEnabled,
}) {
  const sourceRoot = resolve(projectRoot, collection.sourceDir);
  const stagedRoot = resolve(projectRoot, collection.stagedDir);
  if (!existsSync(sourceRoot)) return [];

  const files = await collectFiles(sourceRoot);
  const entries = [];

  for (const sourcePath of files) {
    const relativePath = relative(sourceRoot, sourcePath);
    const extension = extname(sourcePath).toLowerCase();

    if (extension === ".json") {
      const name = sourcePath.slice(sourcePath.lastIndexOf(sep) + 1);
      if (!/^meta(?:\.[A-Za-z0-9-]+)?\.json$/.test(name)) continue;
      const sourceBytes = await readFile(sourcePath);
      entries.push({
        kind: "meta",
        collection,
        sourcePath,
        sourceBytes,
        targetPath: resolve(stagedRoot, relativePath),
      });
      continue;
    }

    if (!PAGE_EXTENSIONS.has(extension)) continue;

    let sourceBytes = await readFile(sourcePath);
    let sourceText;
    try {
      sourceText = new TextDecoder("utf-8", { fatal: true }).decode(sourceBytes);
    } catch {
      throw new Error(`${relative(projectRoot, sourcePath)} must be valid UTF-8.`);
    }
    const parsed = parseContentDocument(sourceText, relative(projectRoot, sourcePath), {
      validateEncrypted: encryptionEnabled,
    });
    const stagedEncrypted = encryptionEnabled && parsed.frontmatter.encrypted !== undefined;
    if (!encryptionEnabled && parsed.frontmatter.encrypted !== undefined) {
      const frontmatterBlock = stripEncryptedFrontmatter(parsed.frontmatterBlock);
      sourceBytes = Buffer.from(`${frontmatterBlock}\n${parsed.body}`);
      delete parsed.frontmatter.encrypted;
    }
    const fileParts = parsePageFilename(relativePath, languages, defaultLanguage);
    const route = buildPageRoute({
      collection,
      fileParts,
      frontmatter: parsed.frontmatter,
      sourceLabel: relative(projectRoot, sourcePath),
      defaultLanguage,
    });
    const targetRelativePath = stagedEncrypted
      ? replacePageExtension(relativePath, ".mdx")
      : relativePath;

    entries.push({
      kind: "page",
      collection,
      sourcePath: resolve(sourcePath),
      sourceBytes,
      targetPath: resolve(stagedRoot, targetRelativePath),
      frontmatter: parsed.frontmatter,
      frontmatterBlock: parsed.frontmatterBlock,
      body: parsed.body,
      locale: fileParts.locale,
      route,
      fileParts,
    });
  }

  return entries;
}

function parsePageFilename(relativePath, languages, defaultLanguage) {
  const extension = extname(relativePath).toLowerCase();
  const withoutExtension = relativePath.slice(0, -extension.length);
  const directory = dirname(relativePath);
  const fileName = withoutExtension.slice(withoutExtension.lastIndexOf(sep) + 1);
  const baseDirectory = directory === "." ? "" : directory;

  let locale = defaultLanguage;
  let logicalBase = fileName;
  const candidates = languages
    .filter((language) => language !== defaultLanguage)
    .sort((left, right) => right.length - left.length);
  for (const language of candidates) {
    if (logicalBase.endsWith(`.${language}`)) {
      locale = language;
      logicalBase = logicalBase.slice(0, -(language.length + 1));
      break;
    }
  }

  return {
    extension,
    directory: baseDirectory,
    logicalBase,
    locale,
  };
}

function buildPageRoute({ collection, fileParts, frontmatter, sourceLabel, defaultLanguage }) {
  let slugSegments;
  if (frontmatter.slug !== undefined) {
    if (typeof frontmatter.slug !== "string" || !frontmatter.slug.trim()) {
      throw new Error(`${sourceLabel}: slug must be a non-empty string.`);
    }
    const normalized = frontmatter.slug.trim().replace(/^\/+|\/+$/g, "");
    if (!normalized) throw new Error(`${sourceLabel}: slug must contain at least one segment.`);
    slugSegments = normalized.split("/");
    for (const segment of slugSegments) {
      if (
        !segment ||
        segment === "." ||
        segment === ".." ||
        /[?#\\]/.test(segment) ||
        /\.(?:md|mdx)$/i.test(segment)
      ) {
        throw new Error(`${sourceLabel}: invalid slug "${frontmatter.slug}".`);
      }
    }
  } else {
    slugSegments = [
      ...(fileParts.directory ? fileParts.directory.split(sep) : []),
      fileParts.logicalBase,
    ];
    if (collection.name === "docs" && slugSegments.at(-1)?.toLowerCase() === "readme") {
      slugSegments.pop();
    }
  }

  if (collection.name === "blog" && slugSegments.length !== 1) {
    throw new Error(`${sourceLabel}: blog slugs must contain exactly one segment.`);
  }

  const localePrefix =
    fileParts.locale === defaultLanguage ? "" : `/${encodeURIComponent(fileParts.locale)}`;
  const encodedSegments = slugSegments.map((segment) => encodeURI(segment)).join("/");
  return `${localePrefix}${collection.basePath}${encodedSegments ? `/${encodedSegments}` : ""}/`;
}

function parseContentDocument(source, sourceLabel, options = {}) {
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)(?:\r?\n|$)/);
  if (!match) {
    if (text.startsWith("---")) {
      throw new Error(`${sourceLabel}: unterminated YAML frontmatter.`);
    }
    return { frontmatter: {}, frontmatterBlock: undefined, body: text };
  }

  let parsed;
  try {
    parsed = parseYaml(match[1]) ?? {};
  } catch (error) {
    throw new Error(`${sourceLabel}: invalid YAML frontmatter: ${error.message}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${sourceLabel}: frontmatter must be a YAML mapping.`);
  }

  const frontmatter = parsed;
  if (options.validateEncrypted !== false && frontmatter.encrypted !== undefined) {
    const encrypted = frontmatter.encrypted;
    if (!encrypted || typeof encrypted !== "object" || Array.isArray(encrypted)) {
      throw new Error(`${sourceLabel}: encrypted metadata must be a mapping with an id.`);
    }
    const extraKeys = Object.keys(encrypted).filter((key) => key !== "id");
    if (extraKeys.length > 0) {
      throw new Error(
        `${sourceLabel}: encrypted only accepts an id in source frontmatter (found: ${extraKeys.join(", ")}).`,
      );
    }
    try {
      assertPageId(encrypted.id);
    } catch (error) {
      throw new Error(`${sourceLabel}: ${error.message}`);
    }
    if (
      typeof frontmatter.description !== "string" ||
      frontmatter.description.trim().length === 0
    ) {
      throw new Error(
        `${sourceLabel}: encrypted documents need an explicit non-empty description for public metadata.`,
      );
    }
    if (frontmatter.description.trim().toLowerCase() === "auto") {
      throw new Error(
        `${sourceLabel}: encrypted documents need an explicit description; "auto" would derive public metadata from encrypted content.`,
      );
    }
  }

  return {
    frontmatter,
    frontmatterBlock: match[0].trimEnd(),
    body: text.slice(match[0].length),
  };
}

function createStub(entry, { artifactId, buildId, ciphertextUrl, locale }) {
  const body = `<EncryptedDocument artifactId="${escapeJsxAttribute(artifactId)}" buildId="${escapeJsxAttribute(buildId)}" source="${escapeJsxAttribute(ciphertextUrl)}" locale="${escapeJsxAttribute(locale)}" />\n`;
  return `${entry.frontmatterBlock}\n\n${body}`;
}

function stripEncryptedFrontmatter(frontmatterBlock) {
  const match = /^---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)$/.exec(frontmatterBlock);
  if (!match) return frontmatterBlock;
  const document = parseDocument(match[1]);
  document.delete("encrypted");
  const content = document.toString({ lineWidth: 0 }).trimEnd() || "{}";
  return `---\n${content}\n---`;
}

function escapeJsxAttribute(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function deriveArtifactId(keyId, collectionName, sourcePath) {
  const digest = createHash("sha256")
    .update(`${collectionName}:${sourcePath.split(sep).join("/")}`)
    .digest("hex")
    .slice(0, 16);
  const prefix = keyId.slice(0, 63 - digest.length - 1).replace(/-+$/g, "") || "page";
  return `${prefix}-${digest}`;
}

function resolveContentHref(entry, href, { projectRoot, entriesByPath }) {
  if (
    href.startsWith("#") ||
    href.startsWith("/") ||
    href.startsWith("?") ||
    /^[A-Za-z][A-Za-z0-9+.-]*:/.test(href)
  ) {
    return href;
  }

  const [pathname, suffix] = splitHref(href);
  let decoded;
  try {
    decoded = decodeURI(pathname);
  } catch {
    throw new Error("malformed URL encoding");
  }
  if (!pathname.startsWith("./") && !pathname.startsWith("../")) {
    return href;
  }

  const targetPath = resolve(dirname(entry.sourcePath), decoded);
  const extension = extname(targetPath).toLowerCase();

  if (PAGE_EXTENSIONS.has(extension)) {
    const target = findLocalizedTarget(targetPath, entry.locale, entriesByPath);
    if (!target) {
      throw new Error("it does not point to a known content page");
    }
    return `${target.route}${suffix}`;
  }

  const publicRoot = resolve(projectRoot, "public");
  if (isInside(publicRoot, targetPath) && existsSync(targetPath)) {
    const assetPath = relative(publicRoot, targetPath).split(sep).map(encodeURI).join("/");
    return `/${assetPath}${suffix}`;
  }

  throw new Error("it is not a content page or a public asset");
}

function findLocalizedTarget(targetPath, currentLocale, entriesByPath) {
  const extension = extname(targetPath);
  const withoutExtension = targetPath.slice(0, -extension.length);
  const candidates = [];

  if (currentLocale !== DEFAULT_LANGUAGE) {
    candidates.push(`${withoutExtension}.${currentLocale}${extension}`);
    candidates.push(`${withoutExtension}.${currentLocale}.mdx`);
    candidates.push(`${withoutExtension}.${currentLocale}.md`);
  }
  candidates.push(targetPath);
  if (!withoutExtension.endsWith(`.${DEFAULT_LANGUAGE}`)) {
    candidates.push(`${withoutExtension}.mdx`, `${withoutExtension}.md`);
  }

  for (const candidate of candidates) {
    const found = entriesByPath.get(resolve(candidate));
    if (found) return found;
  }
  return undefined;
}

function readImageAsDataUrl(rawUrl, entry, context) {
  const value = rawUrl.trim();
  const dataMatch = /^data:(image\/(?:png|jpeg|gif|webp|avif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    value,
  );
  if (dataMatch) {
    const bytes = Buffer.from(dataMatch[2].replace(/\s+/g, ""), "base64");
    if (bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new Error(`image exceeds the ${MAX_IMAGE_BYTES} byte limit`);
    }
    const mime = detectImageMime(bytes);
    if (mime !== dataMatch[1].toLowerCase()) {
      throw new Error("image data does not match its declared MIME type");
    }
    return `data:${mime};base64,${bytes.toString("base64")}`;
  }

  if (/^(?:https?:)?\/\//i.test(value)) {
    throw new Error("remote images are not supported; use a local raster image");
  }

  const [pathname] = splitHref(value);
  let decoded;
  try {
    decoded = decodeURI(pathname);
  } catch {
    throw new Error("malformed image URL");
  }

  const imagePath = decoded.startsWith("/")
    ? resolve(context.publicRoot, decoded.replace(/^\/+/, ""))
    : resolve(dirname(entry.sourcePath), decoded);
  const allowedRoots = [context.projectRoot, context.publicRoot];
  if (!allowedRoots.some((root) => isInside(root, imagePath))) {
    throw new Error("image path is outside the project");
  }

  return readLocalImageFileAsDataUrl(imagePath, context);
}

function readResumeImageAsDataUrl(relativePath, { projectRoot, context }) {
  const imageRoot = resolve(projectRoot, RESUME_IMAGES_DIR);
  const imagePath = resolve(projectRoot, "content", relativePath);
  if (imagePath === imageRoot || !isInside(imageRoot, imagePath)) {
    throw new Error(`Resume image "${relativePath}" must be inside ${RESUME_IMAGES_DIR}.`);
  }
  return readLocalImageFileAsDataUrl(imagePath, context, {
    label: `Resume image "${relativePath}"`,
  });
}

function readLocalImageFileAsDataUrl(imagePath, context, { label = "image" } = {}) {
  const cached = context.cache.get(imagePath);
  if (cached) return cached;

  const declaredMime = imageMimeForExtension(imagePath);
  if (!declaredMime) {
    throw new Error("only PNG, JPEG, GIF, WebP, and AVIF images can be embedded");
  }
  if (!existsSync(imagePath)) {
    throw new Error("image file does not exist");
  }

  const stats = statSync(imagePath);
  if (!stats.isFile()) throw new Error("image path is not a file");
  if (stats.size > MAX_IMAGE_BYTES) {
    throw new Error(`image exceeds the ${MAX_IMAGE_BYTES} byte limit`);
  }
  if (context.totalBytes + stats.size > MAX_TOTAL_IMAGE_BYTES) {
    throw new Error(`embedded images exceed the ${MAX_TOTAL_IMAGE_BYTES} byte total limit`);
  }

  const bytes = readFileSync(imagePath);
  const mime = detectImageMime(bytes);
  if (!mime || mime !== declaredMime) {
    throw new Error(`${label} signature does not match its file extension`);
  }

  context.totalBytes += bytes.byteLength;
  const dataUrl = `data:${mime};base64,${bytes.toString("base64")}`;
  context.cache.set(imagePath, dataUrl);
  return dataUrl;
}

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collectFiles(path)));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

async function syncDirectory(root, expectedFiles, { preserveRoot = false } = {}) {
  const existingFiles = existsSync(root) ? await collectFiles(root) : [];
  const expectedAbsolute = new Set(expectedFiles.keys());

  for (const file of existingFiles) {
    if (!expectedAbsolute.has(resolve(file))) {
      await rm(file, { force: true });
    }
  }

  for (const [file, content] of expectedFiles) {
    await writeIfChanged(file, content);
  }

  await removeEmptyDirectories(root, { preserveRoot });
}

async function syncStagingReferences(projectRoot) {
  const sealedRoot = resolve(projectRoot, ".sealed");
  const stagingRoot = resolve(projectRoot, STAGED_CONTENT_DIR);
  const rootEntries = (await readdir(projectRoot, { withFileTypes: true })).filter(
    (entry) =>
      !entry.name.startsWith(".") &&
      !ROOT_REFERENCE_SKIP.has(entry.name) &&
      !["keys.json", "manifest.json"].includes(entry.name),
  );
  await syncReferenceLinks(sealedRoot, projectRoot, rootEntries, new Set(["content"]));

  const contentRoot = resolve(projectRoot, "content");
  const contentEntries = existsSync(contentRoot)
    ? (await readdir(contentRoot, { withFileTypes: true })).filter(
        (entry) => !entry.name.startsWith(".") && !CONTENT_REFERENCE_SKIP.has(entry.name),
      )
    : [];
  await syncReferenceLinks(stagingRoot, contentRoot, contentEntries, CONTENT_REFERENCE_SKIP);
}

async function syncReferenceLinks(linkDirectory, sourceDirectory, sourceEntries, preservedNames) {
  await mkdir(linkDirectory, { recursive: true });
  const expected = new Map(
    sourceEntries.map((entry) => [
      resolve(linkDirectory, entry.name),
      {
        target: relative(linkDirectory, resolve(sourceDirectory, entry.name)),
        directory: entry.isDirectory(),
      },
    ]),
  );

  for (const entry of await readdir(linkDirectory, { withFileTypes: true })) {
    if (preservedNames.has(entry.name) || !entry.isSymbolicLink()) continue;
    if (!expected.has(resolve(linkDirectory, entry.name))) {
      await rm(resolve(linkDirectory, entry.name), { force: true });
    }
  }

  for (const [path, link] of expected) {
    let currentTarget;
    try {
      currentTarget = await readlink(path);
    } catch {
      currentTarget = undefined;
    }
    if (currentTarget === link.target) continue;
    if (currentTarget !== undefined || existsSync(path)) {
      await rm(path, { recursive: true, force: true });
    }
    await symlink(
      link.target,
      path,
      process.platform === "win32" && link.directory ? "junction" : undefined,
    );
  }
}

async function removeEmptyDirectories(root, { preserveRoot = false } = {}) {
  if (!existsSync(root)) return;
  const children = await readdir(root, { withFileTypes: true });
  for (const child of children) {
    if (child.isDirectory()) {
      await removeEmptyDirectories(join(root, child.name), { preserveRoot: false });
    }
  }
  const remaining = await readdir(root);
  if (remaining.length === 0 && !preserveRoot) {
    await rm(root, { recursive: true, force: true });
  }
}

async function writeIfChanged(path, content) {
  const next = typeof content === "string" ? Buffer.from(content) : Buffer.from(content);
  try {
    const current = await readFile(path);
    if (current.equals(next)) return false;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, next);
  return true;
}

function splitHref(href) {
  const index = href.search(/[?#]/);
  return index === -1 ? [href, ""] : [href.slice(0, index), href.slice(index)];
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function deriveDeterministicEncryption(plaintext, key, artifactId) {
  const digest = createHmac("sha256", key)
    .update("cloudnative-sealed-page-v1\0")
    .update(artifactId)
    .update("\0")
    .update(plaintext)
    .digest();

  return {
    iv: new Uint8Array(digest.subarray(0, 12)),
    buildId: new Uint8Array(digest.subarray(12, 28)),
  };
}

function replacePageExtension(relativePath, extension) {
  const currentExtension = extname(relativePath);
  return `${relativePath.slice(0, -currentExtension.length)}${extension}`;
}

function isInside(root, path) {
  const relativePath = relative(root, path);
  return (
    relativePath === "" ||
    (relativePath !== ".." && !relativePath.startsWith(`..${sep}`) && !isAbsolute(relativePath))
  );
}
