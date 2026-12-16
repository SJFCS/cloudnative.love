import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createMDX } from "fumadocs-mdx/next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";

const withMDX = createMDX();

export default (phase) => {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;

  /** @type {import('next').NextConfig} */
  const config = {
    reactStrictMode: true,
    ...(isDev ? {} : { output: "export" }),
    generateBuildId: async () => process.env.CLOUDNATIVE_BUILD_ID?.trim() || null,
    trailingSlash: true,
    pageExtensions: isDev
      ? ["tsx", "ts", "jsx", "js", "dev.ts", "dev.tsx"]
      : ["tsx", "ts", "jsx", "js"],
    images: {
      unoptimized: true,
    },
    experimental: {
      globalNotFound: true,
      prepareNavigation: true,
    },
    allowedDevOrigins: ["dev.cloudnative.love"],
    turbopack: {
      root: dirname(fileURLToPath(import.meta.url)),
      rules: {
        "**/content/config.yaml": {
          loaders: ["yaml-loader"],
          as: "*.js",
        },
        "**/content/authors.yaml": {
          loaders: ["yaml-loader"],
          as: "*.js",
        },
        "*.cast": {
          type: "asset",
        },
      },
    },
  };

  return withMDX(config);
};
