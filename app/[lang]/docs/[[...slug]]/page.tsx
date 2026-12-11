import { createRelativeLink } from "fumadocs-ui/mdx";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GiscusComments } from "@/components/giscus";
import { createRelativeCard, getMDXComponents } from "@/components/mdx";
import { PageGitInfo } from "@/components/page-git-info";
import { ReadingStatsBadge } from "@/components/reading-stats";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
  ViewOptionsPopover,
} from "@/layouts/spacious/page";
import { getContentConfig } from "@/lib/content-config";
import { getGiscusDiscussionKey } from "@/lib/giscus";
import { getGitHubFileUrl } from "@/lib/github";
import { readReadingStats } from "@/lib/reading-stats";
import { getPageImageUrl } from "@/lib/shared";
import { source } from "@/lib/source";

export default async function Page(props: PageProps<"/[lang]/docs/[[...slug]]">) {
  const params = await props.params;
  const page = source.getPage(params.slug, params.lang);
  if (!page) notFound();

  const { body: MDX, toc, _exports } = await page.data.load();
  const readingStats = readReadingStats(_exports.readingStats);
  const { pageFooter, giscus } = getContentConfig();
  const markdownUrl = `${page.url}.md`;
  const githubUrl = getGitHubFileUrl(page.absolutePath, "blob");
  const hideToc = page.data.hide_table_of_contents === true;
  const showGiscus = giscus.enabled && (giscus.pages === "docs" || giscus.pages === "all");

  return (
    <DocsPage
      toc={toc}
      full={page.data.full}
      afterFooter={
        showGiscus ? (
          <GiscusComments
            config={giscus}
            locale={params.lang}
            discussionKey={getGiscusDiscussionKey("docs", page.slugs)}
          />
        ) : undefined
      }
      tableOfContent={
        hideToc
          ? {
              enabled: !page.data.full,
              container: { className: "invisible" },
            }
          : undefined
      }
      tableOfContentPopover={{ enabled: !hideToc }}
    >
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription className="mb-0">{page.data.description}</DocsDescription>
      <div className="flex flex-wrap flex-row gap-2 items-center border-b pb-6">
        <MarkdownCopyButton markdownUrl={markdownUrl} />
        <ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={githubUrl ?? undefined} />
        {readingStats && (
          <ReadingStatsBadge
            stats={readingStats}
            locale={params.lang}
            className="ms-auto text-xs"
          />
        )}
      </div>
      <DocsBody>
        <MDX
          components={getMDXComponents({
            a: createRelativeLink(source, page),
            Card: createRelativeCard(source, page),
          })}
        />
      </DocsBody>
      {pageFooter.gitInfo && <PageGitInfo absolutePath={page.absolutePath} locale={params.lang} />}
    </DocsPage>
  );
}

export async function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata(
  props: PageProps<"/[lang]/docs/[[...slug]]">,
): Promise<Metadata> {
  const params = await props.params;
  const page = source.getPage(params.slug, params.lang);
  if (!page) notFound();

  return {
    title: page.data.title,
    description: page.data.description,
    openGraph: {
      images: page.data.image ?? getPageImageUrl(page).url,
    },
  };
}
