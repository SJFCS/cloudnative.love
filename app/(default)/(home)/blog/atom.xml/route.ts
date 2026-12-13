import { renderBlogFeed } from "@/lib/blog-feed-render";

export const dynamic = "force-static";
export const revalidate = false;

export async function GET() {
  return new Response(await renderBlogFeed("atom", "zh"), {
    headers: { "Content-Type": "application/atom+xml; charset=utf-8" },
  });
}
