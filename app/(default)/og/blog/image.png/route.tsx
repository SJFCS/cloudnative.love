import { generateBlogRootOgImage } from "@/lib/og/blog";

export const dynamic = "force-static";
export const revalidate = false;

export function GET() {
  return generateBlogRootOgImage("zh");
}
