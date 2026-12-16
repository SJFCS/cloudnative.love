import Link from "fumadocs-core/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarkdownCopyButton, ViewOptionsPopover } from "@/components/ai/page-actions";
import {
  BlogAuthorAvatar,
  BlogAuthors,
  BlogBody,
  BlogDate,
  BlogDescription,
  BlogHeader,
  BlogPage,
  BlogPinBadge,
  BlogPostNav,
  BlogTagCards,
  BlogTags,
  BlogTitle,
} from "@/components/blog";
import type { BlogNavigationPost } from "@/components/blog/layout-state";
import { BlogLayoutSwitch } from "@/components/blog/layout-switch";
import { BlogMobileToc } from "@/components/blog/mobile-toc";
import { BlogPanel } from "@/components/blog/panel";
import {
  BlogDetailExperience,
  BlogListExperience,
  BlogPostList,
} from "@/components/blog/post-list";
import {
  BlogBackToIndexLink,
  BlogBodyReveal,
  BlogDetailMeta,
  BlogSharedText,
} from "@/components/blog/transitions";
import { DynamicTOCProvider } from "@/components/dynamic-toc";
import {
  EncryptedDocumentChrome,
  EncryptedDocumentProvider,
} from "@/components/encrypted-document-chrome";
import { GiscusComments } from "@/components/giscus";
import {
  createRelativeCard,
  createRelativeImage,
  createRelativeLink,
  getMDXComponents,
} from "@/components/mdx";
import { PageGitInfo } from "@/components/page-git-info";
import { ReadingStatsBadge } from "@/components/reading-stats";
import { SitePage } from "@/components/site-page";
import { TOCProvider } from "@/components/toc";
import { getBlogAuthorRegistry } from "@/lib/authors-config";
import { type BlogPost, findPost, getBlogUrl, getPosts, getTagPosts, getTags } from "@/lib/blog";
import { getBlogListCopy } from "@/lib/blog-copy";
import { withBlogFeedLinks } from "@/lib/blog-feed";
import { type BlogNavPost, getBlogNavPostsCached, getRelatedPosts } from "@/lib/blog-navigation";
import { type ArticleNavPlacement, resolveArticleNavPlacement } from "@/lib/blog-navigation-shared";
import { getContentConfig } from "@/lib/content-config";
import { getGiscusDiscussionKey } from "@/lib/giscus";
import { getGitHubFileUrl } from "@/lib/github";
import { i18n } from "@/lib/i18n";
import { readReadingStats } from "@/lib/reading-stats";
import { createPageMetadata, type LanguagePaths } from "@/lib/seo";
import { getBlogPostImageUrl } from "@/lib/shared";
import { blogSource } from "@/lib/source";

function getBlogRouteLanguagePaths(parts: string[]) {
  return Object.fromEntries(
    i18n.languages.map((lang) => [lang, getBlogUrl(parts, lang)]),
  ) satisfies LanguagePaths;
}

function getBlogPostLanguagePaths(slug: string) {
  return Object.fromEntries(
    i18n.languages.flatMap((lang) => {
      const page = blogSource.getPage([slug], lang);
      return page ? [[lang, page.url]] : [];
    }),
  ) satisfies LanguagePaths;
}

function getBlogTagLanguagePaths(tag: string) {
  return Object.fromEntries(
    i18n.languages.flatMap((lang) => {
      const result = getTagPosts(getPosts(blogSource.getPages(lang), getBlogAuthorRegistry()), tag);
      return result ? [[lang, result.tag.url]] : [];
    }),
  ) satisfies LanguagePaths;
}

function withReadingStats(
  posts: BlogPost[],
  navPosts: BlogNavPost[],
  articleNavPlacement: ArticleNavPlacement,
): BlogNavigationPost[] {
  const byUrl = new Map(navPosts.map((post) => [post.url, post]));
  return posts.map((post) => {
    const stats = byUrl.get(post.url);
    return {
      ...post,
      articleNav: resolveArticleNavPlacement(post.articleNav, articleNavPlacement),
      words: stats?.words ?? 0,
      minutes: stats?.minutes ?? 0,
      hasToc: stats?.hasToc ?? false,
    };
  });
}

function withAuthorAvatars(posts: BlogNavigationPost[]): BlogNavigationPost[] {
  return posts.map((post) => ({
    ...post,
    authorAvatars: post.authors.map((author) => (
      <BlogAuthorAvatar
        key={author.name}
        author={author}
        title={author.name}
        className="-ms-2 size-6 border-2 border-fd-card first:ms-0"
      />
    )),
    detailAuthorAvatars: post.authors.map((author) => (
      <BlogAuthorAvatar key={author.name} author={author} />
    )),
  }));
}

export function getBlogListMetadata(lang: string): Metadata {
  const copy =
    lang === "zh"
      ? {
          title: "博客",
          description: "记录云原生实践、工具链与学习笔记。",
        }
      : {
          title: "Blog",
          description: "Notes on cloud native practices, tooling, and learning.",
        };

  return withBlogFeedLinks(
    createPageMetadata({
      lang,
      path: getBlogUrl([], lang),
      title: copy.title,
      description: copy.description,
      languages: getBlogRouteLanguagePaths([]),
    }),
    lang,
  );
}

export async function BlogListPage({ lang }: { lang: string }) {
  const basePosts = getPosts(blogSource.getPages(lang), getBlogAuthorRegistry());
  const navPosts = await getBlogNavPostsCached(
    lang,
    blogSource.getPages(lang),
    getBlogAuthorRegistry(),
  );
  const { blog } = getContentConfig();
  const posts = withAuthorAvatars(withReadingStats(basePosts, navPosts, blog.articleNav.placement));
  const listUrl = getBlogUrl([], lang);
  const tagsUrl = getBlogUrl(["tags"], lang);
  const copy = getBlogListCopy(lang);

  return (
    <BlogListExperience
      posts={posts}
      listUrl={listUrl}
      tagsUrl={tagsUrl}
      locale={lang}
      articleNavPlacement={blog.articleNav.placement}
      articleNavDefaultTab={blog.articleNav.defaultTab}
    >
      <div className="flex w-full flex-1 flex-col gap-6 px-4 py-12">
        <BlogHeader data-blog-layout-header="">
          <div className="flex w-full flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <BlogTitle>{copy.title}</BlogTitle>
              <BlogDescription className="mt-2">{copy.description}</BlogDescription>
            </div>
            <BlogLayoutSwitch locale={lang} />
          </div>
          <Link href={tagsUrl} className="text-sm font-medium text-fd-primary hover:underline">
            {copy.tags}
          </Link>
        </BlogHeader>
        {posts.length > 0 ? (
          <BlogPostList
            posts={posts}
            showImages={blog.showImages}
            locale={lang}
            listUrl={listUrl}
            tagsUrl={tagsUrl}
          />
        ) : (
          <p className="text-fd-muted-foreground">{copy.empty}</p>
        )}
      </div>
    </BlogListExperience>
  );
}

export async function getBlogPostMetadata(lang: string, slug: string): Promise<Metadata> {
  const page = blogSource.getPage([slug], lang);
  if (!page) notFound();
  const publishedTime = page.data.date ? new Date(page.data.date).toISOString() : undefined;

  return withBlogFeedLinks(
    createPageMetadata({
      lang,
      path: page.url,
      title: page.data.title,
      description: page.data.description,
      image: page.data.image ?? getBlogPostImageUrl(page).url,
      type: "article",
      publishedTime,
      keywords: page.data.tags,
      languages: getBlogPostLanguagePaths(slug),
    }),
    lang,
  );
}

export async function BlogPostPage({ lang, slug }: { lang: string; slug: string }) {
  const page = blogSource.getPage([slug], lang);
  if (!page) notFound();

  const { site, blog } = getContentConfig();
  const pages = blogSource.getPages(lang);
  const authorRegistry = getBlogAuthorRegistry();
  const posts = await getBlogNavPostsCached(lang, pages, authorRegistry);
  const found = findPost(posts, page.url);
  if (!found) notFound();

  const { post, newer, older } = found;
  const { body: MDX, toc: serverToc, _exports } = await page.data.load();
  const encrypted = page.data.encrypted !== undefined;
  const toc = encrypted ? [] : serverToc;
  const hasToc = !page.data.hide_table_of_contents && (encrypted || toc.length > 0);
  const readingStats = encrypted ? null : readReadingStats(_exports.readingStats);
  const related = getRelatedPosts(posts, post.url, blog.articleNav.relatedLimit);
  const articleNav = resolveArticleNavPlacement(page.data.article_nav, blog.articleNav.placement);
  const backLabel = lang === "zh" ? "返回博客" : "Back to Blog";
  const listUrl = getBlogUrl([], lang);
  const tagsUrl = getBlogUrl(["tags"], lang);
  const navigationPost: BlogNavPost = {
    ...post,
    words: readingStats?.words ?? 0,
    minutes: readingStats?.minutes ?? 0,
  };
  const listPosts = withAuthorAvatars(
    withReadingStats(getPosts(pages, authorRegistry), posts, blog.articleNav.placement),
  );
  const markdownUrl = `/llms.mdx${page.url}.md`;
  const githubUrl = getGitHubFileUrl(page.absolutePath, "blob");
  const showGitInfo = site.pageFooter.gitInfo && (!encrypted || site.encryptedPages.gitInfo);
  const showGiscus =
    site.giscus.enabled &&
    (!encrypted || site.encryptedPages.comments) &&
    (site.giscus.pages === "blog" || site.giscus.pages === "all");

  return (
    <EncryptedDocumentProvider>
      <DynamicTOCProvider>
        <TOCProvider toc={page.data.hide_table_of_contents ? [] : toc}>
          <BlogDetailExperience
            locale={lang}
            listUrl={listUrl}
            tagsUrl={tagsUrl}
            currentUrl={post.url}
            post={navigationPost}
            posts={listPosts}
            showImages={blog.showImages}
          >
            <BlogMobileToc locale={lang} title={post.title} className="-mb-2" />
            <SitePage panel="blog" tocMask={hasToc}>
              <BlogPage
                locale={lang}
                toc={page.data.hide_table_of_contents ? undefined : toc}
                dynamicToc={encrypted && !page.data.hide_table_of_contents}
                posts={posts}
                related={related}
                currentUrl={post.url}
                articleNav={articleNav}
                articleNavDefaultTab={blog.articleNav.defaultTab}
                floatingPanel={false}
              >
                <BlogHeader data-blog-layout-header="" className="pb-4">
                  <div className="flex w-full items-center justify-between gap-3">
                    <BlogBackToIndexLink post={navigationPost} listUrl={listUrl}>
                      {backLabel}
                    </BlogBackToIndexLink>
                    <BlogLayoutSwitch locale={lang} />
                  </div>
                  <div className="flex w-full items-start justify-between gap-3">
                    <BlogSharedText
                      as="h1"
                      kind="title"
                      surface="detail"
                      url={post.url}
                      className="text-2xl font-semibold"
                    >
                      {post.title}
                    </BlogSharedText>
                    <BlogPinBadge pin={post.pin} locale={lang} className="mt-1 shrink-0" />
                  </div>
                  {post.description && (
                    <BlogSharedText
                      as="p"
                      kind="summary"
                      surface="detail"
                      url={post.url}
                      className="text-fd-muted-foreground empty:hidden"
                    >
                      {post.description}
                    </BlogSharedText>
                  )}
                  <BlogDetailMeta url={post.url}>
                    <BlogAuthors authors={post.authors} />
                    <BlogTags
                      tags={post.tags}
                      tagsUrl={tagsUrl}
                      tagsLabel={lang === "zh" ? "查看全部标签" : "Browse all tags"}
                    />
                    <div className="flex w-full flex-wrap items-center gap-2 text-sm text-fd-muted-foreground">
                      {(post.date || readingStats) && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                          {post.date && <BlogDate date={post.date} />}
                          {readingStats && <ReadingStatsBadge stats={readingStats} locale={lang} />}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2 sm:ms-auto">
                        {encrypted ? (
                          <EncryptedDocumentChrome locale={lang} />
                        ) : (
                          <>
                            <MarkdownCopyButton markdownUrl={markdownUrl} />
                            <ViewOptionsPopover
                              markdownUrl={markdownUrl}
                              githubUrl={githubUrl ?? undefined}
                            />
                          </>
                        )}
                      </div>
                    </div>
                  </BlogDetailMeta>
                </BlogHeader>
                <BlogBodyReveal url={post.url} encrypted={encrypted}>
                  <BlogBody>
                    <MDX
                      components={getMDXComponents({
                        a: createRelativeLink(page),
                        img: createRelativeImage(page),
                        Card: createRelativeCard(page),
                      })}
                    />
                  </BlogBody>
                  {showGitInfo && <PageGitInfo absolutePath={page.absolutePath} locale={lang} />}
                  <BlogPostNav newer={newer} older={older} />
                  {showGiscus && (
                    <GiscusComments
                      config={site.giscus}
                      locale={lang}
                      discussionKey={getGiscusDiscussionKey("blog", page.slugs)}
                    />
                  )}
                </BlogBodyReveal>
              </BlogPage>
            </SitePage>
            <BlogPanel
              locale={lang}
              posts={posts}
              related={related}
              currentUrl={post.url}
              articleNavEnabled={articleNav !== "none"}
            />
          </BlogDetailExperience>
        </TOCProvider>
      </DynamicTOCProvider>
    </EncryptedDocumentProvider>
  );
}

export function getBlogTagsMetadata(lang: string): Metadata {
  const copy =
    lang === "zh"
      ? { title: "博客标签", description: "按标签浏览博客文章。" }
      : { title: "Blog Tags", description: "Browse blog posts by tag." };

  return withBlogFeedLinks(
    createPageMetadata({
      lang,
      path: getBlogUrl(["tags"], lang),
      title: copy.title,
      description: copy.description,
      languages: getBlogRouteLanguagePaths(["tags"]),
    }),
    lang,
  );
}

export function BlogTagsPage({ lang }: { lang: string }) {
  const tags = getTags(getPosts(blogSource.getPages(lang), getBlogAuthorRegistry()));
  const copy =
    lang === "zh"
      ? { title: "全部标签", empty: "还没有标签。" }
      : { title: "All Tags", empty: "No tags yet." };

  return (
    <SitePage panel="blog">
      <div className="flex w-full flex-1 flex-col gap-4 px-4 py-12">
        <BlogHeader>
          <BlogTitle>{copy.title}</BlogTitle>
        </BlogHeader>
        {tags.length > 0 ? (
          <BlogTagCards tags={tags} />
        ) : (
          <p className="text-fd-muted-foreground">{copy.empty}</p>
        )}
      </div>
    </SitePage>
  );
}

export function getBlogTagMetadata(lang: string, tag: string): Metadata {
  const result = getTagPosts(getPosts(blogSource.getPages(lang), getBlogAuthorRegistry()), tag);
  if (!result) notFound();

  return withBlogFeedLinks(
    createPageMetadata({
      lang,
      path: result.tag.url,
      title: `${result.tag.name} · ${lang === "zh" ? "博客" : "Blog"}`,
      description:
        lang === "zh"
          ? `标签「${result.tag.name}」下的博客文章。`
          : `Blog posts tagged "${result.tag.name}".`,
      languages: getBlogTagLanguagePaths(tag),
    }),
    lang,
  );
}

export async function BlogTagPage({ lang, tag }: { lang: string; tag: string }) {
  const basePosts = getPosts(blogSource.getPages(lang), getBlogAuthorRegistry());
  const result = getTagPosts(basePosts, tag);
  if (!result) notFound();
  const { blog } = getContentConfig();
  const navPosts = await getBlogNavPostsCached(
    lang,
    blogSource.getPages(lang),
    getBlogAuthorRegistry(),
  );
  const posts = withAuthorAvatars(
    withReadingStats(result.posts, navPosts, blog.articleNav.placement),
  );
  const listUrl = result.tag.url;
  const tagsUrl = getBlogUrl(["tags"], lang);

  return (
    <BlogListExperience
      posts={posts}
      listUrl={listUrl}
      tagsUrl={tagsUrl}
      locale={lang}
      articleNavPlacement={blog.articleNav.placement}
      articleNavDefaultTab={blog.articleNav.defaultTab}
    >
      <div className="flex w-full flex-1 flex-col gap-4 px-4 py-12">
        <BlogHeader data-blog-layout-header="">
          <div className="flex w-full flex-wrap items-start justify-between gap-4">
            <BlogTitle>{result.tag.name}</BlogTitle>
            <BlogLayoutSwitch locale={lang} />
          </div>
        </BlogHeader>
        <BlogPostList
          posts={posts}
          showImages={blog.showImages}
          locale={lang}
          listUrl={listUrl}
          tagsUrl={tagsUrl}
        />
      </div>
    </BlogListExperience>
  );
}
