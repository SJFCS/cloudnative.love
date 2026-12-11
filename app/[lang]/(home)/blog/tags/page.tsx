import type { Metadata } from "next";
import { BlogHeader, BlogTagCards, BlogTitle } from "@/components/blog";
import { getBlogAuthorRegistry } from "@/lib/authors-config";
import { getPosts, getTags } from "@/lib/blog";
import { i18n } from "@/lib/i18n";
import { blogSource } from "@/lib/source";

export function generateStaticParams() {
  return i18n.languages.map((lang) => ({ lang }));
}

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/blog/tags">): Promise<Metadata> {
  const { lang } = await params;

  return lang === "zh"
    ? { title: "博客标签", description: "按标签浏览博客文章。" }
    : { title: "Blog Tags", description: "Browse blog posts by tag." };
}

export default async function Page({ params }: PageProps<"/[lang]/blog/tags">) {
  const { lang } = await params;
  const tags = getTags(getPosts(blogSource.getPages(lang), getBlogAuthorRegistry()));
  const copy =
    lang === "zh"
      ? { title: "全部标签", empty: "还没有标签。" }
      : { title: "All Tags", empty: "No tags yet." };

  return (
    <div className="mx-auto flex w-full max-w-(--fd-layout-width) flex-col gap-4 px-4 py-12">
      <BlogHeader>
        <BlogTitle>{copy.title}</BlogTitle>
      </BlogHeader>
      {tags.length > 0 ? (
        <BlogTagCards tags={tags} />
      ) : (
        <p className="text-fd-muted-foreground">{copy.empty}</p>
      )}
    </div>
  );
}
