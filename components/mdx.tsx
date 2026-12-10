import type { LoaderConfig, LoaderOutput } from "fumadocs-core/source";
import { Card, type CardProps } from "fumadocs-ui/components/card";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import type { FC } from "react";
import { Accordion, Accordions } from "@/components/accordion";
import { Callout, CalloutContainer, CalloutDescription, CalloutTitle } from "@/components/callout";
import {
  CodeBlock,
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
  Pre,
} from "@/components/codeblock";
import { Tab, Tabs, TabsList, TabsTrigger } from "@/components/tabs";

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
    Accordion,
    Accordions,
    Callout,
    CalloutContainer,
    CalloutDescription,
    CalloutTitle,
    CodeBlockTab,
    CodeBlockTabs,
    CodeBlockTabsList,
    CodeBlockTabsTrigger,
    Tab,
    Tabs,
    TabsList,
    TabsTrigger,
    pre: (props) => (
      <CodeBlock {...props}>
        <Pre>{props.children}</Pre>
      </CodeBlock>
    ),
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
