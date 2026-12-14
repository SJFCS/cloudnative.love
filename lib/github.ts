import { isAbsolute, relative, sep } from "node:path";
import { getContentConfig } from "./content-config";
import { toSourceContentPath } from "./staged-content";

export interface GitHubRepository {
  url: string;
  owner: string;
  repo: string;
  branch: string;
}

export function getGitHubRepository(): GitHubRepository {
  const { url, branch } = getContentConfig().site.github;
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

export function getGitHubFileUrl(
  absolutePath: string | undefined,
  mode: "blob" | "edit",
): string | null {
  const repoPath = getRepoRelativePath(absolutePath);
  if (!repoPath) return null;

  const repository = getGitHubRepository();
  return `${repository.url}/${mode}/${encodePath(repository.branch)}/${repoPath}`;
}

export function getRepoRelativePath(absolutePath: string | undefined): string | null {
  const sourcePath = toSourceContentPath(absolutePath);
  if (!sourcePath) return null;

  const relativePath = relative(process.cwd(), sourcePath);
  if (
    !relativePath ||
    isAbsolute(relativePath) ||
    relativePath === ".." ||
    relativePath.startsWith(`..${sep}`)
  ) {
    return null;
  }

  return relativePath.split(sep).map(encodeURIComponent).join("/");
}

function encodePath(path: string) {
  return path.split("/").map(encodeURIComponent).join("/");
}
