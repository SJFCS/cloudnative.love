import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import {
  type GitHubContentSource,
  getContentSourceDirectory,
  getGitHubContentRepository,
  getGitHubContentSource,
  getGitHubFileUrl,
  getGitHubRepository,
} from "./github";
import { toSourceContentPath } from "./staged-content";

export interface GitFileInfo {
  hash?: string;
  shortHash?: string;
  date?: string;
  editUrl: string;
  commitUrl?: string;
}

interface GitCommit {
  hash: string;
  date: string;
}

interface LocatedGitCommit extends GitCommit {
  repositoryUrl: string;
}

const productionCache = new Map<string, GitFileInfo | null>();
const gitRootCache = new Map<string, string | null>();

export function getGitFileInfo(
  absolutePath: string | undefined,
  source?: GitHubContentSource,
): GitFileInfo | null {
  absolutePath = toSourceContentPath(absolutePath);
  if (!absolutePath) return null;

  const contentSource = source ?? getGitHubContentSource(absolutePath);
  if (!contentSource) return null;

  const cacheKey = `${contentSource}:${absolutePath}`;
  const cached = productionCache.get(cacheKey);
  if (process.env.NODE_ENV === "production" && cached !== undefined) return cached;

  const info = readGitFileInfo(absolutePath, contentSource);
  if (process.env.NODE_ENV === "production") productionCache.set(cacheKey, info);
  return info;
}

function readGitFileInfo(absolutePath: string, source: GitHubContentSource): GitFileInfo | null {
  const editUrl = getGitHubFileUrl(absolutePath, "edit", source);
  if (!editUrl) return null;

  const commit = readContentSourceCommit(absolutePath, source) ?? readSiteCommit(absolutePath);
  if (!commit) return { editUrl };

  return {
    hash: commit.hash,
    shortHash: commit.hash.slice(0, 7),
    date: commit.date,
    editUrl,
    commitUrl: `${commit.repositoryUrl}/commit/${commit.hash}`,
  };
}

function readContentSourceCommit(
  absolutePath: string,
  source: GitHubContentSource,
): LocatedGitCommit | null {
  const sourceDirectory = getContentSourceDirectory(source);
  const sourcePath = relative(sourceDirectory, absolutePath);
  if (isOutsideRelativePath(sourcePath)) return null;

  const sourceRoot = getGitRoot(sourceDirectory);
  if (!sourceRoot) return null;

  const commit = readGitCommit(sourceDirectory, sourcePath);
  if (!commit) return null;

  const siteRoot = getGitRoot(process.cwd());
  const repositoryUrl =
    siteRoot === sourceRoot ? getGitHubRepository().url : getGitHubContentRepository(source).url;

  return { ...commit, repositoryUrl };
}

function readSiteCommit(absolutePath: string): LocatedGitCommit | null {
  const repositoryUrl = getGitHubRepository().url;
  const siteDirectory = process.cwd();
  const sitePath = relative(siteDirectory, absolutePath);
  if (isOutsideRelativePath(sitePath)) return null;

  const commit = readGitCommit(siteDirectory, sitePath);
  return commit ? { ...commit, repositoryUrl } : null;
}

function readGitCommit(directory: string, filePath: string): GitCommit | null {
  try {
    const output = execFileSync("git", ["log", "-1", "--format=%H%n%cs", "--", filePath], {
      cwd: directory,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const [hash, date] = output.split("\n");
    if (!hash || !date || !/^[0-9a-f]{40}$/.test(hash)) return null;

    return { hash, date };
  } catch {
    return null;
  }
}

function getGitRoot(directory: string): string | null {
  if (gitRootCache.has(directory)) return gitRootCache.get(directory) ?? null;

  try {
    const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: directory,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (!root) {
      gitRootCache.set(directory, null);
      return null;
    }

    const normalized = normalizePath(resolve(root));
    gitRootCache.set(directory, normalized);
    return normalized;
  } catch {
    gitRootCache.set(directory, null);
    return null;
  }
}

function normalizePath(path: string) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

function isOutsideRelativePath(path: string) {
  return (
    !path ||
    isAbsolute(path) ||
    path === ".." ||
    path.startsWith(`..${sep}`) ||
    path === "." ||
    path.startsWith(`.${sep}`)
  );
}
