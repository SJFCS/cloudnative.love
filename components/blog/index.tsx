import { Image, type ImageProps } from "fumadocs-core/framework";
import Link from "fumadocs-core/link";
import type { TOCItemType } from "fumadocs-core/toc";
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon, PinIcon, TagIcon } from "lucide-react";
import NextImage from "next/image";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import type { BlogAuthor } from "../../lib/authors";
import { type BlogPost, type BlogTag, isTagPrefetchable } from "../../lib/blog";
import type { BlogNavPost } from "../../lib/blog-navigation";
import {
  type ArticleNavPlacement,
  type ArticleNavTab,
  defaultArticleNavPlacement,
  defaultArticleNavTab,
} from "../../lib/blog-navigation-shared";
import { cn } from "../../lib/cn";
import { resolveIconifyIcon } from "../../lib/iconify";
import { BlogPanel, BlogTOCSidebar } from "./panel";
import { BlogSidebar } from "./sidebar";

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

type BlogImageProps = ImageProps & {
  src: string;
  alt: string;
  width: number;
  height: number;
};

export function BlogImage({ src, alt, width, height, loading = "lazy", ...props }: BlogImageProps) {
  if (/^(?:https?:)?\/\//.test(src)) {
    return (
      <NextImage
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading={loading}
        unoptimized
        {...props}
      />
    );
  }

  return <Image src={src} alt={alt} width={width} height={height} loading={loading} {...props} />;
}

export function BlogAuthorAvatar({
  author,
  className,
  title,
}: {
  author: BlogAuthor;
  className?: string;
  title?: string;
}) {
  if (author.image) {
    return (
      <BlogImage
        src={author.image}
        alt=""
        title={title}
        width={28}
        height={28}
        className={cn("size-7 rounded-full", className)}
      />
    );
  }

  const icon = resolveIconifyIcon(author.icon);
  if (!icon) return null;

  return (
    <span
      aria-hidden="true"
      title={title}
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-fd-secondary text-fd-secondary-foreground [&_svg]:size-4",
        className,
      )}
    >
      {icon}
    </span>
  );
}

export function BlogCards({
  posts,
  showImages = true,
  className,
  ...props
}: ComponentProps<"div"> & { posts: BlogPost[]; showImages?: boolean }) {
  return (
    <div
      {...props}
      className={cn("grid grid-cols-1 gap-2 md:grid-cols-3 xl:grid-cols-4", className)}
    >
      {posts.map((post) => (
        <BlogCard key={post.url} post={post} showImage={showImages} />
      ))}
    </div>
  );
}

export function BlogCard({ post, showImage = true }: { post: BlogPost; showImage?: boolean }) {
  return (
    <Link
      href={post.url}
      className="group flex flex-col overflow-hidden rounded-2xl border bg-fd-card shadow-sm transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
    >
      {showImage && post.image && (
        <BlogImage
          src={post.image}
          alt=""
          width={1200}
          height={630}
          sizes="(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 100vw"
          className="aspect-video w-full object-cover"
        />
      )}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <p className="font-medium">{post.title}</p>
          <BlogPinBadge pin={post.pin} locale={post.locale} className="shrink-0" />
        </div>
        <p className="text-sm text-fd-muted-foreground empty:hidden">{post.description}</p>
        <div className="mt-auto flex flex-row items-center pt-4">
          {post.authors.map((author) => (
            <BlogAuthorAvatar
              key={author.name}
              author={author}
              title={author.name}
              className="-ms-2 size-6 border-2 border-fd-card first:ms-0 group-hover:border-fd-accent"
            />
          ))}
          {post.date && <BlogDate date={post.date} className="ms-auto text-xs text-fd-primary" />}
        </div>
      </div>
    </Link>
  );
}

export function BlogPinBadge({
  pin,
  locale = "en",
  className,
  ...props
}: ComponentProps<"span"> & { pin?: number; locale?: string }) {
  if (pin === undefined) return;
  const label = locale === "zh" ? "置顶" : "Pinned";

  return (
    <span
      {...props}
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-5 items-center justify-center rounded-full bg-fd-primary/10 text-fd-primary",
        className,
      )}
    >
      <PinIcon className="size-3 fill-current" aria-hidden="true" />
    </span>
  );
}

export interface BlogPageProps extends ComponentProps<"article"> {
  locale?: string;
  /** shows a side TOC or article navigation on wide screens and a floating panel on narrow screens */
  toc?: TOCItemType[];
  /** reserve the TOC rail for headings registered after in-browser decryption */
  dynamicToc?: boolean;
  /** reserve the TOC rail while a pending article's table of contents is still loading */
  reserveToc?: boolean;
  posts?: BlogNavPost[];
  related?: BlogNavPost[];
  currentUrl?: string;
  articleNav?: ArticleNavPlacement;
  articleNavDefaultTab?: ArticleNavTab;
  floatingPanel?: boolean;
  /** class for the flex row that frames the article and its sidebars */
  layoutClassName?: string;
}

export function BlogPage({
  locale = "en",
  toc = [],
  dynamicToc = false,
  reserveToc = false,
  posts = [],
  related = [],
  currentUrl = "",
  articleNav = defaultArticleNavPlacement,
  articleNavDefaultTab = defaultArticleNavTab,
  floatingPanel = true,
  layoutClassName,
  className,
  ...props
}: BlogPageProps) {
  const hasTOC = Boolean(toc?.length) || dynamicToc || reserveToc;
  const hasArticles = articleNav !== "none" && posts.length > 0 && currentUrl.length > 0;
  const hasDesktopSidebar = hasTOC || hasArticles;
  const article = (
    <article
      {...props}
      className={cn(
        "flex w-full max-w-(--site-blog-reading-width) flex-col gap-6 px-4 py-8",
        hasDesktopSidebar ? "min-w-0 pb-24 xl:pb-8" : "mx-auto",
        !hasDesktopSidebar && layoutClassName,
        className,
      )}
    />
  );
  if (!hasTOC && !hasArticles) return article;

  const articleRail = (
    <BlogSidebar
      locale={locale}
      posts={posts}
      related={related}
      currentUrl={currentUrl}
      defaultTab={articleNavDefaultTab}
      mode="articles"
      reserveToc={reserveToc}
    />
  );
  const tabbedSidebar = (
    <BlogSidebar
      locale={locale}
      posts={posts}
      related={related}
      currentUrl={currentUrl}
      defaultTab={articleNavDefaultTab}
      mode="tab"
      reserveToc={reserveToc}
    />
  );
  const tocSidebar = hasTOC ? (
    <BlogTOCSidebar
      locale={locale}
      reserve={reserveToc}
      className="hidden xl:sticky xl:top-8 xl:block xl:pt-8"
    />
  ) : null;

  return (
    <>
      <div
        className={cn(
          "mx-auto flex w-full items-start justify-center max-md:px-4",
          articleNav === "left" ? "gap-6 2xl:pe-4" : "gap-8 xl:pe-4",
          layoutClassName,
        )}
      >
        {articleNav === "left" && hasArticles && (
          <div className="hidden 2xl:sticky 2xl:top-8 2xl:block 2xl:pt-8">{articleRail}</div>
        )}

        {article}

        {hasArticles && articleNav === "right" && (
          <div className="hidden xl:sticky xl:top-8 xl:block xl:pt-8">{tabbedSidebar}</div>
        )}

        {hasArticles && articleNav === "left" && (
          <>
            <div className="hidden xl:sticky xl:top-8 xl:block xl:pt-8 2xl:hidden">
              {tabbedSidebar}
            </div>
            <div className="hidden 2xl:sticky 2xl:top-8 2xl:block 2xl:pt-8">
              <BlogTOCSidebar locale={locale} reserve={reserveToc} />
            </div>
          </>
        )}

        {!hasArticles && tocSidebar}
      </div>

      {floatingPanel && (
        <BlogPanel
          locale={locale}
          posts={posts}
          related={related}
          currentUrl={currentUrl}
          articleNavEnabled={hasArticles}
        />
      )}
    </>
  );
}

/** the header at the top of blog pages */
export function BlogHeader(props: ComponentProps<"div">) {
  return (
    <div
      {...props}
      className={cn(
        "blog-header flex flex-col items-start gap-4 rounded-2xl border-b bg-fd-secondary/25 px-4 pt-3.5 pb-6 text-fd-card-foreground",
        props.className,
      )}
    />
  );
}

export function BlogBackLink({ children = "Back to Blog", ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      className={cn(
        "inline-flex items-center gap-2 text-sm text-fd-muted-foreground transition-colors hover:text-fd-accent-foreground",
        props.className,
      )}
    >
      <ArrowLeftIcon className="size-3.5" />
      {children}
    </Link>
  );
}

export function BlogTitle(props: ComponentProps<"h1">) {
  return <h1 {...props} className={cn("blog-title", props.className)} />;
}

export function BlogDescription(props: ComponentProps<"p">) {
  return (
    <p
      {...props}
      className={cn("blog-description text-fd-muted-foreground empty:hidden", props.className)}
    />
  );
}

export function BlogAuthors({
  authors,
  avatars,
  className,
  ...props
}: ComponentProps<"div"> & { authors: BlogAuthor[]; avatars?: ReactNode[] }) {
  return (
    <div {...props} className={cn("flex flex-row flex-wrap gap-x-6 gap-y-2", className)}>
      {authors.map((author, index) => {
        const avatar = avatars ? (
          avatars[index]
        ) : (
          <BlogAuthorAvatar key={author.name} author={author} />
        );
        const content = (
          <>
            {avatar}
            <span className="flex flex-col leading-tight">
              <span className="font-medium">{author.name}</span>
              {author.title && (
                <span className="text-xs text-fd-muted-foreground">{author.title}</span>
              )}
            </span>
          </>
        );

        return author.url ? (
          <a
            key={author.name}
            href={author.url}
            className="inline-flex items-center gap-2 text-sm transition-colors hover:text-fd-primary"
          >
            {content}
          </a>
        ) : (
          <span key={author.name} className="inline-flex items-center gap-2 text-sm">
            {content}
          </span>
        );
      })}
    </div>
  );
}

export function BlogTags({
  tags,
  tagsUrl,
  tagsLabel,
  className,
  showMore = false,
  ...props
}: ComponentProps<"div"> & {
  tags: BlogTag[];
  tagsUrl: string;
  tagsLabel: string;
  showMore?: boolean;
}) {
  if (tags.length === 0) return;

  return (
    <div
      {...props}
      className={cn("blog-tags flex flex-row flex-wrap items-center gap-2", className)}
    >
      <Link
        href={tagsUrl}
        aria-label={tagsLabel}
        title={tagsLabel}
        className="-m-1 rounded-md p-1 text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-primary"
      >
        <TagIcon className="size-4" />
      </Link>
      {tags.map((tag, index) => (
        <Link
          key={tag.name}
          href={tag.url}
          prefetch={isTagPrefetchable(tag) ? undefined : false}
          data-blog-tag=""
          style={{ "--blog-tag-order": index } as CSSProperties}
          className="rounded-lg bg-fd-primary px-1.5 py-0.5 font-mono text-sm text-fd-primary-foreground"
        >
          {tag.name}
        </Link>
      ))}
      {showMore && (
        <Link
          href={tagsUrl}
          aria-label={tagsLabel}
          title={tagsLabel}
          data-blog-tag=""
          data-blog-tags-more=""
          hidden
          className="rounded-lg bg-fd-primary px-1.5 py-0.5 font-mono text-sm text-fd-primary-foreground"
        >
          …
        </Link>
      )}
    </div>
  );
}

export function BlogDate({
  date,
  ...props
}: Omit<ComponentProps<"time">, "children"> & { date: Date | string }) {
  const value = new Date(date);

  return (
    <time dateTime={value.toISOString()} {...props}>
      {dateFormat.format(value)}
    </time>
  );
}

/** adds typography styles */
export function BlogBody(props: ComponentProps<"div">) {
  return <div {...props} className={cn("blog-body prose min-w-0", props.className)} />;
}

/** links to the newer and older posts */
export function BlogPostNav({
  newer,
  older,
  className,
  ...props
}: ComponentProps<"nav"> & { newer?: BlogPost; older?: BlogPost }) {
  if (!newer && !older) return;

  return (
    <nav {...props} className={cn("grid gap-2 sm:grid-cols-2", className)}>
      {newer && (
        <PostLink post={newer}>
          <ChevronLeftIcon className="size-3.5 rtl:rotate-180" />
          Newer post
        </PostLink>
      )}
      {older && (
        <PostLink post={older} className="sm:col-start-2 sm:items-end">
          Older post
          <ChevronRightIcon className="size-3.5 rtl:rotate-180" />
        </PostLink>
      )}
    </nav>
  );
}

function PostLink({
  post,
  className,
  children,
}: {
  post: BlogPost;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={post.url}
      className={cn(
        "flex flex-col gap-1 rounded-xl border bg-fd-card p-4 text-fd-card-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
        className,
      )}
    >
      <span className="inline-flex items-center gap-1 text-xs text-fd-muted-foreground">
        {children}
      </span>
      <span className="font-medium">{post.title}</span>
    </Link>
  );
}

/** tags with their number of posts, see `getTags()` */
export function BlogTagCards({
  tags,
  className,
  ...props
}: ComponentProps<"div"> & { tags: (BlogTag & { count: number })[] }) {
  return (
    <div
      {...props}
      className={cn(
        "grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6",
        className,
      )}
    >
      {tags.map((tag) => (
        <Link
          key={tag.name}
          href={tag.url}
          prefetch={isTagPrefetchable(tag) ? undefined : false}
          className="flex flex-row items-center gap-2 rounded-lg border bg-fd-card px-2 py-1 font-mono text-fd-card-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
        >
          <TagIcon className="size-3.5 shrink-0 text-fd-muted-foreground" />
          <span className="font-medium">{tag.name}</span>
          <span className="ms-auto text-sm text-fd-muted-foreground">{tag.count}</span>
        </Link>
      ))}
    </div>
  );
}
