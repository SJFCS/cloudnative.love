import { readFile, stat, writeFile } from "node:fs/promises";
import { parseDocument } from "yaml";
import { isBrandThemeId } from "@/lib/brand-themes";
import { getContentConfigPath } from "@/lib/content-config";

export const runtime = "nodejs";

export async function POST(_request: Request, { params }: { params: Promise<{ theme: string }> }) {
  if (process.env.NODE_ENV !== "development") {
    return Response.json({ error: "Not available" }, { status: 404 });
  }

  const { theme } = await params;
  if (!isBrandThemeId(theme)) {
    return Response.json({ error: "Invalid brand theme" }, { status: 400 });
  }

  try {
    const file = getContentConfigPath();
    const document = parseDocument(await readFile(file, "utf8"));
    document.setIn(["site", "brandTheme"], theme);
    await writeFile(file, document.toString(), "utf8");
    const { mtimeMs } = await stat(file);

    return Response.json({ brandTheme: theme, version: String(mtimeMs) });
  } catch (error) {
    console.error("Failed to save brand theme config", error);
    return Response.json({ error: "Failed to save brand theme" }, { status: 500 });
  }
}
