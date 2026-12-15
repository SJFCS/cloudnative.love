import type { MetadataRoute } from "next";
import { absoluteAssetUrl, isIndexingDisabled } from "@/lib/seo";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  if (isIndexingDisabled) {
    return {
      rules: {
        userAgent: "*",
        disallow: "/",
      },
    };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/resume/"],
    },
    sitemap: absoluteAssetUrl("/sitemap.xml"),
  };
}
