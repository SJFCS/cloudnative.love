export interface ResumeArtifact {
  artifactId: string;
  buildId: string;
  ciphertextUrl: string;
}

export type ResumePdfKind = "original" | "card" | "a4";

export interface ResumePdfDocument {
  kind: ResumePdfKind;
  artifactId: string;
  buildId: string;
  contentType: "application/pdf";
  bytes: number;
  ciphertextUrl: string;
  ciphertextHash: string;
}

export interface ResumePdfArtifact {
  version: 1;
  resumeArtifactId: string;
  resumeBuildId: string;
  documents: ResumePdfDocument[];
}

export type ResumeEditorFile = "resume" | "certificates";

export function isResumeEditorFile(value: unknown): value is ResumeEditorFile {
  return value === "resume" || value === "certificates";
}
