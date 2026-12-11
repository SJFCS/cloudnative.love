import { DocsLayout } from "@/layouts/spacious";
import { baseOptions } from "@/lib/layout.shared";
import { getDocsPageTree } from "@/lib/source";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <DocsLayout tree={getDocsPageTree("zh")} {...baseOptions("zh")}>
      {children}
    </DocsLayout>
  );
}
