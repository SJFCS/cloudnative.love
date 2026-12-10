import { usePathname } from "fumadocs-core/framework";
import type * as PageTree from "fumadocs-core/page-tree";
import { useTreeContext, useTreePath } from "fumadocs-ui/contexts/tree";
import { createContext, type FC, Fragment, type ReactNode, use, useMemo } from "react";
import { isActive } from "../../lib/urls";
import type * as Base from "./base";

export interface SidebarPageTreeComponents {
  Item: FC<{ item: PageTree.Item }>;
  Folder: FC<{ item: PageTree.Folder; children: ReactNode }>;
  Separator: FC<{ item: PageTree.Separator }>;
}

interface RendererContextValue extends Partial<SidebarPageTreeComponents> {
  pathname: string;
  components: InternalComponents;
}

type RootWithStableId = PageTree.Root & { $stableId?: string };

const RendererContext = createContext<RendererContextValue | null>(null);

export type InternalComponents = Pick<
  typeof Base,
  | "SidebarSeparator"
  | "SidebarFolder"
  | "SidebarFolderLink"
  | "SidebarFolderContent"
  | "SidebarFolderTrigger"
  | "SidebarItem"
>;

function renderList(nodes: PageTree.Node[]) {
  return nodes.map((node) => <PageTreeNode key={getNodeKey(node)} node={node} />);
}

const generatedNodeKeys = new WeakMap<PageTree.Node, string>();
let nextGeneratedNodeKey = 0;

function getNodeKey(node: PageTree.Node): string {
  if (node.$id) return node.$id;
  if (node.type === "page") return node.url;

  let key = generatedNodeKeys.get(node);
  if (!key) {
    key = `page-tree-node-${++nextGeneratedNodeKey}`;
    generatedNodeKeys.set(node, key);
  }
  return key;
}

function PageTreeNode({ node }: { node: PageTree.Node }) {
  const renderer = use(RendererContext);
  const path = useTreePath();
  if (!renderer) throw new Error("Missing PageTree renderer context.");

  const {
    Separator,
    Item,
    Folder,
    pathname,
    components: {
      SidebarFolder,
      SidebarFolderContent,
      SidebarFolderLink,
      SidebarFolderTrigger,
      SidebarSeparator,
      SidebarItem,
    },
  } = renderer;

  if (node.type === "separator") {
    if (Separator) return <Separator item={node} />;
    return (
      <SidebarSeparator>
        {node.icon}
        {node.name}
      </SidebarSeparator>
    );
  }

  if (node.type === "folder") {
    if (Folder) return <Folder item={node}>{renderList(node.children)}</Folder>;

    return (
      <SidebarFolder
        collapsible={node.collapsible}
        active={path.includes(node)}
        defaultOpen={node.defaultOpen}
      >
        {node.index ? (
          <SidebarFolderLink
            href={node.index.url}
            active={isActive(node.index.url, pathname)}
            external={node.index.external}
          >
            {node.icon}
            {node.name}
          </SidebarFolderLink>
        ) : (
          <SidebarFolderTrigger>
            {node.icon}
            {node.name}
          </SidebarFolderTrigger>
        )}
        <SidebarFolderContent>{renderList(node.children)}</SidebarFolderContent>
      </SidebarFolder>
    );
  }

  if (Item) return <Item item={node} />;
  return (
    <SidebarItem
      href={node.url}
      external={node.external}
      active={isActive(node.url, pathname)}
      icon={node.icon}
    >
      {node.name}
    </SidebarItem>
  );
}

/**
 * Render sidebar items from page tree
 */
export function SidebarPageTree({
  components,
  Folder,
  Item,
  Separator,
}: {
  components: InternalComponents;
} & Partial<SidebarPageTreeComponents>) {
  const { root, full } = useTreeContext();
  const pathname = usePathname();
  const stableRootId =
    root === full ? ((full as RootWithStableId).$stableId ?? root.$id) : root.$id;

  return (
    <RendererContext
      value={useMemo(
        () => ({ Folder, Item, Separator, pathname, components }),
        [Folder, Item, Separator, pathname, components],
      )}
    >
      <Fragment key={stableRootId}>{renderList(root.children)}</Fragment>
    </RendererContext>
  );
}
