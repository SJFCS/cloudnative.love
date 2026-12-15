import type { ResumeIconifyAssets } from "./resume-icons.mjs";
import type { ResumeNextStyle } from "./resume-style.mjs";

export type ResumeImageMode = "path" | "dataUrl";

export interface ResumeProfileLink {
  icon: string;
  label: string;
  href: string;
}

export interface ResumeProfile {
  name: string;
  latin?: string;
  role: string;
  intro?: string;
  avatar?: string;
  avatarAlt?: string;
  focus?: string[];
  links?: ResumeProfileLink[];
}

export interface ResumeBullet {
  text?: string;
  label?: string;
  children?: ResumeBullet[];
}

export type ResumeBulletInput =
  | string
  | { text: string }
  | { label: string; children: ResumeBulletInput[] };

export interface ResumeNextMetadata {
  name: string;
  age?: number;
  phone?: string;
  email?: string;
  photo?: string;
  github?: string;
  blog?: string;
}

export interface ResumeNextEntry {
  title?: string;
  subtitle?: string;
  description?: string;
  date?: string;
  icon?: string;
  items?: ResumeBullet[];
  url?: string;
  image?: string;
}

export interface ResumeNextSection {
  title: string;
  description?: string;
  icon?: string;
  entries?: ResumeNextEntry[];
  items?: ResumeBullet[];
}

export interface ResumeNextClosing {
  text: string;
}

export interface ResumeNextData {
  metadata: ResumeNextMetadata;
  sections: ResumeNextSection[];
  closing?: ResumeNextClosing;
  style: ResumeNextStyle;
}

export interface ResumeCertificate {
  title: string;
  subtitle?: string;
  date?: string;
  image: string;
  url?: string;
}

export interface ResumeFooter {
  label?: string;
  email?: string;
  note?: string;
}

export interface ResumeDocumentData {
  profile: ResumeProfile;
  certificates: ResumeCertificate[];
  footer: ResumeFooter;
  next?: ResumeNextData;
}

export interface ResumePayload {
  version: 2;
  data: ResumeDocumentData;
  icons?: ResumeIconifyAssets;
}

export interface ResumeParsedPayload {
  data: ResumeDocumentData;
  icons: ResumeIconifyAssets;
}

export const RESUME_PAYLOAD_VERSION: 2;
export const MAX_RESUME_CERTIFICATES: number;

export class ResumeValidationError extends Error {
  issues: string[];
  constructor(issues: string[], sourceLabel?: string);
}

export function isResumeImagePath(value: unknown): value is string;
export function parseResumeData(
  value: unknown,
  options?: { imageMode?: ResumeImageMode; rootLabel?: string },
): ResumeDocumentData;
export function parseResumeNextData(
  value: unknown,
  options?: { imageMode?: ResumeImageMode; rootLabel?: string },
): ResumeNextData;
export function parseResumePayloadWithIcons(value: unknown): ResumeParsedPayload | null;
export function collectResumeImages(data: ResumeDocumentData): string[];
export function collectResumeIconReferences(data: ResumeDocumentData): string[];
export function mapResumeImages(
  data: ResumeDocumentData,
  mapper: (image: string) => string,
): ResumeDocumentData;
export function collectResumeNextImages(data: ResumeNextData): string[];
export function mapResumeNextImages(
  data: ResumeNextData,
  mapper: (image: string) => string,
): ResumeNextData;
