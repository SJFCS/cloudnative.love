import { rehypeCodeDefaultOptions, remarkDirectiveAdmonition } from "fumadocs-core/mdx-plugins";
import { defineConfig } from "fumadocs-mdx/config";
import remarkDirective from "remark-directive";
import { codeblockLanguageTransformer } from "./lib/codeblock-language-transformer";
import { parseCodeBlockMeta } from "./lib/codeblock-meta";
import { remarkDirectiveAccordion } from "./lib/mdx-plugins/remark-directive-accordion";
import { remarkDirectiveCards } from "./lib/mdx-plugins/remark-directive-cards";
import { remarkDirectiveTabs } from "./lib/mdx-plugins/remark-directive-tabs";
import { remarkDirectiveTerminal } from "./lib/mdx-plugins/remark-directive-terminal";
import { remarkFileExplorer } from "./lib/mdx-plugins/remark-file-explorer";
import { remarkReadingStats } from "./lib/mdx-plugins/remark-reading-stats";

export default defineConfig({
  mdxOptions: {
    rehypeCodeOptions: {
      parseMetaString: parseCodeBlockMeta,
      transformers: [
        ...(rehypeCodeDefaultOptions.transformers ?? []),
        codeblockLanguageTransformer,
      ],
    },
    remarkPlugins: [
      remarkDirective,
      remarkDirectiveCards,
      remarkDirectiveTerminal,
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
      remarkDirectiveTabs,
      remarkFileExplorer,
      remarkReadingStats,
    ],
  },
});
