import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { HomeTerminal } from "@/components/home-terminal";
import { SitePage } from "@/components/site-page";
import { getBlogAuthorRegistry } from "@/lib/authors-config";
import { compareChronological, getPosts } from "@/lib/blog";
import { type ContentConfig, getContentConfig } from "@/lib/content-config";
import { getHomeMetaCopy } from "@/lib/home-meta";
import { i18n } from "@/lib/i18n";
import { resolveIconifyIcon } from "@/lib/iconify";
import { resolveLocalizedText } from "@/lib/localized-text";
import { createPageMetadata } from "@/lib/seo";
import { getHomeImageUrl } from "@/lib/shared";
import { isExternalHref } from "@/lib/site-menu";
import { blogSource } from "@/lib/source";

function getHomePath(lang: string) {
  return lang === i18n.defaultLanguage ? "/" : `/${lang}`;
}

type HomeHeroConfig = NonNullable<NonNullable<ContentConfig["home"]>["hero"]>;

function getHomeCopy(lang: string, hero?: HomeHeroConfig) {
  const isZh = lang === "zh";
  const meta = getHomeMetaCopy(lang);

  const copy = isZh
    ? {
        description: "记录云原生相关的学习笔记和实践，包括文档整理、排错过程和工具链使用心得。",
        eyebrow: "Cloud Native · Notes & Practice",
        titleLead: "Build in the cloud.",
        titleAccent: "Ship with love.",
        primaryLink: "阅读文档",
        secondaryLink: "浏览博客",
        githubLink: "GitHub",
        heroMeta: ["Open source", "Practical notes", "Built in public"],
        notesEyebrow: "Latest notes",
        notesTitle: "最近更新",
        notesAll: "查看全部文章",
        notesEmpty: "还没有文章，稍后再来看看。",
        footerNote: "用好奇心构建，也用心把它讲清楚。",
        footerStatus: "Writing in public",
      }
    : {
        description:
          "Cloud native notes that are practical, reproducible, and written to be understood. Explore the docs, field notes, and open-source workbench.",
        eyebrow: "Cloud Native · Notes & Practice",
        titleLead: "Build in the cloud.",
        titleAccent: "Ship with love.",
        primaryLink: "Read the docs",
        secondaryLink: "Browse the blog",
        githubLink: "GitHub",
        heroMeta: ["Open source", "Practical notes", "Built in public"],
        notesEyebrow: "Latest notes",
        notesTitle: "Latest updates",
        notesAll: "View all posts",
        notesEmpty: "No posts yet. Check back soon.",
        footerNote: "Built with curiosity. Explained with care.",
        footerStatus: "Writing in public",
      };

  const title = hero?.title
    ? resolveLocalizedText(hero.title, lang)
    : `${copy.titleLead}\n${copy.titleAccent}`;
  const titleLines = title
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return {
    ...copy,
    metaTitle: meta.title,
    metaDescription: meta.description,
    eyebrow: hero?.eyebrow ? resolveLocalizedText(hero.eyebrow, lang) : copy.eyebrow,
    titleLines,
    description: hero?.description
      ? resolveLocalizedText(hero.description, lang)
      : copy.description,
    heroMeta: hero?.tags
      ? hero.tags.map((tag) => resolveLocalizedText(tag, lang)).filter(Boolean)
      : copy.heroMeta,
    heroFooterLeft: hero?.footer?.left ? resolveLocalizedText(hero.footer.left, lang) : "CN / LOVE",
    heroFooterRight: hero?.footer?.right
      ? resolveLocalizedText(hero.footer.right, lang)
      : "Ideas → Systems → Notes",
  };
}

function formatHomeDate(date: Date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}.${month}.${day}`;
}

export function getHomeMetadata(lang: string) {
  const { home } = getContentConfig();
  const copy = getHomeCopy(lang, home?.hero);
  const languages = Object.fromEntries(i18n.languages.map((item) => [item, getHomePath(item)]));

  return createPageMetadata({
    lang,
    path: getHomePath(lang),
    title: copy.metaTitle,
    description: copy.metaDescription,
    image: getHomeImageUrl(lang).url,
    languages,
  });
}

function HomeArrowLink({
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { children: ReactNode }) {
  return (
    <Link {...props} className={`home-arrow-link ${className ?? ""}`}>
      <span>{children}</span>
      <ArrowUpRight aria-hidden="true" className="size-4" />
    </Link>
  );
}

export function HomePageView({ lang }: { lang: string }) {
  const docsHref = lang === i18n.defaultLanguage ? "/docs" : `/${lang}/docs`;
  const blogHref = lang === i18n.defaultLanguage ? "/blog" : `/${lang}/blog`;
  const { site, home } = getContentConfig();
  const copy = getHomeCopy(lang, home?.hero);
  const posts = getPosts(blogSource.getPages(lang), getBlogAuthorRegistry()).sort(
    compareChronological,
  );
  const recentPosts = posts.slice(0, home?.notes?.limit ?? 3);
  const defaultActions = [
    {
      label: copy.primaryLink,
      href: docsHref,
      icon: "lucide:book-open-text",
      variant: "primary" as const,
      arrow: true,
    },
    {
      label: copy.secondaryLink,
      href: blogHref,
      icon: "lucide:newspaper",
      variant: "secondary" as const,
      arrow: false,
    },
    {
      label: copy.githubLink,
      href: site.github.url,
      icon: "simple-icons:github",
      variant: "github" as const,
      arrow: true,
    },
  ];
  const heroActions = home?.hero?.actions
    ? home.hero.actions
        .filter((action) => action.active)
        .map((action) => ({
          label: resolveLocalizedText(action.label, lang),
          href: resolveLocalizedText(action.href, lang),
          icon: action.icon,
          variant: action.variant,
          arrow: action.arrow,
        }))
    : defaultActions;
  const terminalCast = home?.hero?.terminal?.cast ?? "/home.cast";

  return (
    <SitePage contentWidth="full">
      <div className="home-page">
        <section className="home-hero" aria-labelledby="home-title">
          <div className="home-hero__grid-pattern" aria-hidden="true" />
          <div className="home-hero__orb home-hero__orb--cyan" aria-hidden="true" />
          <div className="home-hero__orb home-hero__orb--violet" aria-hidden="true" />
          <div className="home-hero__rings" aria-hidden="true">
            <span className="home-hero__ring" />
            <span className="home-hero__ring" />
          </div>

          <div className="home-hero__content">
            <div className="home-hero__copy">
              <p className="home-eyebrow">
                <span className="home-eyebrow__line" aria-hidden="true" />
                {copy.eyebrow}
              </p>
              <h1 id="home-title" className="home-title">
                {copy.titleLines.map((line, index) => (
                  <span
                    key={line}
                    className={`home-title__line${index > 0 ? " home-gradient-text" : ""}`}
                  >
                    {line}
                  </span>
                ))}
              </h1>
              <p className="home-hero__description">{copy.description}</p>

              <div className="home-hero__actions">
                {heroActions.map((action) => {
                  const className = `home-button home-button--${action.variant}`;
                  const content = (
                    <>
                      {resolveIconifyIcon(action.icon, "size-4 shrink-0")}
                      <span>{action.label}</span>
                      {action.arrow && <ArrowUpRight aria-hidden="true" className="size-4" />}
                    </>
                  );

                  return isExternalHref(action.href) ? (
                    <a
                      key={`${action.href}-${action.label}`}
                      href={action.href}
                      target="_blank"
                      rel="noreferrer"
                      className={className}
                    >
                      {content}
                    </a>
                  ) : (
                    <Link
                      key={`${action.href}-${action.label}`}
                      href={action.href}
                      className={className}
                    >
                      {content}
                    </Link>
                  );
                })}
              </div>

              <ul className="home-hero__meta" aria-label="Site highlights">
                {copy.heroMeta.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="home-terminal-stage">
              <HomeTerminal lang={lang} cast={terminalCast} />
            </div>
          </div>

          <div className="home-hero__footer" aria-hidden="true">
            <span>{copy.heroFooterLeft}</span>
            <span className="home-hero__line" />
            <span>{copy.heroFooterRight}</span>
          </div>
        </section>

        <section className="home-notes" aria-labelledby="home-notes-title">
          <header className="home-section-head home-section-head--notes">
            <div>
              <p className="home-kicker">{copy.notesEyebrow}</p>
              <h2 id="home-notes-title">{copy.notesTitle}</h2>
            </div>
          </header>

          {recentPosts.length > 0 ? (
            <div className="home-note-list">
              {recentPosts.map((post) => (
                <Link key={post.url} href={post.url} className="home-note">
                  <div className="home-note__topline">
                    {post.date && (
                      <time dateTime={post.date.toISOString()}>{formatHomeDate(post.date)}</time>
                    )}
                  </div>
                  <div className="home-note__body">
                    <h3>{post.title}</h3>
                    {post.description && <p>{post.description}</p>}
                  </div>
                  <div className="home-note__bottom">
                    <div className="home-note__tags">
                      {post.tags.slice(0, 2).map((tag) => (
                        <span key={tag.url}>#{tag.name}</span>
                      ))}
                    </div>
                    <ArrowUpRight aria-hidden="true" className="size-5" />
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="home-notes__empty">{copy.notesEmpty}</p>
          )}

          <div className="home-notes__footer">
            <HomeArrowLink href={blogHref}>{copy.notesAll}</HomeArrowLink>
          </div>
        </section>

        <footer className="home-footer">
          <span className="home-footer__note">{copy.footerNote}</span>
          <span className="home-footer__status">
            <span className="home-footer__status-dot" aria-hidden="true" />
            {copy.footerStatus}
          </span>
        </footer>
      </div>
    </SitePage>
  );
}
