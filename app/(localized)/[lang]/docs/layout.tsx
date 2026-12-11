import { DocsLayout } from "@/layouts/spacious";
import { baseOptions } from "@/lib/layout.shared";
import { getDocsPageTree } from "@/lib/source";

export default async function Layout({
  params,
  children,
}: {
  params: Promise<{ lang: string }>;
  children: React.ReactNode;
}) {
  const { lang } = await params;

  return (
    <DocsLayout tree={getDocsPageTree(lang)} {...baseOptions(lang)}>
      {children}
    </DocsLayout>
  );
}
