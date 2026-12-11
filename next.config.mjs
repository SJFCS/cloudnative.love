import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createMDX } from "fumadocs-mdx/next";

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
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
    },
  },
  async rewrites() {
    return [
      {
        source: "/docs/:path*.md",
        destination: "/llms.mdx/docs/:path*.md",
      },
      {
        source: "/docs/:path*.txt",
        destination: "/llms.mdx/docs/:path*.txt",
      },
      {
        source: "/en/docs/:path*.md",
        destination: "/llms.mdx/en/docs/:path*.md",
      },
      {
        source: "/en/docs/:path*.txt",
        destination: "/llms.mdx/en/docs/:path*.txt",
      },
    ];
  },
};

export default withMDX(config);
