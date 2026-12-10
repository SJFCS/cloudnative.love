import { execFileSync } from "node:child_process";
import { isAbsolute, relative, sep } from "node:path";
import { gitConfig } from "./shared";

export interface GitFileInfo {
  hash: string;
  shortHash: string;
  date: string;
  editUrl: string;
  commitUrl: string;
}

const productionCache = new Map<string, GitFileInfo | null>();

export function getGitFileInfo(absolutePath: string | undefined): GitFileInfo | null {
  if (!absolutePath) return null;

  const cached = productionCache.get(absolutePath);
  if (process.env.NODE_ENV === "production" && cached !== undefined) return cached;

  const info = readGitFileInfo(absolutePath);
  if (process.env.NODE_ENV === "production") productionCache.set(absolutePath, info);
  return info;
}

function readGitFileInfo(absolutePath: string): GitFileInfo | null {
  try {
    const relativePath = relative(process.cwd(), absolutePath);
    if (
      !relativePath ||
      isAbsolute(relativePath) ||
      relativePath === ".." ||
      relativePath.startsWith(`..${sep}`)
    ) {
      return null;
    }

    const output = execFileSync("git", ["log", "-1", "--format=%H%n%cs", "--", relativePath], {
      cwd: process.cwd(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const [hash, date] = output.split("\n");
    if (!hash || !date || !/^[0-9a-f]{40}$/.test(hash)) return null;

    const repoPath = relativePath.split(sep).map(encodeURIComponent).join("/");
    const repoUrl = `https://github.com/${gitConfig.user}/${gitConfig.repo}`;

    return {
      hash,
      shortHash: hash.slice(0, 7),
      date,
      editUrl: `${repoUrl}/edit/${gitConfig.branch}/${repoPath}`,
      commitUrl: `${repoUrl}/commit/${hash}`,
    };
  } catch {
    return null;
  }
}
