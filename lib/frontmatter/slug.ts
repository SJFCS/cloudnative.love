export function parseContentSlug(value: unknown): string[] | undefined {
  if (value === undefined) return;
  if (typeof value !== "string") throw new Error("Frontmatter slug must be a string.");

  const normalized = value.trim().replace(/^\/+|\/+$/g, "");
  if (!normalized) throw new Error("Frontmatter slug must contain at least one path segment.");

  const slugs = normalized.split("/");
  for (const slug of slugs) {
    if (!slug) throw new Error(`Frontmatter slug "${value}" contains an empty path segment.`);
    if (slug === "." || slug === "..") {
      throw new Error(`Frontmatter slug "${value}" cannot contain "." or ".." segments.`);
    }
    if (slug.includes("\\") || slug.includes("?") || slug.includes("#")) {
      throw new Error(`Frontmatter slug "${value}" must be a plain URL path.`);
    }
    if (/\.(md|mdx)$/i.test(slug)) {
      throw new Error(`Frontmatter slug "${value}" must not include a Markdown extension.`);
    }
  }

  return slugs.map((slug) => encodeURI(slug));
}
