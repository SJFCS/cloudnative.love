import type { LoaderConfig, LoaderOutput } from "fumadocs-core/source";
import { Card, type CardProps } from "fumadocs-ui/components/card";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import type { FC } from "react";

export function createRelativeCard<C extends LoaderConfig>(
  source: LoaderOutput<C>,
  page: C["page"],
): FC<CardProps> {
  return ({ href, ...props }) => (
    <Card {...props} href={href ? source.resolveHref(href, page) : href} />
  );
}

export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
