import { createI18nMiddleware } from "fumadocs-core/i18n/middleware";
import { isMarkdownPreferred, rewritePath } from "fumadocs-core/negotiation";
import { type NextFetchEvent, type NextRequest, NextResponse } from "next/server";
import { i18n } from "@/lib/i18n";
import { docsRoute } from "@/lib/shared";

const i18nMiddleware = createI18nMiddleware(i18n);

const markdownRewrites = i18n.languages.map((locale) => {
  const prefix =
    i18n.hideLocale === "always" ||
    (i18n.hideLocale === "default-locale" && locale === i18n.defaultLanguage)
      ? ""
      : `/${locale}`;

  return rewritePath(`${prefix}${docsRoute}{/*path}`, `/llms.mdx${prefix}${docsRoute}{/*path}.md`)
    .rewrite;
});

function isPublicAsset(pathname: string) {
  return (
    pathname.startsWith("/brand/") || pathname.startsWith("/casts/") || pathname === "/icon.svg"
  );
}

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  const { pathname } = request.nextUrl;

  if (isPublicAsset(pathname)) return NextResponse.next();
  if (/\.(md|txt)$/.test(pathname)) return NextResponse.next();

  // files like `/docs/page.md` are served by the rewrites of the Next.js config
  let result: string | false = false;
  if (isMarkdownPreferred(request)) {
    for (const rewrite of markdownRewrites) {
      result = rewrite(pathname);
      if (result) break;
    }
  }

  if (result) {
    return NextResponse.rewrite(new URL(result, request.nextUrl), {
      // this URL has two representations, selected by `Accept`
      headers: { Vary: "Accept" },
    });
  }

  return i18nMiddleware(request, event);
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
