import { llms, loader } from "fumadocs-core/source";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { defineCollections, defineDocs } from "fumadocs-mdx/macro";
import { i18n } from "@/lib/i18n";
import { type BlogAuthor, blogPageSchema } from "./blog";
import { resolveIconifyIcon } from "./iconify";
import { docsRoute } from "./shared";

const docs = defineDocs({
  dir: "content/docs",
  docs: {
    schema: pageSchema,
  },
  meta: {
    schema: metaSchema,
  },
});

const blog = defineCollections({
  type: "doc",
  dir: "content/blog",
  schema: blogPageSchema,
});

// See https://fumadocs.dev/docs/headless/source-api for more info
export const source = loader({
  baseUrl: docsRoute,
  source: docs.toFumadocsSource(),
  i18n,
  icon: resolveIconifyIcon,
  slugs(_file, next) {
    const slugs = next();
    if (slugs.at(-1)?.toLowerCase() === "readme") slugs.pop();
    return slugs;
  },
});

export const blogSource = loader({
  baseUrl: "/blog",
  source: blog.toFumadocsSource(),
  i18n,
});

export const blogAuthors: Record<string, BlogAuthor> = {
  cloudnative: {
    name: "CloudNative Love",
    title: "Maintainer",
    url: "https://cloudnative.love",
  },
};

export const docsLlms = llms(source, {
  renderPage: async (page) => `# ${page.data.title} (${page.url})

${await page.data.getText("processed")}`,
});
