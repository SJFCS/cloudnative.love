export function getBlogListCopy(lang: string) {
  return lang === "zh"
    ? {
        title: "博客",
        empty: "还没有文章，稍后再来看看。",
      }
    : {
        title: "Blog",
        empty: "No posts yet. Check back soon.",
      };
}
