import { generateHomeOgImage } from "@/lib/og/home";

export const dynamic = "force-static";
export const revalidate = false;

export async function GET() {
  return generateHomeOgImage("zh");
}
