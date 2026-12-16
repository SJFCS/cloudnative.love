import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { isResumeFeatureEnabled } from "@/lib/content-config-node";

export const runtime = "nodejs";

const METADATA_FILE = "public/resume-pdf-artifact.json";

export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return Response.json({ error: "Not available" }, { status: 404 });
  }
  if (!isResumeFeatureEnabled()) {
    return Response.json({ error: "Not available" }, { status: 404 });
  }

  try {
    const metadata = JSON.parse(await readFile(resolve(process.cwd(), METADATA_FILE), "utf8"));
    return Response.json(metadata, {
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch {
    return Response.json(
      { error: "PDF 尚未生成" },
      {
        status: 404,
        headers: {
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      },
    );
  }
}
