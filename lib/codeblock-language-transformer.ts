import type { rehypeCodeDefaultOptions } from "fumadocs-core/mdx-plugins";

type CodeTransformer = NonNullable<typeof rehypeCodeDefaultOptions.transformers>[number];

export const codeblockLanguageTransformer: CodeTransformer = {
  name: "codeblock-language",
  pre(node) {
    const language = this.options?.lang;
    if (language) node.properties["data-language"] = language;
  },
};
