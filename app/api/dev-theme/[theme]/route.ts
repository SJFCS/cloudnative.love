import { readFile, stat, writeFile } from "node:fs/promises";
import { parseDocument } from "yaml";
import { getContentConfigPath } from "@/lib/content-config";
import { isDevThemeId } from "@/lib/dev-themes";

export const runtime = "nodejs";

export async function POST(_request: Request, { params }: { params: Promise<{ theme: string }> }) {
  if (process.env.NODE_ENV !== "development") {
    return Response.json({ error: "Not available" }, { status: 404 });
  }

  const { theme } = await params;
  if (!isDevThemeId(theme)) {
    return Response.json({ error: "Invalid theme" }, { status: 400 });
  }

  try {
    const file = getContentConfigPath();
    const document = parseDocument(await readFile(file, "utf8"));
    document.setIn(["site", "theme"], theme);
    await writeFile(file, document.toString(), "utf8");
    const { mtimeMs } = await stat(file);

    return Response.json({ theme, version: String(mtimeMs) });
  } catch (error) {
    console.error("Failed to save theme config", error);
    return Response.json({ error: "Failed to save theme" }, { status: 500 });
  }
}
