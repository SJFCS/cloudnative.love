const githubRepoPartPattern = /^[A-Za-z0-9_.-]+$/;

function isValidRepoPart(value: string) {
  return githubRepoPartPattern.test(value) && value !== "." && value !== "..";
}

export function normalizeGithubRepo(value: string): string | null {
  let input = value.trim();
  if (!input) return null;

  if (/^git@github\.com:/i.test(input)) {
    input = input.replace(/^git@github\.com:/i, "https://github.com/");
  } else if (input.startsWith("//")) {
    input = `https:${input}`;
  } else if (/^(?:www\.)?github\.com\//i.test(input)) {
    input = `https://${input}`;
  }

  let candidate = input;
  if (/^https?:\/\//i.test(input)) {
    try {
      const url = new URL(input);
      if (
        url.hostname.toLowerCase() !== "github.com" &&
        url.hostname.toLowerCase() !== "www.github.com"
      ) {
        return null;
      }
      candidate = url.pathname;
    } catch {
      return null;
    }
  }

  const [owner, repoSegment] = candidate.split("/").filter(Boolean);
  if (!owner || !repoSegment) return null;

  const repo = repoSegment.replace(/\.git$/i, "");
  if (!isValidRepoPart(owner) || !isValidRepoPart(repo)) return null;

  return `${owner}/${repo}`;
}
