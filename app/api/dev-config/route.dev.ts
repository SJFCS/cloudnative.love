import { isBrandThemeSelection } from "@/lib/brand-themes";
import {
  type DevConfigPatch,
  DevConfigValidationError,
  getDevConfigSnapshot,
  updateDevConfig,
} from "@/lib/dev-config";
import { isDevThemeId } from "@/lib/dev-themes";
import { isScrollModeId } from "@/lib/smooth-scroll-settings";

export const runtime = "nodejs";

function unavailable() {
  return Response.json({ error: "Not available" }, { status: 404 });
}

export async function GET() {
  if (process.env.NODE_ENV !== "development") return unavailable();

  try {
    return Response.json(await getDevConfigSnapshot());
  } catch (error) {
    console.error("Failed to read dev config", error);
    return Response.json({ error: "Failed to read dev config" }, { status: 500 });
  }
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
  const keys = Object.keys(body);
  if (keys.length === 0) {
    return Response.json({ error: "No settings to update" }, { status: 400 });
  }

  const patch: DevConfigPatch = {};
  for (const key of keys) {
    switch (key) {
      case "theme":
        if (typeof body.theme !== "string" || !isDevThemeId(body.theme)) {
          return Response.json({ error: "Invalid theme" }, { status: 400 });
        }
        patch.theme = body.theme;
        break;
      case "brandTheme":
        if (!isBrandThemeSelection(body.brandTheme)) {
          return Response.json({ error: "Invalid brand theme" }, { status: 400 });
        }
        patch.brandTheme = body.brandTheme;
        break;
      case "scrollMode":
        if (typeof body.scrollMode !== "string" || !isScrollModeId(body.scrollMode)) {
          return Response.json({ error: "Invalid scroll mode" }, { status: 400 });
        }
        patch.scrollMode = body.scrollMode;
        break;
      case "scrollValue":
        if (
          typeof body.scrollValue !== "number" ||
          !Number.isFinite(body.scrollValue) ||
          body.scrollValue < 0
        ) {
          return Response.json({ error: "Invalid scroll value" }, { status: 400 });
        }
        patch.scrollValue = body.scrollValue;
        break;
      case "giscusEnabled":
        if (typeof body.giscusEnabled !== "boolean") {
          return Response.json({ error: "Invalid Giscus setting" }, { status: 400 });
        }
        patch.giscusEnabled = body.giscusEnabled;
        break;
      case "giscusRepo":
        if (typeof body.giscusRepo !== "string" || !body.giscusRepo.trim()) {
          return Response.json({ error: "Invalid Giscus repository" }, { status: 400 });
        }
        patch.giscusRepo = body.giscusRepo.trim();
        break;
      case "giscusRepoId":
        if (typeof body.giscusRepoId !== "string" || !body.giscusRepoId.trim()) {
          return Response.json({ error: "Invalid Giscus repository id" }, { status: 400 });
        }
        patch.giscusRepoId = body.giscusRepoId.trim();
        break;
      case "giscusCategoryId":
        if (typeof body.giscusCategoryId !== "string" || !body.giscusCategoryId.trim()) {
          return Response.json({ error: "Invalid Giscus category id" }, { status: 400 });
        }
        patch.giscusCategoryId = body.giscusCategoryId.trim();
        break;
      default:
        return Response.json({ error: `Unknown setting: ${key}` }, { status: 400 });
    }
  }

  try {
    return Response.json(await updateDevConfig(patch));
  } catch (error) {
    if (error instanceof DevConfigValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("Failed to save dev config", error);
    return Response.json({ error: "Failed to save dev config" }, { status: 500 });
  }
}
