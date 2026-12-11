import rawAuthors from "../content/authors.yaml";
import { authorsFileSchema, type BlogAuthorRegistry, createBlogAuthorRegistry } from "./authors";

const registry: BlogAuthorRegistry = createBlogAuthorRegistry(authorsFileSchema.parse(rawAuthors));

export function getBlogAuthorRegistry(): BlogAuthorRegistry {
  return registry;
}
