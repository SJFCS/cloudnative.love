export interface HomeMetaCopy {
  title: string;
  description: string;
}

const homeMetaCopy: Record<string, HomeMetaCopy> = {
  zh: {
    title: "云原生实践：文档、博客、排错笔记与工具链",
    description:
      "本站记录云原生相关笔记和实践，包括文档整理、博客文章、排错记录和工具链使用心得。把遇到的问题和解决过程整理下来。",
  },
  en: {
    title: "Cloud native, with love",
    description:
      "Cloud native notes that are practical, reproducible, and written to be understood. Explore the docs, field notes, and open-source workbench.",
  },
};

export function getHomeMetaCopy(lang: string) {
  return homeMetaCopy[lang] ?? homeMetaCopy.zh;
}
