import type { LoaderConfig, LoaderOutput } from "fumadocs-core/source";
import { Card, type CardProps } from "fumadocs-ui/components/card";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import type { FC } from "react";
import { Accordion, Accordions } from "@/components/accordion";
import { Callout, CalloutContainer, CalloutDescription, CalloutTitle } from "@/components/callout";
import {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
} from "@/components/codeblock";
import { FileExplorer, FilePreview } from "@/components/file-explorer";
import { MarkdownPre } from "@/components/markdown-pre";
import { Tab, Tabs, TabsList, TabsTrigger } from "@/components/tabs";
import { TerminalPlayer } from "@/components/terminal-player";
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
    AsciinemaPlayer: TerminalPlayer,
    Callout,
    CalloutContainer,
    CalloutDescription,
    CalloutTitle,
    FileExplorer,
    FilePreview,
    CodeBlockTab,
    CodeBlockTabs,
    CodeBlockTabsList,
    CodeBlockTabsTrigger,
    Tab,
    Tabs,
    TabsList,
    TabsTrigger,
    pre: (props) => <MarkdownPre {...props} codeBlock={codeBlockConfig} />,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
