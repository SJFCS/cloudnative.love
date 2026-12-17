import { isAbsolute, relative, resolve, sep } from "node:path";
import { getContentConfig } from "./content-config";
import { toSourceContentPath } from "./staged-content";

export type GitHubContentSource = "docs" | "blog";
export type GitHubFileMode = "blob" | "edit";

export interface GitHubRepository {
  url: string;
  owner: string;
  repo: string;
  branch: string;
}

export interface GitHubContentRepository extends GitHubRepository {
  repoPath: string;
}

const defaultContentSourcePaths: Record<GitHubContentSource, string> = {
  docs: "content/docs",
  blog: "content/blog",
};

const contentSources: GitHubContentSource[] = ["docs", "blog"];

function parseGitHubRepository(url: string, branch: string): GitHubRepository {
  const parsed = new URL(url);
  const [owner, rawRepo] = parsed.pathname.split("/").filter(Boolean);
  const repo = rawRepo.replace(/\.git$/, "");

  return {
    url: `https://github.com/${owner}/${repo}`,
    owner,
    repo,
    branch,
  };
}

export function getGitHubRepository(): GitHubRepository {
  const { url, branch } = getContentConfig().site.github;
  return parseGitHubRepository(url, branch);
}

export function getGitHubContentRepository(source: GitHubContentSource): GitHubContentRepository {
  const { site } = getContentConfig();
  const configured = site.contentSources?.[source];
  const repository = parseGitHubRepository(
    configured?.repo ?? site.github.url,
    configured?.branch ?? site.github.branch,
  );

  return {
    ...repository,
    repoPath: configured?.repoPath ?? defaultContentSourcePaths[source],
  };
}

export function getContentSourceDirectory(source: GitHubContentSource): string {
  return resolve(process.cwd(), defaultContentSourcePaths[source]);
}

export function getGitHubContentSource(
  absolutePath: string | undefined,
): GitHubContentSource | undefined {
  return contentSources.find(
    (source) => getContentSourceRelativePath(absolutePath, source) !== null,
  );
}

export function getGitHubFileUrl(
  absolutePath: string | undefined,
  mode: GitHubFileMode,
  source: GitHubContentSource,
): string | null {
  const relativePath = getContentSourceRelativePath(absolutePath, source);
  if (!relativePath) return null;

  const repository = getGitHubContentRepository(source);
  const repoFilePath = joinGitHubPath(repository.repoPath, relativePath);
  if (!repoFilePath) return null;

  return `${repository.url}/${mode}/${encodePath(repository.branch)}/${repoFilePath}`;
}

function getContentSourceRelativePath(
  absolutePath: string | undefined,
  source: GitHubContentSource,
): string | null {
  const sourcePath = toSourceContentPath(absolutePath);
  if (!sourcePath) return null;

  const relativePath = relative(getContentSourceDirectory(source), resolve(sourcePath));
  if (isOutsideRelativePath(relativePath)) return null;

  return relativePath.split(sep).join("/");
}

function isOutsideRelativePath(path: string) {
  return !path || isAbsolute(path) || path === ".." || path.startsWith(`..${sep}`);
}

function joinGitHubPath(...parts: string[]) {
  return parts
    .flatMap((part) => part.split("/"))
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
}

function encodePath(path: string) {
  return path.split("/").map(encodeURIComponent).join("/");
}
