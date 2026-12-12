import { z } from "zod";

export const authorSchema = z.object({
  name: z.string().min(1),
  title: z.string().optional(),
  url: z.string().optional(),
  image: z.string().optional(),
  icon: z.string().optional(),
});

export type BlogAuthor = z.infer<typeof authorSchema>;

export interface BlogAuthorRegistry {
  byName: Record<string, BlogAuthor>;
  defaultAuthors: BlogAuthor[];
}

export const authorsFileSchema = z.object({
  defaultAuthors: z.array(authorSchema).optional(),
  authors: z.array(authorSchema),
});

type AuthorsFile = z.infer<typeof authorsFileSchema>;

export function createBlogAuthorRegistry(config: AuthorsFile): BlogAuthorRegistry {
  const { authors, defaultAuthors: defaultAuthorEntries } = config;
  const entries: Record<string, BlogAuthor> = {};

  for (const author of authors) {
    const value: BlogAuthor = {
      name: author.name,
      title: author.title,
      url: author.url,
      image: author.image,
      icon: author.icon,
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
      icon: entry.icon ?? author.icon,
    };
  });

  return { byName: entries, defaultAuthors };
}
