export interface HomeMetaCopy {
  title: string;
  description: string;
}

const homeMetaCopy: Record<string, HomeMetaCopy> = {
  zh: {
    title: "云原生实践：文档、博客、排错笔记与工具链",
    description:
      "本站记录云原生相关笔记与实践，涵盖文档整理、博客文章、排错记录及工具链使用心得，将日常工作中遇到的问题与解决过程系统整理下来，便于回顾复盘与经验分享，持续积累沉淀。",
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
