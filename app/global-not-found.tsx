import type { Metadata } from "next";
import { inter } from "@/lib/fonts";
import { i18n } from "@/lib/i18n";
import "./global.css";

const notFoundTranslationKeys = ["title", "description", "home"] as const;
const notFoundDefaultLanguage = i18n.defaultLanguage;

const notFoundTranslations = i18n
  .translations()
  .extend({ keys: notFoundTranslationKeys })
  .add({
    zh: {
      title: "页面不存在",
      description: "你访问的页面可能已被移动、删除，或者链接有误。",
      home: "返回首页",
    },
    en: {
      title: "Page not found",
      description: "The page may have been moved, deleted, or the link may be incorrect.",
      home: "Back home",
    },
  });

const fallbackCopy = {
  title: "Page not found",
  description: "The requested page does not exist.",
  home: "Back home",
};

const notFoundCopy = Object.fromEntries(
  i18n.languages.map((lang) => {
    const values = notFoundTranslations.get(lang);
    return [
      lang,
      {
        title: values?.title ?? fallbackCopy.title,
        description: values?.description ?? fallbackCopy.description,
        home: values?.home ?? fallbackCopy.home,
        href: lang === i18n.defaultLanguage ? "/" : `/${lang}/`,
      },
    ];
  }),
);

const notFoundStyle = [
  "[data-not-found-copy]{display:none}",
  ...i18n.languages.map(
    (lang) =>
      `html[data-not-found-language="${lang}"] [data-not-found-copy="${lang}"]{display:flex}`,
  ),
].join("\n");

const notFoundLocaleScript = `try {
  const languages = ${JSON.stringify(i18n.languages)};
  const defaultLanguage = ${JSON.stringify(notFoundDefaultLanguage)};
  const segment = location.pathname.split("/")[1];
  const language =
    languages.includes(segment) && segment !== defaultLanguage ? segment : defaultLanguage;
  document.documentElement.lang = language;
  document.documentElement.dataset.notFoundLanguage = language;
} catch {}`;

export const metadata: Metadata = {
  title: "404 · cloudnative.love",
};

export default function GlobalNotFound() {
  return (
    <html
      lang={notFoundDefaultLanguage}
      data-not-found-language={notFoundDefaultLanguage}
      className={inter.className}
    >
      <body className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <style>{notFoundStyle}</style>
        <script
          suppressHydrationWarning
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static path-based locale selection
          dangerouslySetInnerHTML={{ __html: notFoundLocaleScript }}
        />
        <p className="font-mono text-sm text-fd-muted-foreground">404</p>
        {Object.entries(notFoundCopy).map(([lang, copy]) => (
          <div
            key={lang}
            data-not-found-copy={lang}
            lang={lang === "zh" ? "zh-CN" : lang}
            className="flex-col items-center gap-4"
          >
            <h1 className="text-2xl font-bold">{copy.title}</h1>
            <p className="max-w-md text-fd-muted-foreground">{copy.description}</p>
            <a href={copy.href} className="font-medium text-fd-primary underline">
              {copy.home}
            </a>
          </div>
        ))}
      </body>
    </html>
  );
}
