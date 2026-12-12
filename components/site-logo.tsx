import { getContentConfig } from "@/lib/content-config";
import { BrandMark } from "./brand-mark";

export function SiteLogo() {
  const { site } = getContentConfig();

  return (
    <span className="site-logo inline-flex items-center gap-2.5 whitespace-nowrap text-fd-foreground">
      <BrandMark className="size-8 shrink-0" />
      <span className="brand-wordmark">{site.name}</span>
    </span>
  );
}
