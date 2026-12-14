"use client";

import { Check, Copy, Lock, LockKeyhole, ShieldCheck } from "lucide-react";
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  use,
  useMemo,
  useState,
} from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export type EncryptedDocumentPhase = "checking" | "locked" | "unlocking" | "unlocked";
export type EncryptedDocumentShareStatus = "idle" | "copied" | "failed";

export interface EncryptedDocumentChromeState {
  phase: EncryptedDocumentPhase;
  shareStatus: EncryptedDocumentShareStatus;
  copyShareLink: () => void;
  lock: () => void;
}

const INITIAL_STATE: EncryptedDocumentChromeState = {
  phase: "checking",
  shareStatus: "idle",
  copyShareLink: () => undefined,
  lock: () => undefined,
};

interface EncryptedDocumentChromeContextValue {
  state: EncryptedDocumentChromeState;
  setState: Dispatch<SetStateAction<EncryptedDocumentChromeState>>;
}

const EncryptedDocumentChromeContext = createContext<EncryptedDocumentChromeContextValue | null>(
  null,
);

export function EncryptedDocumentProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<EncryptedDocumentChromeState>(INITIAL_STATE);
  const value = useMemo(() => ({ state, setState }), [state]);
  return <EncryptedDocumentChromeContext value={value}>{children}</EncryptedDocumentChromeContext>;
}

export function useEncryptedDocumentChrome() {
  return use(EncryptedDocumentChromeContext);
}

const COPY = {
  zh: {
    badge: "已解密",
    lockedBadge: "加密文档",
    copy: "复制分享链接",
    copied: "分享链接已复制",
    copyFailed: "复制失败，请手动保留当前分享链接",
    lock: "锁定",
  },
  en: {
    badge: "Decrypted",
    lockedBadge: "Encrypted document",
    copy: "Copy share link",
    copied: "Share link copied",
    copyFailed: "Copy failed; keep the current share link manually",
    lock: "Lock",
  },
} as const;

export function EncryptedDocumentChrome({
  locale,
  align = "inline",
  className,
  children,
}: {
  locale: string;
  align?: "inline" | "split";
  className?: string;
  children?: ReactNode;
}) {
  const context = useEncryptedDocumentChrome();
  const state = context?.state ?? INITIAL_STATE;
  const copy = locale === "zh" ? COPY.zh : COPY.en;
  const unlocked = state.phase === "unlocked";
  const shareButton = (
    <button
      type="button"
      onClick={state.copyShareLink}
      aria-live="polite"
      className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "gap-1.5")}
    >
      {state.shareStatus === "copied" ? (
        <Check className="size-3.5" aria-hidden="true" />
      ) : (
        <Copy className="size-3.5" aria-hidden="true" />
      )}
      {state.shareStatus === "copied" ? copy.copied : copy.copy}
    </button>
  );
  const lockButton = (
    <button
      type="button"
      onClick={state.lock}
      className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "gap-1.5")}
    >
      <Lock className="size-3.5" aria-hidden="true" />
      {copy.lock}
    </button>
  );
  const failure =
    state.shareStatus === "failed" ? (
      <span role="status" className="text-xs text-red-600 dark:text-red-400">
        {copy.copyFailed}
      </span>
    ) : null;
  const unlockedLabel = (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-fd-primary">
      <ShieldCheck className="size-4" aria-hidden="true" />
      {copy.badge}
    </span>
  );

  return (
    <div
      data-encrypted-document-chrome=""
      data-encrypted-state={state.phase}
      className={cn(
        align === "split" ? "flex" : "inline-flex",
        "flex-wrap items-center gap-2",
        className,
      )}
    >
      {unlocked ? (
        unlockedLabel
      ) : (
        <span className="inline-flex items-center gap-1.5 rounded-md border bg-fd-secondary px-2.5 py-1.5 text-xs font-medium text-fd-secondary-foreground">
          <LockKeyhole className="size-3.5" aria-hidden="true" />
          {copy.lockedBadge}
        </span>
      )}
      {children}
      {unlocked &&
        (align === "split" ? (
          <div className="ms-auto flex flex-wrap items-center justify-end gap-2">
            {shareButton}
            {lockButton}
            {failure}
          </div>
        ) : (
          <>
            {shareButton}
            {lockButton}
            {failure}
          </>
        ))}
    </div>
  );
}
