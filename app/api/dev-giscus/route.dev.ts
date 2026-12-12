import { getContentConfigFromDisk } from "@/lib/content-config-node";
import { fetchGiscusGithubMetadata, GiscusGithubError } from "@/lib/giscus-github";
import { normalizeGithubRepo } from "@/lib/github-repo";

export const runtime = "nodejs";

function unavailable() {
  return Response.json({ error: "Not available" }, { status: 404 });
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return unavailable();

  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return Response.json({ error: "Expected an object" }, { status: 400 });
  }

  const body = value as Record<string, unknown>;
  if (typeof body.repo !== "string" || !normalizeGithubRepo(body.repo)) {
    return Response.json(
      { error: "Expected a GitHub repository in owner/name format" },
      { status: 400 },
    );
  }

  const category =
    typeof body.category === "string"
      ? body.category
      : getContentConfigFromDisk().site.giscus.category;

  try {
    return Response.json(await fetchGiscusGithubMetadata(body.repo, category));
  } catch (error) {
    if (error instanceof GiscusGithubError) {
      return Response.json({ error: error.message, code: error.code }, { status: 422 });
    }
    console.error("Failed to look up Giscus metadata", error);
    return Response.json({ error: "Failed to look up Giscus metadata" }, { status: 500 });
  }
}
