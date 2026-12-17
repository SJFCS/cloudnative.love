import type { Folder, Item, Node, Root } from "fumadocs-core/page-tree";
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

    const cards = directCards(folder, page.url, lang);
    if (cards.length === 0) return null;

    return (
      <Cards className="my-4">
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

function directCards(folder: Root | Folder, currentUrl: string, lang: string): AutoCard[] {
  const cards: AutoCard[] = [];
  const seen = new Set<string>();
  const add = (card: AutoCard | undefined) => {
    if (!card || card.href === currentUrl || seen.has(card.href)) return;
    seen.add(card.href);
    cards.push(card);
  };

  if (folder.type === "folder" && folder.index) {
    add(pageCard(folder.index, lang));
  }

  for (const child of folder.children) {
    if (child.type === "page") {
      add(pageCard(child, lang));
    } else if (child.type === "folder") {
      add(folderCard(child, lang));
    }
  }

  return cards;
}

function pageCard(node: Item, lang: string): AutoCard {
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

function folderCard(folder: Folder, lang: string): AutoCard | undefined {
  const target = folder.index ?? firstPage(folder);
  if (!target) return;

  const page = folder.index ? source.getNodePage(target, lang) : undefined;

  return {
    key: folder.$id ?? target.url,
    title: page?.data.title ?? folder.name,
    description: page?.data.description ?? folder.description,
    icon: folder.icon ?? target.icon,
    href: target.url,
    external: target.external,
  };
}

function firstPage(node: Node): Item | undefined {
  if (node.type === "page") return node;
  if (node.type !== "folder") return;
  if (node.index) return node.index;

  for (const child of node.children) {
    const page = firstPage(child);
    if (page) return page;
  }
}
