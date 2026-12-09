import Link from "next/link";
import { i18n } from "@/lib/i18n";

export function generateStaticParams() {
  return i18n.languages.map((lang) => ({ lang }));
}

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  const docsHref = lang === i18n.defaultLanguage ? "/docs" : `/${lang}/docs`;
  const blogHref = lang === i18n.defaultLanguage ? "/blog" : `/${lang}/blog`;
  const copy =
    lang === "zh"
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

  return (
    <div className="flex flex-col justify-center text-center flex-1">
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
  );
}
