import { Card, type CardProps, Cards } from "fumadocs-ui/components/card";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import type { ComponentProps, FC } from "react";
import { Accordion, Accordions } from "@/components/accordion";
import { Callout, CalloutContainer, CalloutDescription, CalloutTitle } from "@/components/callout";
import {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
} from "@/components/codeblock";
import { EncryptedDocument } from "@/components/encrypted-document";
import { FileExplorer, FilePreview } from "@/components/file-explorer";
import { MarkdownPre } from "@/components/markdown-pre";
import { Tab, Tabs, TabsList, TabsTrigger } from "@/components/tabs";
import { TerminalPlayer } from "@/components/terminal-player";
import { ZoomImage } from "@/components/zoom-image";
import { cn } from "@/lib/cn";
import { getContentConfig } from "@/lib/content-config";
import { type ContentLinkPage, resolveContentHref } from "@/lib/content-links";
import { resolveIconifyIcon } from "@/lib/iconify";

export function createRelativeLink(page: ContentLinkPage): FC<ComponentProps<"a">> {
  const LinkComponent = defaultMdxComponents.a;

  return ({ href, ...props }) => (
    <LinkComponent href={href ? resolveContentHref(page, href) : href} {...props} />
  );
}

export function createRelativeImage(page: ContentLinkPage): FC<ComponentProps<"img">> {
  return ({ src, alt = "", ...props }) => (
    <ZoomImage
      src={typeof src === "string" ? resolveContentHref(page, src) : src}
      alt={alt}
      {...props}
    />
  );
}

export function createRelativeCard(page: ContentLinkPage): FC<CardProps> {
  return ({ href, icon, ...props }) => (
    <Card
      {...props}
      icon={typeof icon === "string" ? resolveIconifyIcon(icon) : icon}
      href={href ? resolveContentHref(page, href) : href}
    />
  );
}

function ConfiguredEncryptedDocument(props: ComponentProps<typeof EncryptedDocument>) {
  const { autoOpenDialog } = getContentConfig().site.encryptedPages;
  return <EncryptedDocument {...props} autoOpenDialog={autoOpenDialog} />;
}

function SpacedCards({ className, ...props }: ComponentProps<typeof Cards>) {
  return <Cards {...props} className={cn("my-4", className)} />;
}

export function getMDXComponents(components?: MDXComponents) {
  const codeBlockConfig = getContentConfig().components.codeBlock;

  return {
    ...defaultMdxComponents,
    Accordion,
    Accordions,
    AsciinemaPlayer: TerminalPlayer,
    Callout,
    CalloutContainer,
    CalloutDescription,
    CalloutTitle,
    Cards: SpacedCards,
    FileExplorer,
    FilePreview,
    CodeBlockTab,
    CodeBlockTabs,
    CodeBlockTabsList,
    CodeBlockTabsTrigger,
    EncryptedDocument: ConfiguredEncryptedDocument,
    Tab,
    Tabs,
    TabsList,
    TabsTrigger,
    img: ZoomImage,
    pre: (props) => <MarkdownPre {...props} codeBlock={codeBlockConfig} />,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
