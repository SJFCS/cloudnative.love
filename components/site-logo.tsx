import Image from "next/image";
import { getContentConfig } from "@/lib/content-config";
import { BrandMark } from "./brand-mark";

export function SiteLogo() {
  const { site } = getContentConfig();

  return (
    <span className="site-logo inline-flex items-center gap-2.5 whitespace-nowrap text-fd-foreground">
      {site.titleIcon === false ? null : site.titleIcon ? (
        <Image
          src={site.titleIcon}
          alt=""
          width={32}
          height={32}
          loading="eager"
          className="size-8 shrink-0"
        />
      ) : (
        <BrandMark className="size-8 shrink-0" />
      )}
      <span className="brand-wordmark">{site.title}</span>
    </span>
  );
}
