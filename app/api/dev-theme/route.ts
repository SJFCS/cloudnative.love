import { stat } from "node:fs/promises";
import { getContentConfig, getContentConfigPath } from "@/lib/content-config";

export const dynamic = "force-static";
export const revalidate = 0;
export const runtime = "nodejs";

export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return Response.json({ error: "Not available" }, { status: 404 });
  }

  try {
    const { site } = getContentConfig();
    const { mtimeMs } = await stat(getContentConfigPath());
    return Response.json({
      theme: site.theme,
      brandTheme: site.brandTheme,
      version: String(mtimeMs),
    });
  } catch (error) {
    console.error("Failed to read theme config", error);
    return Response.json({ error: "Failed to read theme" }, { status: 500 });
  }
}
