import type { Metadata } from "next";
import { ResumeEditor } from "@/components/resume/resume-editor";
import type { ResumeEditorFile } from "@/lib/resume-artifact";

export const metadata: Metadata = {
  title: "简历编辑器 · Dev",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ResumeEditPage({
  searchParams,
}: {
  searchParams: Promise<{ file?: string | string[] | undefined }>;
}) {
  const query = await searchParams;
  const requested = Array.isArray(query.file) ? query.file[0] : query.file;
  const initialFile: ResumeEditorFile = requested === "certificates" ? "certificates" : "resume";
  return <ResumeEditor initialFile={initialFile} />;
}
