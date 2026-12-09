import Link from "next/link";
import { i18n } from "@/lib/i18n";

export function generateStaticParams() {
  return i18n.languages.map((lang) => ({ lang }));
}

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  const docsHref = lang === i18n.defaultLanguage ? "/docs" : `/${lang}/docs`;
  const copy =
    lang === "zh"
      ? {
          title: "你好，世界",
          description: "打开文档，开始了解这个站点。",
          link: "阅读文档",
        }
      : {
          title: "Hello World",
          description: "Open the documentation to get started.",
          link: "Read the docs",
        };

  return (
    <div className="flex flex-col justify-center text-center flex-1">
      <h1 className="text-2xl font-bold mb-4">{copy.title}</h1>
      <p>
        {copy.description}{" "}
        <Link href={docsHref} className="font-medium underline">
          {copy.link}
        </Link>
      </p>
    </div>
  );
}
