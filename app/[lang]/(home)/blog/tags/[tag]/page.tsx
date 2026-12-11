import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlogCards, BlogHeader, BlogTitle } from "@/components/blog";
import { getBlogAuthorRegistry } from "@/lib/authors-config";
import { getPosts, getTagPosts, getTags } from "@/lib/blog";
import { i18n } from "@/lib/i18n";
import { blogSource } from "@/lib/source";

export function generateStaticParams() {
  return i18n.languages.flatMap((lang) =>
    getTags(getPosts(blogSource.getPages(lang), getBlogAuthorRegistry())).map((tag) => ({
      lang,
      tag: tag.slug,
    })),
  );
}

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/blog/tags/[tag]">): Promise<Metadata> {
  const { lang, tag } = await params;
  const result = getTagPosts(getPosts(blogSource.getPages(lang), getBlogAuthorRegistry()), tag);
  if (!result) notFound();

  return {
    title: `${result.tag.name} · ${lang === "zh" ? "博客" : "Blog"}`,
    description:
      lang === "zh"
        ? `标签「${result.tag.name}」下的博客文章。`
        : `Blog posts tagged "${result.tag.name}".`,
  };
}

export default async function Page({ params }: PageProps<"/[lang]/blog/tags/[tag]">) {
  const { lang, tag } = await params;
  const result = getTagPosts(getPosts(blogSource.getPages(lang), getBlogAuthorRegistry()), tag);
  if (!result) notFound();

  return (
    <div className="mx-auto flex w-full max-w-(--fd-layout-width) flex-col gap-4 px-4 py-12">
      <BlogHeader>
        <BlogTitle>{result.tag.name}</BlogTitle>
      </BlogHeader>
      <BlogCards posts={result.posts} />
    </div>
  );
}
