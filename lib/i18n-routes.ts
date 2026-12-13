import { getBlogAuthorRegistry } from "@/lib/authors-config";
import { getPosts, getTags } from "@/lib/blog";
import { i18n } from "@/lib/i18n";
import { getBlogPostImageUrl, getPageImageUrl } from "@/lib/shared";
import { blogSource, source } from "@/lib/source";

export const localizedLanguages = i18n.languages.filter((lang) => lang !== i18n.defaultLanguage);

export function isLocalizedLanguage(lang: string) {
  return localizedLanguages.some((language) => language === lang);
}

export function getDefaultDocsParams() {
  return source.getPages(i18n.defaultLanguage).map((page) => ({
    slug: page.slugs.length > 0 ? page.slugs : undefined,
  }));
}

export function getLocalizedDocsParams() {
  return localizedLanguages.flatMap((lang) =>
    source.getPages(lang).map((page) => ({
      lang,
      slug: page.slugs.length > 0 ? page.slugs : undefined,
    })),
  );
}

export function getDefaultBlogPostParams() {
  return blogSource.getPages(i18n.defaultLanguage).flatMap((page) => {
    const slug = page.slugs[0];
    return slug ? [{ slug }] : [];
  });
}

export function getLocalizedBlogPostParams() {
  return localizedLanguages.flatMap((lang) =>
    blogSource.getPages(lang).flatMap((page) => {
      const slug = page.slugs[0];
      return slug ? [{ lang, slug }] : [];
    }),
  );
}

function getBlogTagParams(lang: string) {
  return getTags(getPosts(blogSource.getPages(lang), getBlogAuthorRegistry())).map((tag) => ({
    tag: tag.name,
  }));
}

export function getDefaultBlogTagParams() {
  return getBlogTagParams(i18n.defaultLanguage);
}

export function getLocalizedBlogTagParams() {
  return localizedLanguages.flatMap((lang) =>
    getBlogTagParams(lang).map((params) => ({ lang, ...params })),
  );
}

export function getDefaultDocsOgParams() {
  return source.getPages(i18n.defaultLanguage).map((page) => ({
    slug: getPageImageUrl(page).segments,
  }));
}

export function getLocalizedDocsOgParams() {
  return localizedLanguages.flatMap((lang) =>
    source.getPages(lang).map((page) => ({
      lang,
      slug: getPageImageUrl(page).segments,
    })),
  );
}

export function getDefaultBlogOgParams() {
  return blogSource.getPages(i18n.defaultLanguage).map((page) => ({
    slug: getBlogPostImageUrl(page).segments,
  }));
}

export function getLocalizedBlogOgParams() {
  return localizedLanguages.flatMap((lang) =>
    blogSource.getPages(lang).map((page) => ({
      lang,
      slug: getBlogPostImageUrl(page).segments,
    })),
  );
}
