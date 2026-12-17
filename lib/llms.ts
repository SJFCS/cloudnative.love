import { getBlogAuthorRegistry } from "./authors-config";
import { getPosts } from "./blog";
import { getContentConfig } from "./content-config";
import { i18n } from "./i18n";
import { resolveLocalizedText } from "./localized-text";
import { blogLlms, blogSource, docsLlms } from "./source";

function markdownLink(title: string, url: string) {
  return `[${title.replace(/([[\]])/g, "\\$1")}](${url.replace(/([()])/g, "\\$1")})`;
}

function renderBlogIndex(lang: string) {
  const posts = getPosts(blogSource.getPages(lang), getBlogAuthorRegistry());
  const blogTitle = resolveLocalizedText(getContentConfig().blog.seo.title, lang);
  const lines = [`# ${blogTitle}`, ""];

  for (const post of posts) {
    const url = `/llms.mdx${post.url}.md`;
    const link = markdownLink(post.title, url);
    lines.push(post.description ? `- ${link}: ${post.description}` : `- ${link}`);
  }

  return lines.join("\n");
}

export async function renderLlmsIndex() {
  const docs = await docsLlms.index();
  const blog = i18n.languages.map(renderBlogIndex).join("\n\n");
  return `${docs}\n\n${blog}\n`;
}

export async function renderLlmsFull() {
  const docs = await docsLlms.full();
  const blog = await blogLlms.full();
  return `${docs}\n\n${blog}\n`;
}
