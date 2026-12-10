export interface SidebarCandidate {
  name: string;
  path: string;
  type: "page" | "folder";
  position: number;
}

export function sortCandidates(a: SidebarCandidate, b: SidebarCandidate) {
  if (a.position !== b.position) {
    if (a.position === Number.POSITIVE_INFINITY) return 1;
    if (b.position === Number.POSITIVE_INFINITY) return -1;
    return a.position - b.position;
  }

  const type = Number(a.type === "folder") - Number(b.type === "folder");
  return type || a.path.localeCompare(b.path);
}

/**
 * Expand the automatic `"..."` / `"z...a"` ranges. A `"!page"` exclusion only
 * applies to an automatic range; without an auto token the explicit list is
 * returned unchanged, matching Fumadocs' page-list behavior.
 */
export function expandPages(pages: string[] | undefined, candidates: SidebarCandidate[]) {
  const items = pages ?? ["..."];
  const named = new Set<string>();
  const excluded = new Set<string>();

  for (const item of items) {
    if (item === "..." || item === "z...a") continue;

    if (item.startsWith("!")) {
      excluded.add(item.slice(1));
      continue;
    }

    if (item.startsWith("...")) {
      excluded.add(item.slice(3));
      continue;
    }

    named.add(item);
  }

  let remaining = candidates
    .filter((candidate) => !named.has(candidate.name) && !excluded.has(candidate.name))
    .map((candidate) => candidate.name);

  if (pages === undefined) return remaining;
  if (!items.some((item) => item === "..." || item === "z...a")) return pages;

  const expanded: string[] = [];

  for (const item of items) {
    if (item === "..." || item === "z...a") {
      expanded.push(...(item === "z...a" ? remaining.toReversed() : remaining));
      remaining = [];
    } else {
      expanded.push(item);
    }
  }

  return expanded;
}

export function equalPages(a: string[], b: string[]) {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}
