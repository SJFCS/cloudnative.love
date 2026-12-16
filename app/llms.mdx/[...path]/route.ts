import { getLlmsFingerprint, getLlmsOutputPath } from "@/lib/build-cache/fingerprints";
import { selectStaticParams } from "@/lib/build-cache/runtime";
import { blogLlms, docsLlms } from "@/lib/source";

export const dynamic = "force-static";
export const revalidate = false;
// other paths are 404s, never cached responses
export const dynamicParams = false;

export async function GET(_req: Request, { params }: RouteContext<"/llms.mdx/[...path]">) {
  const { path } = await params;
  const file = `/${path.join("/")}`;
  return (
    (await docsLlms.serve(file)) ??
    (await blogLlms.serve(file)) ??
    new Response(null, { status: 404 })
  );
}

export async function generateStaticParams() {
  const files = new Set([...(await docsLlms.files()), ...(await blogLlms.files())]);
  const items: Array<{
    path: string[];
    cacheKey: string;
    fingerprint: string;
    outputKind: "file";
    outputPath: string;
  }> = [];

  for (const file of files) {
    // `/llms.txt` and `/llms-full.txt` have their own routes
    if (/^\/llms(-full)?\.txt$/.test(file)) continue;

    let path: string[];
    try {
      path = decodeURI(file).slice(1).split("/");
    } catch {
      path = file.slice(1).split("/");
    }
    const outputPath = getLlmsOutputPath(file);
    items.push({
      path,
      cacheKey: outputPath,
      fingerprint: getLlmsFingerprint(file),
      outputKind: "file",
      outputPath,
    });
  }

  return selectStaticParams("llms-mdx", items).map(({ path }) => ({ path }));
}
