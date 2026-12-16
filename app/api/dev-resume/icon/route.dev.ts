import { resolve } from "node:path";
import { isResumeFeatureEnabled } from "@/lib/content-config-node";
import { RESUME_ICON_CACHE_RELATIVE, resolveResumeIconifyAssets } from "@/lib/resume-iconify.mjs";
import { normalizeResumeIconifyIconName } from "@/lib/resume-icons.mjs";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development") {
    return Response.json({ error: "Not available" }, { status: 404 });
  }
  if (!isResumeFeatureEnabled()) {
    return Response.json({ error: "Not available" }, { status: 404 });
  }

  const name = normalizeResumeIconifyIconName(new URL(request.url).searchParams.get("name") ?? "");
  if (!name) {
    return Response.json({ error: "Invalid Iconify icon ID" }, { status: 400 });
  }

  try {
    const icons = await resolveResumeIconifyAssets([name], {
      cachePath: resolve(process.cwd(), RESUME_ICON_CACHE_RELATIVE),
    });
    const asset = icons[name];
    if (!asset) return Response.json({ error: "Icon not found" }, { status: 404 });
    return Response.json({ id: name, ...asset });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load Iconify icon";
    const status = message.startsWith("Unknown Iconify icon") ? 404 : 502;
    return Response.json({ error: message }, { status });
  }
}
