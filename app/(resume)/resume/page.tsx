import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ResumeExperience } from "@/components/resume/resume-experience";
import { getContentConfig } from "@/lib/content-config";
import type { ResumeArtifact } from "@/lib/resume-artifact";

export default function ResumePage() {
  const { encryption, resume, title: siteTitle } = getContentConfig().site;
  if (!encryption.enabled || !resume.enabled) return null;

  return <ResumeExperience artifact={readResumeArtifact()} siteTitle={siteTitle} />;
}

function readResumeArtifact(): ResumeArtifact {
  const artifactPath = resolve(process.cwd(), ".sealed/resume-artifact.json");
  let parsed: Partial<ResumeArtifact>;
  try {
    parsed = JSON.parse(readFileSync(artifactPath, "utf8")) as Partial<ResumeArtifact>;
  } catch {
    throw new Error(
      `Resume artifact metadata was not found at ${artifactPath}. Ensure content/certificates.yaml exists and run "pnpm sealed:prepare" first, or set site.resume.enabled: false in content/config.yaml.`,
    );
  }
  if (
    typeof parsed.artifactId !== "string" ||
    typeof parsed.buildId !== "string" ||
    typeof parsed.ciphertextUrl !== "string"
  ) {
    throw new Error(`Invalid resume artifact metadata at ${artifactPath}.`);
  }
  return {
    artifactId: parsed.artifactId,
    buildId: parsed.buildId,
    ciphertextUrl: parsed.ciphertextUrl,
  };
}
