"use client";

import type { ComponentProps } from "react";
import { use } from "react";
import { CodeBlock, Pre } from "@/components/codeblock";
import { FilePreviewContext } from "@/components/file-explorer/context";
import { cn } from "@/lib/cn";

export interface CodeBlockDefaults {
  lineNumbers: boolean;
  showLanguage: boolean;
  noHeader: boolean;
}

type PreProps = ComponentProps<"pre"> & {
  "data-line-numbers"?: unknown;
  "data-line-numbers-start"?: number;
  "data-language"?: string;
  showHeader?: unknown;
  allowCopy?: boolean | "true" | "false";
};

export function MarkdownPre({ codeBlock, ...props }: PreProps & { codeBlock: CodeBlockDefaults }) {
  const inFilePreview = use(FilePreviewContext) === true;
  const lineNumbers = resolveLineNumbers(
    props["data-line-numbers"],
    inFilePreview ? false : codeBlock.lineNumbers,
  );
  const noHeader = inFilePreview || codeBlock.noHeader || isFalse(props.showHeader);

  return (
    <CodeBlock
      {...props}
      className={cn(
        props.className,
        inFilePreview && "my-0 h-full rounded-none border-0 bg-transparent",
      )}
      data-line-numbers={lineNumbers}
      language={props["data-language"]}
      showHeader={!noHeader}
      showLanguage={inFilePreview ? false : codeBlock.showLanguage}
      allowCopy={inFilePreview ? false : props.allowCopy}
      Actions={inFilePreview ? () => null : undefined}
      viewportProps={inFilePreview ? { className: "h-full max-h-none" } : undefined}
    >
      <Pre>{props.children}</Pre>
    </CodeBlock>
  );
}

function resolveLineNumbers(value: unknown, fallback: boolean) {
  if (value === false || value === "false" || value === 0 || value === "0") return false;
  if (value === true || value === "true") return true;
  return fallback;
}

function isFalse(value: unknown) {
  return value === false || value === "false";
}
