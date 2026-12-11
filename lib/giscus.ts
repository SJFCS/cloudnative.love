export function getGiscusDiscussionKey(section: "docs" | "blog", slugs: readonly string[]) {
  return `${section}/${slugs.join("/") || "index"}`;
}
