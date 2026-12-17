import { createHash, randomUUID } from "node:crypto";
import { chmod, readFile, realpath, rename, stat, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import {
  detectImageMime,
  imageMimeForExtension,
  MAX_IMAGE_BYTES,
  MAX_TOTAL_IMAGE_BYTES,
} from "@/lib/image-signature.mjs";
import type { ResumeArtifact, ResumeEditorFile } from "@/lib/resume-artifact";
import {
  collectResumeImages,
  collectResumeNextImages,
  isResumeImagePath,
  type ResumeDocumentData,
  type ResumeNextData,
} from "@/lib/resume-model.mjs";
import {
  collectResumeEnvVariableNames,
  tryParseResumeNextYaml,
  tryParseResumeYaml,
} from "@/lib/resume-source.mjs";

export const RESUME_SOURCE_RELATIVE = "content/resume.yaml";
export const RESUME_CERTIFICATES_SOURCE_RELATIVE = "content/certificates.yaml";
export const RESUME_IMAGES_RELATIVE = "content/assets/resume/images";

const RESUME_ARTIFACT_RELATIVE = ".sealed/resume-artifact.json";
const MAX_YAML_BYTES = 1024 * 1024;

let writeQueue: Promise<void> = Promise.resolve();

export interface ResumeEditorSnapshot {
  file: ResumeEditorFile;
  yaml: string;
  revision: string;
  artifact: ResumeArtifact | null;
  certificatesData: ResumeDocumentData | null;
  nextData: ResumeNextData | null;
  variables: Record<string, string>;
}

export type ResumeSaveResult =
  | {
      status: "ok";
      file: ResumeEditorFile;
      yaml: string;
      revision: string;
      artifact: ResumeArtifact | null;
      variables: Record<string, string>;
      summary: { sections: number; certificates: number; images: number };
    }
  | { status: "invalid"; errors: string[] }
  | { status: "conflict"; yaml: string; revision: string };

export async function getResumeEditorSnapshot(
  file: ResumeEditorFile = "resume",
): Promise<ResumeEditorSnapshot> {
  const sourcePath = getResumeSourcePath(file);
  const bytes = await readFile(sourcePath);
  const certificatesData = await readParsedResumeFile("certificates");
  const nextData = await readParsedResumeFile("resume");
  const variables = await readResumeEnvVariables();
  return {
    file,
    yaml: bytes.toString("utf8"),
    revision: sha256(bytes),
    artifact: await readPreparedResumeArtifact(),
    certificatesData,
    nextData,
    variables,
  };
}

export function saveResumeEditorSource(input: {
  file?: ResumeEditorFile;
  yaml: string;
  revision: string;
}): Promise<ResumeSaveResult> {
  const operation = writeQueue.then(() => writeResumeSource(input));
  writeQueue = operation.then(
    () => undefined,
    () => undefined,
  );
  return operation;
}

export async function readResumeAsset(requestedPath: string) {
  if (!isResumeImagePath(requestedPath)) return null;

  const projectRoot = resolve(process.cwd());
  const contentRoot = resolve(projectRoot, "content");
  const imageRoot = resolve(projectRoot, RESUME_IMAGES_RELATIVE);
  const imagePath = resolve(contentRoot, requestedPath);
  if (imagePath === imageRoot || !isInside(imageRoot, imagePath)) return null;

  try {
    const realRoot = await realpath(imageRoot);
    const realImage = await realpath(imagePath);
    if (realImage === realRoot || !isInside(realRoot, realImage)) return null;

    const fileStats = await stat(realImage);
    if (!fileStats.isFile() || fileStats.size > MAX_IMAGE_BYTES) return null;
    const bytes = await readFile(realImage);
    const mime = detectImageMime(bytes);
    if (!mime || mime !== imageMimeForExtension(realImage)) return null;
    return { bytes, mime };
  } catch {
    return null;
  }
}

async function writeResumeSource(input: {
  file?: ResumeEditorFile;
  yaml: string;
  revision: string;
}): Promise<ResumeSaveResult> {
  const file = input.file ?? "resume";
  const sourceRelative = getResumeSourceRelative(file);
  if (Buffer.byteLength(input.yaml, "utf8") > MAX_YAML_BYTES) {
    return {
      status: "invalid",
      errors: [`${sourceRelative}: file exceeds the ${MAX_YAML_BYTES} byte limit.`],
    };
  }

  const parsed =
    file === "resume"
      ? tryParseResumeNextYaml(input.yaml, sourceRelative, {
          env: process.env,
          strictEnv: false,
        })
      : tryParseResumeYaml(input.yaml, sourceRelative);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };

  const imageErrors = await validateResumeImages(
    file === "resume"
      ? collectResumeNextImages(parsed.data as ResumeNextData)
      : collectResumeImages(parsed.data as ResumeDocumentData),
  );
  if (imageErrors.length > 0) return { status: "invalid", errors: imageErrors };

  const filePath = getResumeSourcePath(file);
  const currentBytes = await readFile(filePath);
  const currentRevision = sha256(currentBytes);
  if (input.revision !== currentRevision) {
    return {
      status: "conflict",
      yaml: currentBytes.toString("utf8"),
      revision: currentRevision,
    };
  }

  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  const currentStats = await stat(filePath);
  const mode = currentStats.mode & 0o777;

  try {
    await writeFile(temporaryPath, input.yaml, { encoding: "utf8", mode });
    await chmod(temporaryPath, mode);
    await rename(temporaryPath, filePath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }

  const nextBytes = Buffer.from(input.yaml, "utf8");
  const summary =
    file === "resume"
      ? summarizeNextResume(parsed.data as ResumeNextData)
      : summarizeCertificatesData(parsed.data as ResumeDocumentData);
  return {
    status: "ok",
    file,
    yaml: input.yaml,
    revision: sha256(nextBytes),
    artifact: await readPreparedResumeArtifact(),
    variables:
      file === "resume" ? buildResumeVariables(input.yaml) : await readResumeEnvVariables(),
    summary,
  };
}

async function validateResumeImages(imagePaths: string[]) {
  const errors: string[] = [];
  const contentRoot = resolve(process.cwd(), "content");
  const imageRoot = resolve(process.cwd(), RESUME_IMAGES_RELATIVE);
  const seen = new Set<string>();
  let totalBytes = 0;

  for (const imagePath of imagePaths) {
    if (seen.has(imagePath)) continue;
    seen.add(imagePath);

    if (!isResumeImagePath(imagePath)) {
      errors.push(`图片路径无效：${imagePath}`);
      continue;
    }
    const absolutePath = resolve(contentRoot, imagePath);
    if (absolutePath === imageRoot || !isInside(imageRoot, absolutePath)) {
      errors.push(`图片必须位于 content/assets/resume/images/：${imagePath}`);
      continue;
    }

    try {
      const fileStats = await stat(absolutePath);
      if (!fileStats.isFile()) {
        errors.push(`图片不是文件：${imagePath}`);
        continue;
      }
      if (fileStats.size > MAX_IMAGE_BYTES) {
        errors.push(`图片超过 ${MAX_IMAGE_BYTES} 字节限制：${imagePath}`);
        continue;
      }
      totalBytes += fileStats.size;
      if (totalBytes > MAX_TOTAL_IMAGE_BYTES) {
        errors.push(`图片总大小超过 ${MAX_TOTAL_IMAGE_BYTES} 字节限制。`);
        break;
      }
      const bytes = await readFile(absolutePath);
      const detected = detectImageMime(bytes);
      const declared = imageMimeForExtension(imagePath);
      if (!detected || detected !== declared) {
        errors.push(`图片格式与扩展名不匹配：${imagePath}`);
      }
    } catch {
      errors.push(`找不到图片：${imagePath}`);
    }
  }

  return errors;
}

async function readPreparedResumeArtifact(): Promise<ResumeArtifact | null> {
  const artifactPath = resolve(process.cwd(), RESUME_ARTIFACT_RELATIVE);
  try {
    const parsed: unknown = JSON.parse(await readFile(artifactPath, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (
      typeof record.artifactId !== "string" ||
      typeof record.buildId !== "string" ||
      typeof record.ciphertextUrl !== "string"
    ) {
      return null;
    }
    return {
      artifactId: record.artifactId,
      buildId: record.buildId,
      ciphertextUrl: record.ciphertextUrl,
    };
  } catch {
    return null;
  }
}

function getResumeSourcePath(file: ResumeEditorFile) {
  return resolve(process.cwd(), getResumeSourceRelative(file));
}

function getResumeSourceRelative(file: ResumeEditorFile) {
  return file === "certificates" ? RESUME_CERTIFICATES_SOURCE_RELATIVE : RESUME_SOURCE_RELATIVE;
}

async function readParsedResumeFile(file: "certificates"): Promise<ResumeDocumentData | null>;
async function readParsedResumeFile(file: "resume"): Promise<ResumeNextData | null>;
async function readParsedResumeFile(
  file: ResumeEditorFile,
): Promise<ResumeDocumentData | ResumeNextData | null> {
  const filePath = getResumeSourcePath(file);
  let source: string;
  try {
    source = await readFile(filePath, "utf8");
  } catch {
    return null;
  }

  if (file === "resume") {
    const parsed = tryParseResumeNextYaml(source, RESUME_SOURCE_RELATIVE, {
      env: process.env,
      strictEnv: false,
    });
    return parsed.ok ? parsed.data : null;
  }

  const parsed = tryParseResumeYaml(source, RESUME_CERTIFICATES_SOURCE_RELATIVE);
  return parsed.ok ? parsed.data : null;
}

function summarizeCertificatesData(data: ResumeDocumentData) {
  return {
    sections: 0,
    certificates: data.certificates.length,
    images: new Set(collectResumeImages(data)).size,
  };
}

function summarizeNextResume(data: ResumeNextData) {
  return {
    sections: data.sections.length,
    certificates: 0,
    images: new Set(collectResumeNextImages(data)).size,
  };
}

async function readResumeEnvVariables() {
  try {
    return buildResumeVariables(await readFile(getResumeSourcePath("resume"), "utf8"));
  } catch {
    return {};
  }
}

function buildResumeVariables(source: string) {
  const variables: Record<string, string> = {};
  for (const name of collectResumeEnvVariableNames(source)) {
    const value = process.env[name];
    if (typeof value === "string") variables[name] = value;
  }
  return variables;
}

function sha256(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex");
}

function isInside(root: string, target: string) {
  const relativePath = relative(root, target);
  return (
    relativePath === "" ||
    (relativePath !== ".." && !relativePath.startsWith(`..${sep}`) && !isAbsolute(relativePath))
  );
}
