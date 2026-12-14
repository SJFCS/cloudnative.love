import { execFileSync } from "node:child_process";
import { getGitHubFileUrl, getGitHubRepository } from "./github";
import { toSourceContentPath } from "./staged-content";

export interface GitFileInfo {
  hash?: string;
  shortHash?: string;
  date?: string;
  editUrl: string;
  commitUrl?: string;
}

const productionCache = new Map<string, GitFileInfo | null>();

export function getGitFileInfo(absolutePath: string | undefined): GitFileInfo | null {
  absolutePath = toSourceContentPath(absolutePath);
  if (!absolutePath) return null;

  const cached = productionCache.get(absolutePath);
  if (process.env.NODE_ENV === "production" && cached !== undefined) return cached;

  const info = readGitFileInfo(absolutePath);
  if (process.env.NODE_ENV === "production") productionCache.set(absolutePath, info);
  return info;
}

function readGitFileInfo(absolutePath: string): GitFileInfo | null {
  try {
    const editUrl = getGitHubFileUrl(absolutePath, "edit");
    if (!editUrl) return null;

    const output = execFileSync("git", ["log", "-1", "--format=%H%n%cs", "--", absolutePath], {
      cwd: process.cwd(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const [hash, date] = output.split("\n");
    if (!hash || !date || !/^[0-9a-f]{40}$/.test(hash)) return { editUrl };

    const repository = getGitHubRepository();

    return {
      hash,
      shortHash: hash.slice(0, 7),
      date,
      editUrl,
      commitUrl: `${repository.url}/commit/${hash}`,
    };
  } catch {
    return null;
  }
}
