import type { Folder, Item, Root } from "fumadocs-core/page-tree";
import { Card, Cards } from "fumadocs-ui/components/card";
import type { ReactNode } from "react";
import type { ContentLinkPage } from "@/lib/content-links";
import { source } from "@/lib/source";

interface AutoCard {
  key: string;
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  href: string;
  external?: boolean;
}

export function createAutoCards(page: Pick<ContentLinkPage, "url">, lang: string) {
  return () => {
    const tree = source.getPageTree(lang);
    const folder = findContainingFolder(tree, page.url);
    if (!folder) return null;

    const cards = directPages(folder, page.url, lang);
    if (cards.length === 0) return null;

    return (
      <Cards>
        {cards.map((card) => (
          <Card
            key={card.key}
            title={card.title}
            description={card.description}
            icon={card.icon}
            href={card.href}
            external={card.external}
          />
        ))}
      </Cards>
    );
  };
}

function findContainingFolder(node: Root | Folder, url: string): Root | Folder | undefined {
  for (const child of node.children) {
    if (child.type === "page" && child.url === url) return node;
    if (child.type !== "folder") continue;
    if (child.index?.url === url) return child;

    const nested = findContainingFolder(child, url);
    if (nested) return nested;
  }
}

function directPages(folder: Root | Folder, currentUrl: string, lang: string): AutoCard[] {
  const nodes: Item[] = [];

  if (folder.type === "folder" && folder.index && folder.index.url !== currentUrl) {
    nodes.push(folder.index);
  }

  for (const child of folder.children) {
    if (child.type === "page" && child.url !== currentUrl) nodes.push(child);
  }

  return nodes.map((node) => toAutoCard(node, lang));
}

function toAutoCard(node: Item, lang: string): AutoCard {
  const page = source.getNodePage(node, lang);

  return {
    key: node.$id ?? node.url,
    title: page?.data.title ?? node.name,
    description: page?.data.description ?? node.description,
    icon: node.icon,
    href: node.url,
    external: node.external,
  };
}
