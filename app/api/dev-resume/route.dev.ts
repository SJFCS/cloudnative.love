import { isResumeFeatureEnabled } from "@/lib/content-config-node";
import { isResumeEditorFile } from "@/lib/resume-artifact";
import { getResumeEditorSnapshot, saveResumeEditorSource } from "@/lib/resume-node";

export const runtime = "nodejs";

function unavailable() {
  return Response.json({ error: "Not available" }, { status: 404 });
}

export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development") return unavailable();
  if (!isResumeFeatureEnabled()) return unavailable();

  const fileParam = new URL(request.url).searchParams.get("file");
  if (fileParam !== null && !isResumeEditorFile(fileParam)) {
    return Response.json({ error: "不支持的文件标识" }, { status: 400 });
  }
  const file = fileParam ?? "resume";

  try {
    return Response.json(await getResumeEditorSnapshot(file));
  } catch (error) {
    console.error("Failed to read resume source", error);
    return Response.json({ error: "读取简历源文件失败" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return unavailable();
  if (!isResumeFeatureEnabled()) return unavailable();

  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return Response.json({ error: "请求体不是有效的 JSON" }, { status: 400 });
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return Response.json({ error: "请求体必须是对象" }, { status: 400 });
  }

  const body = value as Record<string, unknown>;
  if (typeof body.yaml !== "string" || typeof body.revision !== "string") {
    return Response.json({ error: "缺少 yaml 或 revision" }, { status: 400 });
  }
  if (body.file !== undefined && !isResumeEditorFile(body.file)) {
    return Response.json({ error: "不支持的文件标识" }, { status: 400 });
  }
  const file = body.file ?? "resume";

  try {
    const result = await saveResumeEditorSource({
      file,
      yaml: body.yaml,
      revision: body.revision,
    });
    if (result.status === "invalid") {
      return Response.json(
        { error: "YAML 校验失败", code: "invalid", issues: result.errors },
        { status: 400 },
      );
    }
    if (result.status === "conflict") {
      return Response.json(
        {
          error: "文件已被其他修改",
          code: "conflict",
          yaml: result.yaml,
          revision: result.revision,
        },
        { status: 409 },
      );
    }
    return Response.json({
      file: result.file,
      yaml: result.yaml,
      revision: result.revision,
      artifact: result.artifact,
      variables: result.variables,
      summary: result.summary,
    });
  } catch (error) {
    console.error("Failed to save resume source", error);
    return Response.json({ error: "保存简历失败" }, { status: 500 });
  }
}
