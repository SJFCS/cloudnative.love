import { getBlogAuthorRegistry } from "@/lib/authors-config";
import { getPosts, getTags } from "@/lib/blog";
import {
  getBlogPostFingerprint,
  getBlogTagFingerprint,
  getDocsPageFingerprint,
  getOgPageFingerprint,
} from "@/lib/build-cache/fingerprints";
import { routeToOutputPath, selectStaticParams } from "@/lib/build-cache/runtime";
import { i18n } from "@/lib/i18n";
import { getBlogPostImageUrl, getPageImageUrl } from "@/lib/shared";
import { blogSource, source } from "@/lib/source";

export const localizedLanguages = i18n.languages.filter((lang) => lang !== i18n.defaultLanguage);

export function isLocalizedLanguage(lang: string) {
  return localizedLanguages.some((language) => language === lang);
}

export function getDefaultDocsParams() {
  const lang = i18n.defaultLanguage;
  const items = source.getPages(lang).map((page) => ({
    page,
    cacheKey: page.url,
    fingerprint: getDocsPageFingerprint(lang, page),
    outputKind: "page" as const,
    outputPath: routeToOutputPath(page.url),
  }));

  return selectStaticParams("docs:default", items).map(({ page }) => ({
    slug: page.slugs.length > 0 ? page.slugs : undefined,
  }));
}

export function getLocalizedDocsParams() {
  const items = localizedLanguages.flatMap((lang) =>
    source.getPages(lang).map((page) => ({
      lang,
      page,
      cacheKey: page.url,
      fingerprint: getDocsPageFingerprint(lang, page),
      outputKind: "page" as const,
      outputPath: routeToOutputPath(page.url),
    })),
  );

  return selectStaticParams("docs:localized", items).map(({ lang, page }) => ({
    lang,
    slug: page.slugs.length > 0 ? page.slugs : undefined,
  }));
}

export function getDefaultBlogPostParams() {
  const lang = i18n.defaultLanguage;
  const items = blogSource.getPages(lang).flatMap((page) => {
    const slug = page.slugs[0];
    return slug
      ? [
          {
            slug,
            page,
            cacheKey: page.url,
            fingerprint: getBlogPostFingerprint(lang, page),
            outputKind: "page" as const,
            outputPath: routeToOutputPath(page.url),
          },
        ]
      : [];
  });

  return selectStaticParams("blog-post:default", items).map(({ slug }) => ({ slug }));
}

export function getLocalizedBlogPostParams() {
  const items = localizedLanguages.flatMap((lang) =>
    blogSource.getPages(lang).flatMap((page) => {
      const slug = page.slugs[0];
      return slug
        ? [
            {
              lang,
              slug,
              page,
              cacheKey: page.url,
              fingerprint: getBlogPostFingerprint(lang, page),
              outputKind: "page" as const,
              outputPath: routeToOutputPath(page.url),
            },
          ]
        : [];
    }),
  );

  return selectStaticParams("blog-post:localized", items).map(({ lang, slug }) => ({
    lang,
    slug,
  }));
}

function getBlogTagItems(lang: string) {
  return getTags(getPosts(blogSource.getPages(lang), getBlogAuthorRegistry())).map((tag) => ({
    lang,
    tag: tag.name,
    cacheKey: tag.url,
    fingerprint: getBlogTagFingerprint(lang, tag.name),
    outputKind: "page" as const,
    outputPath: routeToOutputPath(tag.url),
  }));
}

export function getDefaultBlogTagParams() {
  const lang = i18n.defaultLanguage;
  return selectStaticParams("blog-tag:default", getBlogTagItems(lang)).map(({ tag }) => ({
    tag,
  }));
}

export function getLocalizedBlogTagParams() {
  const items = localizedLanguages.flatMap((lang) => getBlogTagItems(lang));
  return selectStaticParams("blog-tag:localized", items).map(({ lang, tag }) => ({
    lang,
    tag,
  }));
}

export async function getDefaultDocsOgParams() {
  const lang = i18n.defaultLanguage;
  const items = await Promise.all(
    source.getPages(lang).map(async (page) => {
      const image = getPageImageUrl(page);
      return {
        slug: image.segments,
        cacheKey: image.url,
        fingerprint: await getOgPageFingerprint(page),
        outputKind: "file" as const,
        outputPath: routeToOutputPath(image.url),
      };
    }),
  );

  return selectStaticParams("og-docs:default", items).map(({ slug }) => ({ slug }));
}

export async function getLocalizedDocsOgParams() {
  const items = await Promise.all(
    localizedLanguages.flatMap((lang) =>
      source.getPages(lang).map(async (page) => {
        const image = getPageImageUrl(page);
        return {
          lang,
          slug: image.segments,
          cacheKey: image.url,
          fingerprint: await getOgPageFingerprint(page),
          outputKind: "file" as const,
          outputPath: routeToOutputPath(image.url),
        };
      }),
    ),
  );

  return selectStaticParams("og-docs:localized", items).map(({ lang, slug }) => ({
    lang,
    slug,
  }));
}

export async function getDefaultBlogOgParams() {
  const lang = i18n.defaultLanguage;
  const items = await Promise.all(
    blogSource.getPages(lang).map(async (page) => {
      const image = getBlogPostImageUrl(page);
      return {
        slug: image.segments,
        cacheKey: image.url,
        fingerprint: await getOgPageFingerprint(page),
        outputKind: "file" as const,
        outputPath: routeToOutputPath(image.url),
      };
    }),
  );

  return selectStaticParams("og-blog:default", items).map(({ slug }) => ({ slug }));
}

export async function getLocalizedBlogOgParams() {
  const items = await Promise.all(
    localizedLanguages.flatMap((lang) =>
      blogSource.getPages(lang).map(async (page) => {
        const image = getBlogPostImageUrl(page);
        return {
          lang,
          slug: image.segments,
          cacheKey: image.url,
          fingerprint: await getOgPageFingerprint(page),
          outputKind: "file" as const,
          outputPath: routeToOutputPath(image.url),
        };
      }),
    ),
  );

  return selectStaticParams("og-blog:localized", items).map(({ lang, slug }) => ({
    lang,
    slug,
  }));
}
