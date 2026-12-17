import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { z } from "zod";
import { authorSchema } from "../authors";
import { articleNavPlacements } from "../blog-navigation-shared";

/** The subset of folder metadata that can live on an index/readme page. */
export const folderPageSchema = metaSchema
  .pick({
    root: true,
    defaultOpen: true,
    collapsible: true,
    pages: true,
    pagesIndex: true,
  })
  .extend({
    metaOnly: z.boolean().optional(),
  });

export type FolderPageData = z.output<typeof folderPageSchema>;

const commonPageSchema = pageSchema.extend({
  image: z.string().optional(),
  hide_table_of_contents: z.boolean().optional(),
  slug: z.string().trim().min(1).optional(),
  encrypted: z
    .object({
      id: z
        .string()
        .regex(
          /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/,
          "Encrypted page IDs must contain 1–63 lowercase ASCII letters, digits, or inner hyphens.",
        ),
    })
    .strict()
    .optional(),
});

export const docsPageSchema = commonPageSchema.extend({
  sidebar_label: z.string().trim().min(1).optional(),
  sidebar_position: z.number().optional(),
  displayed_sidebar: z.string().optional(),
  folder: folderPageSchema.optional(),
});

const blogTagSchema = z
  .string()
  .min(1, "Blog tag must not be empty")
  .refine((tag) => tag === tag.trim(), "Blog tag must not have outer whitespace")
  .refine(
    (tag) => tag !== "." && tag !== ".." && !tag.includes("/"),
    "Blog tag must not contain path separators or be a dot segment",
  )
  .refine((tag) => !/\p{Cc}/u.test(tag), "Blog tag must not contain control characters");

export const blogPageSchema = commonPageSchema.extend({
  date: z.coerce.date().optional(),
  tags: z.array(blogTagSchema).optional(),
  authors: z.array(authorSchema).optional(),
  pin: z.number().finite().optional(),
  article_nav: z.enum(articleNavPlacements).optional(),
});
