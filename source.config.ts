import { remarkDirectiveAdmonition } from "fumadocs-core/mdx-plugins";
import { defineConfig } from "fumadocs-mdx/config";
import remarkDirective from "remark-directive";
import { remarkDirectiveAccordion } from "./lib/mdx-plugins/remark-directive-accordion";

export default defineConfig({
  mdxOptions: {
    remarkPlugins: [
      remarkDirective,
      [
        remarkDirectiveAdmonition,
        {
          types: {
            info: "info",
            warn: "warning",
            warning: "warning",
            error: "error",
            success: "success",
            idea: "idea",
          },
        },
      ],
      remarkDirectiveAccordion,
    ],
  },
});
