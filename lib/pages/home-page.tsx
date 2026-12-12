import Link from "next/link";
import { SitePage } from "@/components/site-page";
import { i18n } from "@/lib/i18n";
import { createPageMetadata } from "@/lib/seo";

function getHomePath(lang: string) {
  return lang === i18n.defaultLanguage ? "/" : `/${lang}`;
}

function getHomeCopy(lang: string) {
  return lang === "zh"
    ? {
        title: "你好，世界",
        description: "从文档了解站点，或去博客看看最近的实践记录。",
        docsLink: "阅读文档",
        blogLink: "浏览博客",
      }
    : {
        title: "Hello World",
        description: "Read the documentation or catch up on the latest notes.",
        docsLink: "Read the docs",
        blogLink: "Read the blog",
      };
}

export function getHomeMetadata(lang: string) {
  const copy = getHomeCopy(lang);
  const languages = Object.fromEntries(i18n.languages.map((item) => [item, getHomePath(item)]));

  return createPageMetadata({
    lang,
    path: getHomePath(lang),
    title: copy.title,
    description: copy.description,
    languages,
  });
}

export function HomePageView({ lang }: { lang: string }) {
  const docsHref = lang === i18n.defaultLanguage ? "/docs" : `/${lang}/docs`;
  const blogHref = lang === i18n.defaultLanguage ? "/blog" : `/${lang}/blog`;
  const copy = getHomeCopy(lang);

  return (
    <SitePage panel="page">
      <div className="flex w-full flex-1 flex-col justify-center px-4 py-12 text-center">
        <h1 className="text-2xl font-bold mb-4">{copy.title}</h1>
        <p>
          {copy.description}{" "}
          <Link href={docsHref} className="font-medium underline">
            {copy.docsLink}
          </Link>{" "}
          ·{" "}
          <Link href={blogHref} className="font-medium underline">
            {copy.blogLink}
          </Link>
        </p>
      </div>
    </SitePage>
  );
}
