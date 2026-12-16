import { rm } from "node:fs/promises";
import { resolve } from "node:path";

export const RESUME_PDF_PUBLIC_DIRECTORY = "public/sealed-resume-pdf";
export const RESUME_PDF_PUBLIC_URL_PREFIX = "/sealed-resume-pdf";
export const RESUME_PDF_METADATA_FILE = ".sealed/resume-pdf-artifact.json";
export const RESUME_PDF_PUBLIC_METADATA_FILE = "public/resume-pdf-artifact.json";
export const RESUME_PDF_OUT_DIRECTORY = "sealed-resume-pdf";
export const RESUME_PDF_OUT_METADATA_FILE = "resume-pdf-artifact.json";
export const RESUME_PDF_KINDS = ["original", "card", "a4"];

export async function clearResumePdfArtifacts({ projectRoot, outDir }) {
  const root = resolve(projectRoot);
  await rm(resolve(root, RESUME_PDF_PUBLIC_DIRECTORY), { recursive: true, force: true });
  await rm(resolve(root, RESUME_PDF_METADATA_FILE), { force: true });
  await rm(resolve(root, RESUME_PDF_PUBLIC_METADATA_FILE), { force: true });
  if (outDir) {
    const outputDirectory = resolve(outDir);
    await rm(resolve(outputDirectory, RESUME_PDF_OUT_DIRECTORY), { recursive: true, force: true });
    await rm(resolve(outputDirectory, RESUME_PDF_OUT_METADATA_FILE), { force: true });
  }
}
