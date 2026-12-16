"use client";

import { Eye, EyeOff, KeyRound, LockKeyhole, X } from "lucide-react";
import {
  type CSSProperties,
  createElement,
  type FormEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Accordion, Accordions } from "@/components/accordion";
import { Callout } from "@/components/callout";
import { CopyButton, formatLanguage } from "@/components/codeblock";
import { useDynamicTOC } from "@/components/dynamic-toc";
import {
  type EncryptedDocumentShareStatus,
  useEncryptedDocumentChrome,
} from "@/components/encrypted-document-chrome";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/tabs";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import {
  parseSealedDocumentPayload,
  type SealedBlockNode,
  type SealedDocumentPayload,
  type SealedInlineNode,
} from "@/lib/sealed-document";
import { decodeBase64Url, decryptPageBytes } from "@/tools/sealed-pages/format";

interface EncryptedDocumentProps {
  artifactId: string;
  buildId: string;
  source: string;
  locale: string;
  autoOpenDialog?: boolean;
}

type Phase = "checking" | "locked" | "unlocking" | "unlocked";

const COPY = {
  zh: {
    lockedTitle: "此文档已加密",
    lockedSummary:
      "标题和摘要是公开信息，正文只以静态密文发布。输入分享链接或密钥后在浏览器中解密。",
    checking: "正在检查分享链接…",
    unlockAction: "输入密钥解锁",
    dialogTitle: "解锁加密文档",
    dialogDescription:
      "密钥只在当前页面内存中使用。URL Fragment 不会发送到服务器，并会在读取后立即从地址栏移除。",
    keyLabel: "分享链接或密钥",
    keyPlaceholder: "粘贴完整分享链接或 #key=…",
    showKey: "显示密钥",
    hideKey: "隐藏密钥",
    submit: "解锁文档",
    unlocking: "正在解密…",
    close: "关闭",
    invalidInput: "请输入完整的分享链接或 32 字节 base64url 密钥。",
    unsupportedCrypto: "当前环境不支持 Web Crypto，无法解密此文档。",
    decryptFailed: "无法使用此密钥解锁文档。请确认分享链接完整，或联系文档分享者。",
    securityNote: "密钥不会写入存储，刷新页面或锁定后需要重新输入。",
  },
  en: {
    lockedTitle: "This document is encrypted",
    lockedSummary:
      "The title and summary are public, while the body is published only as static ciphertext. Enter the share link or key to decrypt it in your browser.",
    checking: "Checking the share link…",
    unlockAction: "Enter key to unlock",
    dialogTitle: "Unlock encrypted document",
    dialogDescription:
      "The key is used only in this page's memory. The URL fragment is never sent to a server and is removed from the address bar immediately after it is read.",
    keyLabel: "Share link or key",
    keyPlaceholder: "Paste the full share link or #key=…",
    showKey: "Show key",
    hideKey: "Hide key",
    submit: "Unlock document",
    unlocking: "Decrypting…",
    close: "Close",
    invalidInput: "Enter a complete share link or a 32-byte base64url key.",
    unsupportedCrypto:
      "Web Crypto is unavailable in this environment, so this document cannot be decrypted.",
    decryptFailed:
      "Unable to unlock this document with that key. Check that the share link is complete or contact the person who shared it.",
    securityNote:
      "The key is not persisted. Refreshing the page or locking the document requires entering it again.",
  },
} as const;

export function EncryptedDocument({
  artifactId,
  buildId,
  source,
  locale,
  autoOpenDialog = false,
}: EncryptedDocumentProps) {
  const copy = locale === "zh" ? COPY.zh : COPY.en;
  const [phase, setPhase] = useState<Phase>("checking");
  const [content, setContent] = useState<SealedDocumentPayload | null>(null);
  const [error, setError] = useState("");
  const [shareStatus, setShareStatus] = useState<EncryptedDocumentShareStatus>("idle");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const keyRef = useRef<string | null>(null);
  const initialFragmentRef = useRef<string | null | undefined>(undefined);
  const generationRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  const keyInputId = useId();
  const errorId = useId();
  const dynamicTOC = useDynamicTOC();
  const setChromeState = useEncryptedDocumentChrome()?.setState;

  const unlock = useCallback(
    async (rawKey: string, { silent = false }: { silent?: boolean } = {}) => {
      setShareStatus("idle");
      const key = parseKey(rawKey);
      if (!key) {
        keyRef.current = null;
        setContent(null);
        setError(copy.invalidInput);
        setPhase("locked");
        setDialogOpen(true);
        return;
      }
      if (!window.isSecureContext || !globalThis.crypto?.subtle) {
        keyRef.current = null;
        setContent(null);
        setError(copy.unsupportedCrypto);
        setPhase("locked");
        setDialogOpen(true);
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const generation = generationRef.current + 1;
      generationRef.current = generation;
      keyRef.current = key;
      setContent(null);
      setError("");
      setShareStatus("idle");
      setPhase("unlocking");
      setDialogOpen(!silent);

      try {
        const response = await fetch(source, {
          cache: "no-store",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Ciphertext request failed.");

        const envelope = new Uint8Array(await response.arrayBuffer());
        const decrypted = await decryptPageBytes(envelope, key, { pageId: artifactId, buildId });
        const text = new TextDecoder("utf-8", { fatal: true }).decode(decrypted);
        const parsed = parseSealedDocumentPayload(JSON.parse(text));
        if (!parsed) throw new Error("Unsupported encrypted document payload.");
        if (generation !== generationRef.current) return;

        setContent(parsed);
        setPhase("unlocked");
        setDialogOpen(false);
        if (inputRef.current) inputRef.current.value = "";
      } catch {
        if (controller.signal.aborted || generation !== generationRef.current) return;
        keyRef.current = null;
        setContent(null);
        setError(copy.decryptFailed);
        setPhase("locked");
        setDialogOpen(true);
        if (inputRef.current) inputRef.current.value = "";
      }
    },
    [artifactId, buildId, copy.decryptFailed, copy.invalidInput, copy.unsupportedCrypto, source],
  );

  useEffect(() => {
    const readFragment = () => {
      const fragment = window.location.hash;
      if (!fragment.startsWith("#key=")) return null;
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${window.location.search}`,
      );
      return fragment;
    };

    const consumeFragment = (fragment: string) => {
      const key = parseKey(fragment);
      if (key) {
        void unlock(key, { silent: true });
      } else {
        keyRef.current = null;
        setContent(null);
        setError(copy.invalidInput);
        setPhase("locked");
        setDialogOpen(true);
      }
    };

    if (initialFragmentRef.current === undefined) {
      initialFragmentRef.current = readFragment();
    }

    if (initialFragmentRef.current) {
      consumeFragment(initialFragmentRef.current);
    } else {
      setPhase("locked");
      setDialogOpen(autoOpenDialog);
    }

    const handleHashChange = () => {
      const fragment = readFragment();
      if (!fragment) return;
      initialFragmentRef.current = fragment;
      consumeFragment(fragment);
    };
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, [autoOpenDialog, copy.invalidInput, unlock]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const shouldOpen = dialogOpen && (phase === "locked" || phase === "unlocking");

    if (shouldOpen) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          // Browsers without native dialog support still show the fixed overlay content.
        }
      }
      const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
      return () => window.cancelAnimationFrame(frame);
    }

    if (dialog.open) dialog.close();
    return undefined;
  }, [dialogOpen, phase]);

  useEffect(() => {
    const setTOC = dynamicTOC?.setItems;
    if (!setTOC) return;
    setTOC(content ? content.toc.map((item) => ({ ...item })) : []);
    return () => setTOC([]);
  }, [content, dynamicTOC?.setItems]);

  useEffect(
    () => () => {
      generationRef.current += 1;
      abortRef.current?.abort();
      keyRef.current = null;
    },
    [],
  );

  const closeDialog = useCallback(() => {
    if (phase === "unlocking") return;
    if (inputRef.current) inputRef.current.value = "";
    setError("");
    setDialogOpen(false);
  }, [phase]);

  const lock = useCallback(() => {
    generationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    keyRef.current = null;
    setContent(null);
    setError("");
    setShareStatus("idle");
    setPhase("locked");
    setDialogOpen(autoOpenDialog);
    if (inputRef.current) inputRef.current.value = "";
  }, [autoOpenDialog]);

  const copyShareLink = useCallback(() => {
    const key = keyRef.current;
    if (!key) return;
    const shareUrl = `${window.location.href.split("#", 1)[0]}#key=${key}`;
    void navigator.clipboard.writeText(shareUrl).then(
      () => setShareStatus("copied"),
      () => setShareStatus("failed"),
    );
  }, []);

  useEffect(() => {
    if (!setChromeState) return;
    setChromeState((previous) => {
      if (
        previous.phase === phase &&
        previous.shareStatus === shareStatus &&
        previous.copyShareLink === copyShareLink &&
        previous.lock === lock
      ) {
        return previous;
      }
      return { phase, shareStatus, copyShareLink, lock };
    });
  }, [copyShareLink, lock, phase, setChromeState, shareStatus]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void unlock(inputRef.current?.value ?? "");
  }

  return (
    <section
      data-sealed-document=""
      data-sealed-state={phase}
      aria-busy={phase === "checking" || phase === "unlocking"}
      className="my-4"
    >
      {phase === "unlocked" && content ? (
        <div data-sealed-content="">{renderBlocks(content.blocks, "sealed")}</div>
      ) : (
        <div className="not-prose overflow-hidden rounded-2xl border bg-fd-card">
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-fd-primary/10 text-fd-primary">
              <LockKeyhole className="size-5" aria-hidden="true" />
            </div>
            <p className="text-base font-semibold">{copy.lockedTitle}</p>
            <p className="mt-2 max-w-lg text-sm leading-6 text-fd-muted-foreground">
              {copy.lockedSummary}
            </p>
            {(phase === "checking" || phase === "locked") && (
              <button
                type="button"
                disabled={phase === "checking"}
                onClick={() => {
                  setError("");
                  setDialogOpen(true);
                }}
                className={cn(
                  buttonVariants({ variant: "secondary", size: "sm" }),
                  "mt-5 gap-1.5 disabled:cursor-wait disabled:opacity-70",
                )}
              >
                <KeyRound className="size-3.5" aria-hidden="true" />
                <span className="grid">
                  <span
                    aria-hidden={phase !== "checking"}
                    className={cn("col-start-1 row-start-1", phase !== "checking" && "invisible")}
                  >
                    {copy.checking}
                  </span>
                  <span
                    aria-hidden={phase === "checking"}
                    className={cn("col-start-1 row-start-1", phase === "checking" && "invisible")}
                  >
                    {copy.unlockAction}
                  </span>
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="not-prose m-auto max-h-[calc(100dvh-2rem)] w-[min(calc(100%-2rem),28rem)] overflow-auto rounded-2xl border bg-fd-card p-0 text-fd-foreground shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-sm"
        onCancel={(event) => {
          event.preventDefault();
          closeDialog();
        }}
        onClose={() => {
          if (!dialogRef.current?.open) setDialogOpen(false);
        }}
      >
        <section className="relative p-6">
          <button
            type="button"
            onClick={closeDialog}
            disabled={phase === "unlocking"}
            aria-label={copy.close}
            title={copy.close}
            className="absolute end-4 top-4 inline-flex size-8 items-center justify-center rounded-lg text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground disabled:pointer-events-none disabled:opacity-50"
          >
            <X className="size-4" aria-hidden="true" />
          </button>

          <div className="mb-5 flex size-11 items-center justify-center rounded-full bg-fd-primary/10 text-fd-primary">
            <KeyRound className="size-5" aria-hidden="true" />
          </div>
          <h2 id={titleId} className="pe-8 text-xl font-semibold tracking-tight">
            {copy.dialogTitle}
          </h2>
          <p id={descriptionId} className="mt-2 text-sm leading-6 text-fd-muted-foreground">
            {copy.dialogDescription}
          </p>

          <form className="mt-5 grid gap-3" onSubmit={handleSubmit}>
            <label className="text-sm font-medium" htmlFor={keyInputId}>
              {copy.keyLabel}
            </label>
            <div className="relative">
              <input
                ref={inputRef}
                id={keyInputId}
                name="key"
                type={showKey ? "text" : "password"}
                required
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                disabled={phase === "unlocking"}
                placeholder={copy.keyPlaceholder}
                aria-describedby={error ? errorId : undefined}
                aria-invalid={error ? true : undefined}
                className="h-11 w-full rounded-lg border bg-fd-background px-3 pe-11 text-sm outline-none placeholder:text-fd-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-fd-primary/40 disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowKey((value) => !value)}
                disabled={phase === "unlocking"}
                aria-label={showKey ? copy.hideKey : copy.showKey}
                title={showKey ? copy.hideKey : copy.showKey}
                className="absolute end-1.5 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground disabled:pointer-events-none"
              >
                {showKey ? (
                  <EyeOff className="size-4" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {error && (
              <p id={errorId} role="alert" className="text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={phase === "unlocking"}
              className={cn(buttonVariants({ variant: "primary" }), "mt-1 h-11 gap-2 px-4")}
            >
              {phase === "unlocking" ? copy.unlocking : copy.submit}
            </button>
          </form>
          <p className="mt-4 text-xs leading-5 text-fd-muted-foreground">{copy.securityNote}</p>
        </section>
      </dialog>
    </section>
  );
}

function renderBlocks(blocks: SealedBlockNode[], keyPrefix: string): ReactNode[] {
  return blocks.map((block, index) => renderBlock(block, `${keyPrefix}-${index}`));
}

function renderBlock(block: SealedBlockNode, key: string): ReactNode {
  switch (block.type) {
    case "paragraph":
      return <p key={key}>{renderInlines(block.children, key)}</p>;
    case "heading":
      return createElement(
        `h${block.depth}`,
        { key, id: block.id, className: "scroll-mt-24" },
        renderInlines(block.children, key),
      );
    case "code":
      return <SealedCodeBlock key={key} block={block} />;
    case "blockquote":
      return <blockquote key={key}>{renderBlocks(block.children, key)}</blockquote>;
    case "list": {
      const items = block.items.map((item, index) => {
        const itemKey = `${key}-item-${index}`;
        const singleParagraph =
          item.children.length === 1 && item.children[0]?.type === "paragraph"
            ? item.children[0]
            : undefined;
        return (
          <li key={itemKey}>
            {typeof item.checked === "boolean" && (
              <input
                type="checkbox"
                checked={item.checked}
                readOnly
                disabled
                className="me-2 align-middle"
              />
            )}
            {singleParagraph
              ? renderInlines(singleParagraph.children, itemKey)
              : renderBlocks(item.children, itemKey)}
          </li>
        );
      });
      return block.ordered ? (
        <ol key={key} start={block.start}>
          {items}
        </ol>
      ) : (
        <ul key={key}>{items}</ul>
      );
    }
    case "thematicBreak":
      return <hr key={key} />;
    case "table":
      return <SealedTable key={key} block={block} />;
    case "callout":
      return (
        <Callout
          key={key}
          type={block.tone}
          title={block.title ? renderInlines(block.title, `${key}-title`) : undefined}
        >
          {renderBlocks(block.children, key)}
        </Callout>
      );
    case "accordion":
      return (
        <Accordions
          key={key}
          multiple
          defaultValue={block.defaultValue}
          id={block.groupId}
          className="not-prose my-4"
        >
          {block.items.map((item, index) => (
            <Accordion
              // biome-ignore lint/suspicious/noArrayIndexKey: decrypted payloads are immutable and accordion values may repeat
              key={`${key}-${item.value}-${index}`}
              id={item.id}
              value={item.value}
              title={renderInlines(item.title, `${key}-title-${index}`)}
            >
              {renderBlocks(item.children, `${key}-${index}`)}
            </Accordion>
          ))}
        </Accordions>
      );
    case "tabs":
      return (
        <Tabs key={key} defaultValue={block.defaultValue} groupId={block.group} className="my-4">
          <TabsList>
            {block.items.map((item, index) => (
              <TabsTrigger key={`${key}-trigger-${item.value}`} value={item.value}>
                {renderInlines(item.label, `${key}-label-${index}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          {block.items.map((item, index) => (
            <TabsContent key={`${key}-panel-${item.value}`} value={item.value}>
              {renderBlocks(item.children, `${key}-${index}`)}
            </TabsContent>
          ))}
        </Tabs>
      );
    case "image":
      return (
        <figure key={key} className="not-prose my-6">
          {/* biome-ignore lint/performance/noImgElement: decrypted images are embedded data URLs without known dimensions */}
          <img
            src={block.src}
            alt={block.alt}
            title={block.title}
            loading="lazy"
            decoding="async"
            className="mx-auto max-w-full rounded-xl border"
          />
        </figure>
      );
  }
}

function renderInlines(nodes: SealedInlineNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case "text":
        return node.value;
      case "strong":
        return <strong key={key}>{renderInlines(node.children, key)}</strong>;
      case "emphasis":
        return <em key={key}>{renderInlines(node.children, key)}</em>;
      case "delete":
        return <del key={key}>{renderInlines(node.children, key)}</del>;
      case "code":
        return <code key={key}>{node.value}</code>;
      case "break":
        return <br key={key} />;
      case "link":
        return (
          <a
            key={key}
            href={node.href}
            title={node.title}
            {...(node.external ? { target: "_blank", rel: "noreferrer noopener" } : {})}
          >
            {renderInlines(node.children, key)}
          </a>
        );
      case "image":
        return (
          // biome-ignore lint/performance/noImgElement: decrypted images are embedded data URLs without known dimensions
          <img
            key={key}
            src={node.src}
            alt={node.alt}
            title={node.title}
            loading="lazy"
            decoding="async"
            className="inline-block max-w-full rounded-lg align-middle"
          />
        );
      default:
        return null;
    }
  });
}

function SealedCodeBlock({ block }: { block: Extract<SealedBlockNode, { type: "code" }> }) {
  const areaRef: RefObject<HTMLDivElement | null> = useRef<HTMLDivElement>(null);
  const label = block.title ?? formatLanguage(block.language);

  return (
    <figure className="not-prose relative my-4 overflow-hidden rounded-xl border bg-fd-card text-sm">
      {label ? (
        <div className="flex h-9.5 items-center gap-2 border-b px-4 text-fd-muted-foreground">
          <figcaption className="min-w-0 flex-1 truncate text-xs">{label}</figcaption>
          <CopyButton containerRef={areaRef} className="-me-2" />
        </div>
      ) : (
        <CopyButton
          containerRef={areaRef}
          className="absolute end-2 top-2 z-2 rounded-lg bg-fd-card/80"
        />
      )}
      <div
        ref={areaRef}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrollable area must be keyboard focusable
        tabIndex={0}
        className="max-h-[600px] overflow-auto py-3.5 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring"
      >
        <pre className="min-w-max px-4 font-mono text-[0.8125rem] leading-6">
          <code>{block.code}</code>
        </pre>
      </div>
    </figure>
  );
}

function SealedTable({ block }: { block: Extract<SealedBlockNode, { type: "table" }> }) {
  return (
    <div className="not-prose my-4 overflow-x-auto rounded-xl border">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="bg-fd-secondary/60">
          <tr>
            {block.head.map((cell, index) => (
              <th
                // biome-ignore lint/suspicious/noArrayIndexKey: decrypted tables are immutable and cells are positional
                key={`head-${index}`}
                scope="col"
                className="px-3 py-2 font-semibold"
                style={alignmentStyle(block.align[index])}
              >
                {renderInlines(cell, `head-${index}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, rowIndex) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: decrypted tables are immutable and rows are positional
            <tr key={`row-${rowIndex}`} className="border-t">
              {row.map((cell, cellIndex) => (
                <td
                  // biome-ignore lint/suspicious/noArrayIndexKey: decrypted tables are immutable and cells are positional
                  key={`cell-${rowIndex}-${cellIndex}`}
                  className="px-3 py-2 align-top"
                  style={alignmentStyle(block.align[cellIndex])}
                >
                  {renderInlines(cell, `cell-${rowIndex}-${cellIndex}`)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function alignmentStyle(
  align: "left" | "center" | "right" | null | undefined,
): CSSProperties | undefined {
  return align ? { textAlign: align } : undefined;
}

function parseKey(value: string) {
  let candidate = value.trim();
  if (/^https?:\/\//i.test(candidate)) {
    try {
      candidate = new URL(candidate).hash;
    } catch {
      return null;
    }
  }
  if (candidate.startsWith("#key=")) candidate = candidate.slice("#key=".length);
  if (!/^[A-Za-z0-9_-]{43}$/.test(candidate)) return null;

  try {
    return decodeBase64Url(candidate).byteLength === 32 ? candidate : null;
  } catch {
    return null;
  }
}
