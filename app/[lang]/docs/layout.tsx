import { DocsLayout } from "@/layouts/spacious";
import { baseOptions } from "@/lib/layout.shared";
import { getDocsPageTree } from "@/lib/source";

export default async function Layout({ params, children }: LayoutProps<"/[lang]/docs">) {
  const { lang } = await params;
  const tree = getDocsPageTree(lang);

  return (
    <DocsLayout tree={tree} {...baseOptions(lang)}>
      {children}
    </DocsLayout>
  );
}
