import { docsLlms } from "@/lib/source";

export const dynamic = "force-static";
export const revalidate = false;

export async function GET() {
  const response = await docsLlms.serve("/llms-full.txt");
  if (!response) {
    return new Response("Not Found", { status: 404 });
  }

  return response;
}
