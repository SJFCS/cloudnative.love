import Link from "fumadocs-core/link";
import type { Metadata } from "next";
import { BlogCards, BlogDescription, BlogHeader, BlogTitle } from "@/components/blog";
import { getBlogAuthorRegistry } from "@/lib/authors-config";
import { getBlogUrl, getPosts } from "@/lib/blog";
import { i18n } from "@/lib/i18n";
import { blogSource } from "@/lib/source";

export function generateStaticParams() {
  return i18n.languages.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/blog">): Promise<Metadata> {
  const { lang } = await params;

  return lang === "zh"
    ? {
        title: "博客",
        description: "记录云原生实践、工具链与学习笔记。",
      }
    : {
        title: "Blog",
        description: "Notes on cloud native practices, tooling, and learning.",
      };
}

export default async function Page({ params }: PageProps<"/[lang]/blog">) {
  const { lang } = await params;
  const posts = getPosts(blogSource.getPages(lang), getBlogAuthorRegistry());
  const copy =
    lang === "zh"
      ? {
          title: "博客",
          description: "记录云原生实践、工具链与学习笔记。",
          tags: "查看全部标签",
          empty: "还没有文章，稍后再来看看。",
        }
      : {
          title: "Blog",
          description: "Notes on cloud native practices, tooling, and learning.",
          tags: "Browse all tags",
          empty: "No posts yet. Check back soon.",
        };

  return (
    <div className="mx-auto flex w-full max-w-(--fd-layout-width) flex-col gap-6 px-4 py-12">
      <BlogHeader>
        <BlogTitle>{copy.title}</BlogTitle>
        <BlogDescription>{copy.description}</BlogDescription>
        <Link
          href={getBlogUrl(["tags"], lang)}
          className="text-sm font-medium text-fd-primary hover:underline"
        >
          {copy.tags}
        </Link>
      </BlogHeader>
      {posts.length > 0 ? (
        <BlogCards posts={posts} />
      ) : (
        <p className="text-fd-muted-foreground">{copy.empty}</p>
      )}
    </div>
  );
}
