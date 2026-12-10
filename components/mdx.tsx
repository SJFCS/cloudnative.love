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
import { getContentConfig } from "@/lib/content-config";

export function createRelativeCard<C extends LoaderConfig>(
  source: LoaderOutput<C>,
  page: C["page"],
): FC<CardProps> {
  return ({ href, ...props }) => (
    <Card {...props} href={href ? source.resolveHref(href, page) : href} />
  );
}

export function getMDXComponents(components?: MDXComponents) {
  const codeBlockConfig = getContentConfig().codeBlock;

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
    pre: (props) => {
      const lineNumbers = resolveLineNumbers(
        (props as { "data-line-numbers"?: unknown })["data-line-numbers"],
        codeBlockConfig.lineNumbers,
      );
      const language = (props as { "data-language"?: string })["data-language"];
      const noHeader =
        codeBlockConfig.noHeader ||
        (props as { showHeader?: unknown }).showHeader === false ||
        (props as { showHeader?: unknown }).showHeader === "false";

      return (
        <CodeBlock
          {...props}
          data-line-numbers={lineNumbers}
          language={language}
          showHeader={!noHeader}
          showLanguage={codeBlockConfig.showLanguage}
        >
          <Pre>{props.children}</Pre>
        </CodeBlock>
      );
    },
    ...components,
  } satisfies MDXComponents;
}

function resolveLineNumbers(value: unknown, fallback: boolean) {
  if (value === false || value === "false" || value === 0 || value === "0") return false;
  if (value === true || value === "true") return true;
  return fallback;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
