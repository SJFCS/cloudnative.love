import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DynamicTOCProvider } from "@/components/dynamic-toc";
import {
  EncryptedDocumentChrome,
  EncryptedDocumentProvider,
} from "@/components/encrypted-document-chrome";
import { EncryptedPageGitHubLink } from "@/components/encrypted-page-github-link";
import { GiscusComments } from "@/components/giscus";
import {
  createRelativeCard,
  createRelativeImage,
  createRelativeLink,
  getMDXComponents,
} from "@/components/mdx";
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
import { i18n } from "@/lib/i18n";
import { readReadingStats } from "@/lib/reading-stats";
import { createPageMetadata, type LanguagePaths } from "@/lib/seo";
import { getPageImageUrl } from "@/lib/shared";
import { source } from "@/lib/source";

export async function DocsPageView({ lang, slug }: { lang: string; slug?: string[] }) {
  const page = source.getPage(slug, lang);
  if (!page) notFound();

  const { body: MDX, toc: serverToc, _exports } = await page.data.load();
  const encrypted = page.data.encrypted !== undefined;
  const toc = encrypted ? [] : serverToc;
  const readingStats = encrypted ? null : readReadingStats(_exports.readingStats);
  const { site } = getContentConfig();
  const markdownUrl = `/llms.mdx${page.url}.md`;
  const githubUrl = getGitHubFileUrl(page.absolutePath, "blob");
  const hideToc = page.data.hide_table_of_contents === true;
  const showGitHubLink = encrypted && site.encryptedPages.github;
  const showGitInfo = site.pageFooter.gitInfo && (!encrypted || site.encryptedPages.gitInfo);
  const showGiscus =
    site.giscus.enabled &&
    (!encrypted || site.encryptedPages.comments) &&
    (site.giscus.pages === "docs" || site.giscus.pages === "all");

  return (
    <EncryptedDocumentProvider>
      <DynamicTOCProvider>
        <DocsPage
          toc={toc}
          full={page.data.full}
          afterFooter={
            showGiscus ? (
              <GiscusComments
                config={site.giscus}
                locale={lang}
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
            {encrypted ? (
              <EncryptedDocumentChrome locale={lang} align="split" className="min-w-0 flex-1">
                {showGitHubLink && githubUrl && (
                  <EncryptedPageGitHubLink href={githubUrl} locale={lang} />
                )}
              </EncryptedDocumentChrome>
            ) : (
              <>
                <MarkdownCopyButton markdownUrl={markdownUrl} />
                <ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={githubUrl ?? undefined} />
              </>
            )}
            {readingStats && (
              <ReadingStatsBadge stats={readingStats} locale={lang} className="ms-auto text-xs" />
            )}
          </div>
          <DocsBody>
            <MDX
              components={getMDXComponents({
                a: createRelativeLink(page),
                img: createRelativeImage(page),
                Card: createRelativeCard(page),
              })}
            />
          </DocsBody>
          {showGitInfo && <PageGitInfo absolutePath={page.absolutePath} locale={lang} />}
        </DocsPage>
      </DynamicTOCProvider>
    </EncryptedDocumentProvider>
  );
}

export async function getDocsMetadata(lang: string, slug?: string[]): Promise<Metadata> {
  const page = source.getPage(slug, lang);
  if (!page) notFound();

  const languages = Object.fromEntries(
    i18n.languages.flatMap((language) => {
      const localized = source.getPage(slug, language);
      return localized ? [[language, localized.url]] : [];
    }),
  ) satisfies LanguagePaths;

  return createPageMetadata({
    lang,
    path: page.url,
    title: page.data.title,
    description: page.data.description,
    image: page.data.image ?? getPageImageUrl(page).url,
    languages,
  });
}
