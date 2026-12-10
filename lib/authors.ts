import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

export const authorSchema = z.object({
  name: z.string().min(1),
  title: z.string().optional(),
  url: z.string().optional(),
  image: z.string().optional(),
});

export type BlogAuthor = z.infer<typeof authorSchema>;

export interface BlogAuthorRegistry {
  byName: Record<string, BlogAuthor>;
  defaultAuthors: BlogAuthor[];
}

const authorsFileSchema = z.object({
  defaultAuthors: z.array(authorSchema).optional(),
  authors: z.array(authorSchema),
});

let productionCache: BlogAuthorRegistry | undefined;

export function getBlogAuthorRegistry(): BlogAuthorRegistry {
  if (productionCache) return productionCache;

  const file = join(process.cwd(), "content/authors.yaml");
  const { authors, defaultAuthors: defaultAuthorEntries } = authorsFileSchema.parse(
    parse(readFileSync(file, "utf8")),
  );
  const entries: Record<string, BlogAuthor> = {};

  for (const author of authors) {
    const value: BlogAuthor = {
      name: author.name,
      title: author.title,
      url: author.url,
      image: author.image,
    };
    entries[author.name] = value;
    entries[author.name.toLowerCase()] = value;
  }

  const defaultAuthors = (defaultAuthorEntries ?? []).map((entry) => {
    const author = entries[entry.name] ?? entries[entry.name.toLowerCase()];
    if (!author) {
      throw new Error(
        `content/authors.yaml: defaultAuthors entry "${entry.name}" does not match any author name`,
      );
    }

    return {
      name: entry.name,
      title: entry.title ?? author.title,
      url: entry.url ?? author.url,
      image: entry.image ?? author.image,
    };
  });

  const registry = { byName: entries, defaultAuthors };
  if (process.env.NODE_ENV === "production") productionCache = registry;
  return registry;
}
