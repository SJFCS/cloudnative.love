import { ogDemoContent } from "@/lib/og/demo";
import { type Composition, generateOgImage, ogCompositions } from "@/lib/og/render";

export const dynamic = "force-dynamic";

function isComposition(value: string | null): value is Composition {
  return value !== null && ogCompositions.some((composition) => composition === value);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const compositionParam = searchParams.get("composition");
  const paletteParam = Number.parseInt(searchParams.get("palette") ?? "", 10);
  const composition = isComposition(compositionParam) ? compositionParam : undefined;
  const palette = Number.isFinite(paletteParam) ? paletteParam : undefined;

  return generateOgImage({
    seed: "og-demo",
    ...ogDemoContent,
    composition,
    palette,
  });
}
