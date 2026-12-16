export function getBlogListCopy(lang: string) {
  return lang === "zh"
    ? {
        title: "博客",
        description: "记录云原生实践、工具链与学习笔记。",
        tags: "查看全部标签",
        empty: "还没有文章，稍后再来看看。",
      }
    : {
        title: "Blog",
        description: "Notes on cloud native practices, tooling, and learning.",
        tags: "Browse all tags",
        empty: "No posts yet. Check back soon.",
      };
}
