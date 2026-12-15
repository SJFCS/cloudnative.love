export type ResumeMetadataIcon = "user" | "phone" | "mail" | "github" | "globe";
export type ResumeMetadataKey = "age" | "phone" | "email" | "github" | "blog";

export interface ResumeMetadataSource {
  age?: number;
  phone?: string;
  email?: string;
  github?: string;
  blog?: string;
}

export interface ResumeMetadataItem {
  key: ResumeMetadataKey;
  icon: ResumeMetadataIcon;
  label: string;
  href?: string;
}

export function normalizeResumeGithub(value: unknown): string | undefined;
export function normalizeResumeBlog(value: unknown): string | undefined;
export function buildResumeMetadataItems(metadata: ResumeMetadataSource): ResumeMetadataItem[];
