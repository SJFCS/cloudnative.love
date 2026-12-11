import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { z } from "zod";
import { authorSchema } from "../authors";
import { articleNavPlacements } from "../blog-navigation-shared";

/** The subset of folder metadata that can live on an index/readme page. */
export const folderPageSchema = metaSchema.pick({
  root: true,
  defaultOpen: true,
  collapsible: true,
  pages: true,
  pagesIndex: true,
});

export type FolderPageData = z.output<typeof folderPageSchema>;

const commonPageSchema = pageSchema.extend({
  image: z.string().optional(),
  hide_table_of_contents: z.boolean().optional(),
  slug: z.string().trim().min(1).optional(),
});

export const docsPageSchema = commonPageSchema.extend({
  sidebar_label: z.string().trim().min(1).optional(),
  sidebar_position: z.number().optional(),
  displayed_sidebar: z.string().optional(),
  folder: folderPageSchema.optional(),
});

export const blogPageSchema = commonPageSchema.extend({
  date: z.coerce.date().optional(),
  tags: z.array(z.string()).optional(),
  authors: z.array(authorSchema).optional(),
  pin: z.number().finite().optional(),
  article_nav: z.enum(articleNavPlacements).optional(),
});
