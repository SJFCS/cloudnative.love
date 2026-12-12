import { normalizeGithubRepo } from "./github-repo";

export type GiscusGithubMetadata = {
  repo: string;
  repoId: string;
  categoryId: string;
  source: "graphql" | "rest";
};

export type GiscusGithubErrorCode = "discussions_disabled";

export class GiscusGithubError extends Error {
  code?: GiscusGithubErrorCode;

  constructor(message: string, code?: GiscusGithubErrorCode) {
    super(message);
    this.code = code;
  }
}

const githubApiHeaders = {
  Accept: "application/vnd.github+json",
  "User-Agent": "cloudnative-love-dev",
  "X-GitHub-Api-Version": "2022-11-28",
};

function getGithubToken() {
  return process.env.GITHUB_TOKEN?.trim() || process.env.GH_TOKEN?.trim() || "";
}

function authorizationHeaders(token: string) {
  return token ? { ...githubApiHeaders, Authorization: `Bearer ${token}` } : githubApiHeaders;
}

async function requestGithub(url: string, init?: RequestInit) {
  try {
    return await fetch(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new GiscusGithubError("GitHub request timed out");
    }
    throw new GiscusGithubError("Could not connect to GitHub");
  }
}

async function fetchWithGraphql(
  repo: string,
  category: string,
  token: string,
): Promise<GiscusGithubMetadata | null> {
  const [owner, name] = repo.split("/");
  const response = await requestGithub("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      ...authorizationHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query: `query GiscusRepository($owner: String!, $name: String!) {
        repository(owner: $owner, name: $name) {
          id
          hasDiscussionsEnabled
          discussionCategories(first: 100) {
            nodes {
              id
              name
            }
          }
        }
      }`,
      variables: { owner, name },
    }),
  });

  if (!response.ok) return null;

  const payload = (await response.json()) as {
    data?: {
      repository?: {
        id?: string;
        hasDiscussionsEnabled?: boolean;
        discussionCategories?: {
          nodes?: { id?: string; name?: string }[];
        };
      } | null;
    };
    errors?: { message?: string }[];
  };
  const repository = payload.data?.repository;
  if (!repository?.id || !Array.isArray(repository.discussionCategories?.nodes)) return null;
  if (repository.hasDiscussionsEnabled === false) {
    throw new GiscusGithubError(
      "GitHub Discussions are disabled for this repository",
      "discussions_disabled",
    );
  }

  const categories = repository.discussionCategories.nodes.filter(
    (item): item is { id: string; name: string } =>
      typeof item.id === "string" && typeof item.name === "string",
  );
  const matched = categories.find((item) => item.name.toLowerCase() === category.toLowerCase());
  if (!matched) {
    throw new GiscusGithubError(
      `Discussion category "${category}" was not found. Available categories: ${categories
        .map((item) => item.name)
        .join(", ")}`,
    );
  }

  return {
    repo,
    repoId: repository.id,
    categoryId: matched.id,
    source: "graphql",
  };
}

async function fetchWithRest(
  repo: string,
  category: string,
  token: string,
): Promise<GiscusGithubMetadata> {
  const headers = authorizationHeaders(token);
  const repositoryResponse = await requestGithub(`https://api.github.com/repos/${repo}`, {
    headers,
  });

  if (repositoryResponse.status === 404) {
    throw new GiscusGithubError("GitHub repository was not found or is not public");
  }
  if (repositoryResponse.status === 403) {
    throw new GiscusGithubError("GitHub API rate limit exceeded; set GITHUB_TOKEN and retry");
  }
  if (!repositoryResponse.ok) {
    throw new GiscusGithubError(`GitHub repository request failed (${repositoryResponse.status})`);
  }

  const repository = (await repositoryResponse.json()) as {
    has_discussions?: boolean;
    id?: number;
    node_id?: string;
  };
  if (!repository.node_id) {
    throw new GiscusGithubError("GitHub did not return a repository node id");
  }
  if (repository.has_discussions === false) {
    throw new GiscusGithubError(
      "GitHub Discussions are disabled for this repository",
      "discussions_disabled",
    );
  }

  const discussionsUrl =
    typeof repository.id === "number"
      ? `https://api.github.com/repositories/${repository.id}/discussions?per_page=100`
      : `https://api.github.com/repos/${repo}/discussions?per_page=100`;
  const discussionsResponse = await requestGithub(discussionsUrl, { headers });
  if (discussionsResponse.status === 403) {
    throw new GiscusGithubError("GitHub API rate limit exceeded; set GITHUB_TOKEN and retry");
  }
  if (!discussionsResponse.ok) {
    throw new GiscusGithubError(
      `GitHub discussions request failed (${discussionsResponse.status})`,
    );
  }

  const discussions = (await discussionsResponse.json()) as {
    category?: { name?: string; node_id?: string };
  }[];
  if (!Array.isArray(discussions)) {
    throw new GiscusGithubError("GitHub returned an invalid discussions response");
  }

  const categories = new Map<string, { id: string; name: string }>();
  for (const discussion of discussions) {
    const name = discussion.category?.name;
    const id = discussion.category?.node_id;
    if (typeof name === "string" && typeof id === "string") {
      categories.set(name.toLowerCase(), { id, name });
    }
  }
  const matched = categories.get(category.toLowerCase());
  if (!matched) {
    const available = [...categories.values()].map((item) => item.name);
    throw new GiscusGithubError(
      available.length
        ? `Discussion category "${category}" was not found. Available categories: ${available.join(", ")}`
        : `Could not discover discussion categories. Set GITHUB_TOKEN or create a discussion in "${category}" first.`,
    );
  }

  return {
    repo,
    repoId: repository.node_id,
    categoryId: matched.id,
    source: "rest",
  };
}

export async function fetchGiscusGithubMetadata(
  repoValue: string,
  categoryValue: string,
): Promise<GiscusGithubMetadata> {
  const repo = normalizeGithubRepo(repoValue);
  const category = categoryValue.trim();
  if (!repo) throw new GiscusGithubError("Expected a GitHub repository in owner/name format");
  if (!category) throw new GiscusGithubError("Giscus discussion category is empty");

  const token = getGithubToken();
  if (token) {
    const graphqlResult = await fetchWithGraphql(repo, category, token);
    if (graphqlResult) return graphqlResult;
  }

  return fetchWithRest(repo, category, token);
}
