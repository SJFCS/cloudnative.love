import type { Node, Root } from "fumadocs-core/page-tree";
import type {
  ContentStorage,
  ContentStorageMetaFile,
  ContentStoragePageFile,
  LoaderPlugin,
} from "fumadocs-core/source";
import { INDEX_PAGE, README_INDEX } from "./folder-index";
import { equalPages, expandPages, type SidebarCandidate, sortCandidates } from "./folder-pages";
import { type FolderPageData, folderPageSchema } from "./frontmatter/schemas";

interface DirectoryEntry {
  index?: ContentStoragePageFile;
  readme?: ContentStoragePageFile;
  metaPaths: string[];
}

const implicitMetas = new WeakSet<object>();
const flattenableMetas = new WeakSet<object>();
const originalPages = new WeakMap<object, string[] | undefined>();

function dirname(path: string) {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
}

function fileName(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

function pageName(path: string) {
  const filename = fileName(path);
  const dot = filename.indexOf(".");
  return (dot === -1 ? filename : filename.slice(0, dot)).toLowerCase();
}

function pageSlug(path: string) {
  const filename = path.slice(path.lastIndexOf("/") + 1);
  const dot = filename.lastIndexOf(".");
  return dot <= 0 ? filename : filename.slice(0, dot);
}

function folderName(path: string) {
  return fileName(path);
}

function sidebarPosition(file: ContentStoragePageFile | undefined) {
  if (file?.format !== "page" || !("sidebar_position" in file.data)) {
    return Number.POSITIVE_INFINITY;
  }

  const position = file.data.sidebar_position;
  return typeof position === "number" && Number.isFinite(position)
    ? position
    : Number.POSITIVE_INFINITY;
}

function folderPosition(
  directory: string,
  storage: ContentStorage,
  entry: DirectoryEntry | undefined,
) {
  const path = directory ? `${directory}/meta.json` : "meta.json";
  const meta = storage.read(path);
  const index = indexName(meta?.format === "meta" ? meta : undefined)?.toLowerCase();

  if (index) {
    for (const child of storage.readDir(directory) ?? []) {
      const file = storage.read(child);
      if (file?.format === "page" && pageName(child) === index) return sidebarPosition(file);
    }
  }

  return sidebarPosition(entry?.index ?? entry?.readme);
}

function folderData(file: ContentStoragePageFile | undefined): FolderPageData | undefined {
  if (file?.format !== "page" || !("folder" in file.data)) return;

  const data = file.data.folder;
  if (!data || typeof data !== "object" || Array.isArray(data)) return;

  const parsed = folderPageSchema.safeParse(data);
  if (!parsed.success) return;

  const normalized = { ...parsed.data };
  if (normalized.metaOnly === false) delete normalized.metaOnly;
  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function implicitMetaData(
  source: ContentStoragePageFile,
  folder: FolderPageData | undefined,
  metaOnly: boolean,
): ContentStorageMetaFile["data"] {
  const { metaOnly: _metaOnly, ...folderConfig } = folder ?? {};
  const data: ContentStorageMetaFile["data"] = { ...folderConfig };
  if (!metaOnly) return data;

  const sidebarLabel = "sidebar_label" in source.data ? source.data.sidebar_label : undefined;
  const title =
    typeof sidebarLabel === "string" && sidebarLabel.trim()
      ? sidebarLabel
      : typeof source.data.title === "string" && source.data.title.trim()
        ? source.data.title
        : undefined;

  if (title) data.title = title;
  if (typeof source.data.description === "string" && source.data.description.trim()) {
    data.description = source.data.description;
  }
  if (source.data.icon !== undefined) data.icon = source.data.icon;
  if (data.pagesIndex?.toLowerCase() === pageName(source.path)) delete data.pagesIndex;

  return data;
}

function indexName(meta: ContentStorageMetaFile | undefined) {
  if (meta?.data.pagesIndex) return meta.data.pagesIndex;
  if (meta?.data.root) return;
  return INDEX_PAGE;
}

function candidatesFor(
  directory: string,
  meta: ContentStorageMetaFile | undefined,
  storage: ContentStorage,
  directories: Map<string, DirectoryEntry>,
) {
  const candidates: SidebarCandidate[] = [];
  const index = indexName(meta)?.toLowerCase();

  for (const path of storage.readDir(directory) ?? []) {
    const file = storage.read(path);

    if (file) {
      if (file.format !== "page" || pageName(path) === index) continue;

      candidates.push({
        name: pageSlug(path),
        path,
        type: "page",
        position: sidebarPosition(file),
      });
      continue;
    }

    if (!storage.readDir(path)) continue;

    const entry = directories.get(path);
    candidates.push({
      name: folderName(path),
      path,
      type: "folder",
      position: folderPosition(path, storage, entry),
    });
  }

  return candidates.sort(sortCandidates);
}

function applyPages(
  path: string,
  storage: ContentStorage,
  directories: Map<string, DirectoryEntry>,
) {
  const meta = storage.read(path);
  if (meta?.format !== "meta") return;

  const pages = originalPages.has(meta) ? originalPages.get(meta) : meta.data.pages;
  const candidates = candidatesFor(dirname(path), meta, storage, directories);
  const expanded = expandPages(pages, candidates);

  if (pages === undefined && expanded.length === 0) return;
  if (pages !== undefined && equalPages(pages, expanded)) return;

  const file: ContentStorageMetaFile = {
    ...meta,
    data: { ...meta.data, pages: expanded },
  };

  storage.write(path, file);
  originalPages.set(file, pages);
  if (implicitMetas.has(meta)) implicitMetas.add(file);
  if (flattenableMetas.has(meta)) flattenableMetas.add(file);
}

function flattenImplicitFolders(node: Node, storage: ContentStorage): Node {
  if (node.type !== "folder") return node;

  node.children = node.children.map((child) => flattenImplicitFolders(child, storage));
  const meta = node.$ref?.meta ? storage.read(node.$ref.meta) : undefined;

  if (
    node.children.length === 0 &&
    node.index &&
    !node.root &&
    meta?.format === "meta" &&
    flattenableMetas.has(meta)
  ) {
    return node.index;
  }

  return node;
}

function flattenImplicitRoot(root: Root, storage: ContentStorage): Root {
  root.children = root.children.map((child) => flattenImplicitFolders(child, storage));
  if (root.fallback) root.fallback = flattenImplicitRoot(root.fallback, storage);
  return root;
}

export const folderMetaPlugin = {
  name: "folder-meta",
  transformStorage({ storage }) {
    const directories = new Map<string, DirectoryEntry>();
    const metaOnlyPaths = new Set<string>();

    for (const directory of storage.folders.keys()) {
      directories.set(directory, { metaPaths: [] });
    }

    for (const [path, file] of storage.files) {
      const directory = dirname(path);
      const entry = directories.get(directory) ?? { metaPaths: [] };

      if (file.format === "meta") {
        entry.metaPaths.push(path);
      } else if (file.format === "page") {
        const name = pageName(path);
        if (name === INDEX_PAGE) entry.index = file;
        if (name === README_INDEX) entry.readme = file;
      }

      directories.set(directory, entry);
    }

    for (const [directory, entry] of directories) {
      const hasExplicitMeta = entry.metaPaths.some((path) => {
        const file = storage.read(path);
        return file?.format === "meta" && !implicitMetas.has(file);
      });

      if (folderData(entry.index)?.metaOnly && entry.index) {
        metaOnlyPaths.add(entry.index.path);
      }
      if (folderData(entry.readme)?.metaOnly && entry.readme) {
        metaOnlyPaths.add(entry.readme.path);
      }

      if (hasExplicitMeta) continue;

      const source = entry.index ?? entry.readme;
      if (!source) continue;

      const folder = folderData(source);
      const metaOnly = folder?.metaOnly === true;
      if (!folder && (entry.index || !entry.readme || !directory)) continue;

      const data = implicitMetaData(source, folder, metaOnly);
      if (!metaOnly && !data.pagesIndex && !entry.index && directory) {
        data.pagesIndex = README_INDEX;
      }

      const path = directory ? `${directory}/meta.json` : "meta.json";
      const file: ContentStorageMetaFile = {
        format: "meta",
        type: source.type,
        path,
        data,
      };

      storage.write(path, file);
      implicitMetas.add(file);
      if (!folder) flattenableMetas.add(file);
    }

    for (const path of metaOnlyPaths) storage.delete(path);

    for (const [directory, entry] of directories) {
      const defaultPath = directory ? `${directory}/meta.json` : "meta.json";
      const paths = entry.metaPaths.length > 0 ? entry.metaPaths : [defaultPath];
      let found = false;

      for (const path of paths) {
        if (storage.read(path)?.format !== "meta") continue;
        applyPages(path, storage, directories);
        found = true;
      }

      if (found) continue;

      const candidates = candidatesFor(directory, undefined, storage, directories);
      if (candidates.length === 0) continue;

      const source = entry.index ?? entry.readme;
      const file: ContentStorageMetaFile = {
        format: "meta",
        type: source?.type,
        path: defaultPath,
        data: { pages: candidates.map((candidate) => candidate.name) },
      };

      storage.write(defaultPath, file);
      implicitMetas.add(file);
      originalPages.set(file, undefined);
    }
  },
  transformPageTree: {
    folder(node) {
      if (
        node.children.length === 0 &&
        node.index &&
        !node.root &&
        node.collapsible === undefined
      ) {
        return { ...node, collapsible: false };
      }

      return node;
    },
    root(node) {
      return flattenImplicitRoot(node, this.storage);
    },
  },
} satisfies LoaderPlugin;
