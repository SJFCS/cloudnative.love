import { createRelativeLink } from "fumadocs-ui/mdx";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  BlogAuthors,
  BlogBackLink,
  BlogBody,
  BlogDate,
  BlogDescription,
  BlogHeader,
  BlogPage,
  BlogPinBadge,
  BlogPostNav,
  BlogTags,
  BlogTitle,
} from "@/components/blog";
import { GiscusComments } from "@/components/giscus";
import { createRelativeCard, getMDXComponents } from "@/components/mdx";
import { PageGitInfo } from "@/components/page-git-info";
import { ReadingStatsBadge } from "@/components/reading-stats";
import { getBlogAuthorRegistry } from "@/lib/authors-config";
import { findPost, getBlogUrl } from "@/lib/blog";
import { getBlogNavPosts, getRelatedPosts } from "@/lib/blog-navigation";
import { resolveArticleNavPlacement } from "@/lib/blog-navigation-shared";
import { getContentConfig } from "@/lib/content-config";
import { getGiscusDiscussionKey } from "@/lib/giscus";
import { readReadingStats } from "@/lib/reading-stats";
import { blogSource } from "@/lib/source";

export async function generateStaticParams() {
  return blogSource.generateParams().map(({ lang, slug }) => ({
    lang,
    slug: slug[0],
  }));
}

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/blog/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  const page = blogSource.getPage([slug], lang);
  if (!page) notFound();
  const publishedTime = page.data.date ? new Date(page.data.date).toISOString() : undefined;

  return {
    title: page.data.title,
    description: page.data.description,
    openGraph: {
      title: page.data.title,
      description: page.data.description,
      type: "article",
      publishedTime,
      images: page.data.image,
    },
  };
}

export default async function Page({ params }: PageProps<"/[lang]/blog/[slug]">) {
  const { lang, slug } = await params;
  const page = blogSource.getPage([slug], lang);
  if (!page) notFound();

  const { pageFooter, blog, giscus } = getContentConfig();
  const posts = await getBlogNavPosts(blogSource.getPages(lang), getBlogAuthorRegistry());
  const found = findPost(posts, page.url);
  if (!found) notFound();

  const { post, newer, older } = found;
  const { body: MDX, toc, _exports } = await page.data.load();
  const readingStats = readReadingStats(_exports.readingStats);
  const related = getRelatedPosts(posts, post.url, blog.articleNav.relatedLimit);
  const articleNav = resolveArticleNavPlacement(page.data.article_nav, blog.articleNav.placement);
  const backLabel = lang === "zh" ? "返回博客" : "Back to Blog";

  return (
    <BlogPage
      locale={lang}
      toc={page.data.hide_table_of_contents ? undefined : toc}
      posts={posts}
      related={related}
      currentUrl={post.url}
      articleNav={articleNav}
      articleNavDefaultTab={blog.articleNav.defaultTab}
    >
      <BlogHeader>
        <BlogBackLink href={getBlogUrl([], lang)}>{backLabel}</BlogBackLink>
        <div className="flex w-full items-start justify-between gap-3">
          <BlogTitle>{post.title}</BlogTitle>
          <BlogPinBadge pin={post.pin} locale={lang} className="mt-1 shrink-0" />
        </div>
        <BlogDescription>{post.description}</BlogDescription>
        <BlogAuthors authors={post.authors} />
        <BlogTags tags={post.tags} />
        {(post.date || readingStats) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-fd-muted-foreground">
            {post.date && <BlogDate date={post.date} />}
            {readingStats && <ReadingStatsBadge stats={readingStats} locale={lang} />}
          </div>
        )}
      </BlogHeader>
      <BlogBody>
        <MDX
          components={getMDXComponents({
            a: createRelativeLink(blogSource, page),
            Card: createRelativeCard(blogSource, page),
          })}
        />
      </BlogBody>
      {giscus.enabled && (giscus.pages === "blog" || giscus.pages === "all") && (
        <GiscusComments
          config={giscus}
          locale={lang}
          discussionKey={getGiscusDiscussionKey("blog", page.slugs)}
        />
      )}
      {pageFooter.gitInfo && <PageGitInfo absolutePath={page.absolutePath} locale={lang} />}
      <BlogPostNav newer={newer} older={older} />
    </BlogPage>
  );
}
