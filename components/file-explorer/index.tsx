"use client";

import { Select } from "@base-ui/react/select";
import { useTranslations } from "@fuma-translate/react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileIcon,
  FolderIcon,
  FolderOpen,
  FolderTree,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { createContext, type ReactNode, use, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { CopyButton, formatLanguage } from "../codeblock";
import { FilePreviewContext } from "./context";

interface FileExplorerProps {
  files: string[];
  defaultValue?: string;
  defaultOpen?: boolean | "true" | "false";
  className?: string;
  children: ReactNode;
}

interface FilePreviewProps {
  path: string;
  title?: string;
  language?: string;
  noHeader?: boolean;
  children: ReactNode;
}

interface ExplorerContextValue {
  selected: string;
  select: (path: string) => void;
}

interface TreeNode {
  name: string;
  path?: string;
  children?: TreeNode[];
}

const ExplorerContext = createContext<ExplorerContextValue | null>(null);

export function FileExplorer({
  files,
  defaultValue,
  defaultOpen = true,
  className,
  children,
}: FileExplorerProps) {
  const t = useTranslations({ note: "file explorer" });
  const [selected, setSelected] = useState(() => defaultValue ?? files[0] ?? "");
  const [sidebarOpen, setSidebarOpen] = useState(() => resolveOpen(defaultOpen));
  const tree = buildTree(files);

  useEffect(() => {
    setSidebarOpen(resolveOpen(defaultOpen));
  }, [defaultOpen]);

  return (
    <ExplorerContext.Provider value={{ selected, select: setSelected }}>
      <div
        className={cn(
          "not-prose my-4 overflow-hidden rounded-xl border bg-fd-card lg:h-[28rem]",
          sidebarOpen ? "lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]" : "flex flex-col",
          className,
        )}
      >
        {sidebarOpen ? (
          <div className="flex min-h-0 flex-col border-b bg-fd-secondary/40 lg:border-e lg:border-b-0">
            <div className="flex h-9.5 shrink-0 items-center justify-between border-b px-3 text-fd-muted-foreground">
              <FolderTree className="size-4" aria-hidden="true" />
              <button
                type="button"
                aria-label={t("Collapse file tree", { note: "aria-label" })}
                title={t("Collapse file tree", { note: "aria-label" })}
                className={iconButtonClass}
                onClick={() => setSidebarOpen(false)}
              >
                <PanelLeftClose className="size-4" />
              </button>
            </div>
            <div className="max-h-56 overflow-auto p-2 lg:max-h-none lg:flex-1">
              <FileTree nodes={tree} depth={0} />
            </div>
          </div>
        ) : (
          <div className="flex shrink-0 items-center gap-2 border-b bg-fd-secondary/40 px-2 py-1.5">
            <button
              type="button"
              aria-label={t("Expand file tree", { note: "aria-label" })}
              title={t("Expand file tree", { note: "aria-label" })}
              className={iconButtonClass}
              onClick={() => setSidebarOpen(true)}
            >
              <PanelLeftOpen className="size-4" />
            </button>
            <FileSwitcher
              files={files}
              value={selected}
              onChange={setSelected}
              label={t("Switch file", { note: "aria-label" })}
            />
          </div>
        )}
        <div className={cn("relative min-h-0 min-w-0 overflow-hidden", !sidebarOpen && "flex-1")}>
          {children}
        </div>
      </div>
    </ExplorerContext.Provider>
  );
}

function FileSwitcher({
  files,
  value,
  onChange,
  label,
}: {
  files: string[];
  value: string;
  onChange: (path: string) => void;
  label: string;
}) {
  return (
    <Select.Root
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next);
      }}
    >
      <Select.Trigger
        aria-label={label}
        title={value}
        className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border bg-fd-background px-2 text-left text-sm text-fd-foreground outline-hidden select-none hover:bg-fd-accent/40 focus-visible:ring-2 focus-visible:ring-fd-ring data-pressed:bg-fd-accent/60"
      >
        <span className="min-w-0 flex-1 truncate">{compressPath(value)}</span>
        <Select.Icon className="shrink-0 text-fd-muted-foreground">
          <ChevronDown className="size-4" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner
          sideOffset={4}
          align="start"
          alignItemWithTrigger={false}
          className="z-50 outline-hidden"
        >
          <Select.Popup className="w-(--anchor-width) max-w-[90vw] rounded-xl border bg-fd-popover/60 p-1 text-sm text-fd-popover-foreground shadow-lg backdrop-blur-lg data-closed:animate-fd-popover-out data-open:animate-fd-popover-in">
            <Select.List className="max-h-64 overflow-y-auto">
              {files.map((file) => (
                <Select.Item
                  key={file}
                  value={file}
                  label={file}
                  title={file}
                  className="grid cursor-default grid-cols-[1rem_minmax(0,1fr)] items-center gap-2 rounded-md px-2 py-1.5 outline-hidden select-none data-highlighted:bg-fd-accent data-highlighted:text-fd-accent-foreground"
                >
                  <Select.ItemIndicator className="col-start-1 text-fd-primary">
                    <Check className="size-3.5" />
                  </Select.ItemIndicator>
                  <Select.ItemText className="col-start-2 truncate">{file}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

export function FilePreview({
  path,
  title,
  language,
  noHeader = false,
  children,
}: FilePreviewProps) {
  const explorer = use(ExplorerContext);
  const areaRef = useRef<HTMLDivElement>(null);

  if (!explorer || explorer.selected !== path) return null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {noHeader ? (
        <div className="absolute top-2 right-2 z-2">
          <CopyButton containerRef={areaRef} />
        </div>
      ) : (
        <div className="flex h-9.5 shrink-0 items-center gap-2 border-b px-4 text-sm">
          <FileIcon className="size-3.5 shrink-0 text-fd-muted-foreground" />
          <div className="min-w-0 flex-1 truncate" title={path}>
            <span className="font-medium">{compressPath(path)}</span>
            {title ? <span className="text-fd-muted-foreground"> · {title}</span> : null}
          </div>
          {language ? (
            <span className="shrink-0 text-xs text-fd-muted-foreground">
              {formatLanguage(language)}
            </span>
          ) : null}
          <CopyButton containerRef={areaRef} />
        </div>
      )}
      <div ref={areaRef} className="min-h-0 flex-1 overflow-hidden">
        <FilePreviewContext.Provider value={true}>{children}</FilePreviewContext.Provider>
      </div>
    </div>
  );
}

function FileTree({ nodes, depth }: { nodes: TreeNode[]; depth: number }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {nodes.map((node) =>
        node.children ? (
          <FolderNode key={node.path} node={node} depth={depth} />
        ) : (
          <FileNode key={node.path} node={node} depth={depth} />
        ),
      )}
    </ul>
  );
}

function FolderNode({ node, depth }: { node: TreeNode; depth: number }) {
  const [open, setOpen] = useState(true);
  const Icon = open ? FolderOpen : FolderIcon;
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <li>
      <button
        type="button"
        className={cn(treeItemClass, "w-full text-fd-muted-foreground")}
        style={{ paddingInlineStart: `${depth * 0.75 + 0.5}rem` }}
        onClick={() => setOpen((value) => !value)}
      >
        <Chevron className="size-3.5 shrink-0" />
        <Icon className="size-4 shrink-0" />
        <span className="truncate">{node.name}</span>
      </button>
      {open ? <FileTree nodes={node.children ?? []} depth={depth + 1} /> : null}
    </li>
  );
}

function FileNode({ node, depth }: { node: TreeNode; depth: number }) {
  const explorer = use(ExplorerContext);
  const active = explorer?.selected === node.path;

  return (
    <li>
      <button
        type="button"
        aria-current={active ? "page" : undefined}
        className={cn(
          treeItemClass,
          "w-full",
          active
            ? "bg-fd-accent text-fd-accent-foreground"
            : "text-fd-muted-foreground hover:bg-fd-accent/60 hover:text-fd-accent-foreground",
        )}
        style={{ paddingInlineStart: `${depth * 0.75 + 1.75}rem` }}
        onClick={() => {
          if (node.path) explorer?.select(node.path);
        }}
      >
        <FileIcon className="size-4 shrink-0" />
        <span className="truncate">{node.name}</span>
      </button>
    </li>
  );
}

function buildTree(files: string[]) {
  const root: TreeNode[] = [];

  for (const file of files) {
    const segments = file.split("/").filter(Boolean);
    let nodes = root;
    let path = "";

    for (let index = 0; index < segments.length; index++) {
      const name = segments[index];
      path = path ? `${path}/${name}` : name;
      const folder = index < segments.length - 1;
      let node = nodes.find((item) => item.name === name && Boolean(item.children) === folder);

      if (!node) {
        node = folder ? { name, path, children: [] } : { name, path };
        nodes.push(node);
      }

      if (folder) {
        if (!node.children) node.children = [];
        nodes = node.children;
      }
    }
  }

  return root;
}

function compressPath(path: string, maxLength = 32) {
  if (path.length <= maxLength) return path;

  const segments = path.split("/").filter(Boolean);
  const filename = segments.at(-1) ?? path;

  if (segments.length >= 3) {
    const compressed = `${segments[0]}/…/${filename}`;
    if (compressed.length <= maxLength) return compressed;
  }

  if (segments.length >= 2) {
    const compressed = `…/${segments.at(-2)}/${filename}`;
    if (compressed.length <= maxLength) return compressed;
  }

  return `…/${filename}`;
}

function resolveOpen(value: boolean | "true" | "false") {
  return value !== false && value !== "false";
}

const treeItemClass =
  "flex items-center gap-2 rounded-md py-1.5 pe-2 text-sm transition-colors [&_svg]:shrink-0";

const iconButtonClass =
  "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring";
