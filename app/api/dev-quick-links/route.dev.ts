import { isResumeFeatureEnabled } from "@/lib/content-config-node";
import { getDevResumeShareHref } from "@/lib/dev-quick-links";

export const runtime = "nodejs";

export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return Response.json({ error: "Not available" }, { status: 404 });
  }

  return Response.json({
    resumeShareHref: isResumeFeatureEnabled() ? getDevResumeShareHref() : null,
  });
}
