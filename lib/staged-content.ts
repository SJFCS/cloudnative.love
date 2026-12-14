import { isAbsolute, relative, resolve, sep } from "node:path";

export const STAGED_CONTENT_DIR = ".sealed/content";
export const STAGED_DOCS_DIR = ".sealed/content/docs";
export const STAGED_BLOG_DIR = ".sealed/content/blog";

export function toSourceContentPath(absolutePath: string | undefined): string | undefined {
  if (!absolutePath) return undefined;

  const projectRoot = resolve(process.cwd());
  const stagedRoot = resolve(projectRoot, STAGED_CONTENT_DIR);
  const resolvedPath = resolve(absolutePath);
  if (!isInside(stagedRoot, resolvedPath)) return resolvedPath;

  return resolve(projectRoot, "content", relative(stagedRoot, resolvedPath));
}

function isInside(root: string, path: string): boolean {
  const relativePath = relative(root, path);
  return (
    relativePath === "" ||
    (relativePath !== ".." && !relativePath.startsWith(`..${sep}`) && !isAbsolute(relativePath))
  );
}
