export const searchSections = ["docs", "blog", "guide", "framework", "headless"] as const;
export const searchVariants = ["nextjs", "react-router"] as const;
export const searchFilterModes = ["and", "or"] as const;

export type SearchSection = (typeof searchSections)[number];
export type SearchVariant = (typeof searchVariants)[number];
export type SearchFilterMode = (typeof searchFilterModes)[number];

export const searchSectionVariants: Record<SearchSection, readonly SearchVariant[]> = {
  docs: [],
  blog: [],
  guide: [],
  framework: searchVariants,
  headless: searchVariants,
};

const docsSectionTags = new Set<string>(["guide", "framework", "headless"]);
const variantTags = new Set<string>(searchVariants);

export function getSearchTags(slugs: readonly string[]): string[] {
  const [section, variant] = slugs;
  if (section === undefined || !docsSectionTags.has(section)) return [];

  const tags = [section];

  if (
    variant &&
    variantTags.has(variant) &&
    searchSectionVariants[section as SearchSection].includes(variant as SearchVariant)
  ) {
    tags.push(variant);
  }
  return tags;
}

export interface SearchFilterOption {
  name: string;
  description: string;
  value?: string;
}

export function getSearchFilterConfig(locale?: string) {
  const isZh = locale === "zh";

  return {
    label: isZh ? "筛选" : "Filter",
    section: {
      label: isZh ? "范围" : "Scope",
      options: [
        {
          name: isZh ? "全部" : "All",
          description: isZh ? "显示全部文档与博客" : "Search docs and blog posts",
          value: undefined,
        },
        {
          name: isZh ? "文档" : "Docs",
          description: isZh ? "搜索全部文档" : "Search all documentation",
          value: "docs",
        },
        {
          name: isZh ? "博客" : "Blog",
          description: isZh ? "搜索全部博客文章" : "Search all blog posts",
          value: "blog",
        },
        {
          name: isZh ? "指南" : "Guides",
          description: isZh ? "站点使用与维护指南" : "Site usage and maintenance guides",
          value: "guide",
        },
        {
          name: "Framework",
          description: isZh
            ? "使用完整文档 UI 的框架集成"
            : "Framework integrations with the full documentation UI",
          value: "framework",
        },
        {
          name: "Headless",
          description: isZh
            ? "不依赖内置文档 UI 的接入方式"
            : "Integrations without the built-in documentation UI",
          value: "headless",
        },
      ] satisfies SearchFilterOption[],
    },
    variant: {
      label: isZh ? "分类" : "Category",
      options: [
        {
          name: isZh ? "不限" : "Any",
          description: isZh ? "不按文档分类筛选" : "Do not filter by docs category",
          value: undefined,
        },
        {
          name: "Next.js",
          description: isZh ? "Next.js 实现" : "Next.js implementation",
          value: "nextjs",
        },
        {
          name: "React Router",
          description: isZh ? "React Router 实现" : "React Router implementation",
          value: "react-router",
        },
      ] satisfies SearchFilterOption[],
    },
  };
}
