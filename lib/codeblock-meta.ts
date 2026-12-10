import { parseCodeBlockAttributes, rehypeCodeDefaultOptions } from "fumadocs-core/mdx-plugins";

type ParseMetaString = NonNullable<typeof rehypeCodeDefaultOptions.parseMetaString>;

const parseDefaultMeta: ParseMetaString = (...args) =>
  rehypeCodeDefaultOptions.parseMetaString?.(...args) ?? {};

export const parseCodeBlockMeta: ParseMetaString = (metaString, node, tree) => {
  const data = parseDefaultMeta(metaString, node, tree) ?? {};
  const { attributes } = parseCodeBlockAttributes(metaString, ["lineNumbers", "noHeader"]);
  const lineNumbers = attributes.lineNumbers;
  const disabled = /(?:^|\s)lineNumbers=false(?=\s|$)/i.test(metaString);

  if ("noHeader" in attributes) data.showHeader = "false";

  if (disabled || lineNumbers === "false" || lineNumbers === 0) {
    data["data-line-numbers"] = "false";
    delete data["data-line-numbers-start"];
  }

  return data;
};
