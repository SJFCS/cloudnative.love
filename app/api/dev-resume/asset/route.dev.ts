import { isResumeFeatureEnabled } from "@/lib/content-config-node";
import { readResumeAsset } from "@/lib/resume-node";

export const runtime = "nodejs";

function unavailable() {
  return Response.json({ error: "Not available" }, { status: 404 });
}

export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development") return unavailable();
  if (!isResumeFeatureEnabled()) return unavailable();

  const requestedPath = new URL(request.url).searchParams.get("path") ?? "";
  const asset = await readResumeAsset(requestedPath);
  if (!asset) {
    return Response.json({ error: "Image not found" }, { status: 404 });
  }

  return new Response(asset.bytes, {
    status: 200,
    headers: {
      "Content-Type": asset.mime,
      "Content-Length": String(asset.bytes.byteLength),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
