export const searchSections = ["guide", "framework", "headless"] as const;
export const searchVariants = ["nextjs", "react-router"] as const;

export type SearchSection = (typeof searchSections)[number];
export type SearchVariant = (typeof searchVariants)[number];

export const searchSectionVariants: Record<SearchSection, readonly SearchVariant[]> = {
  guide: [],
  framework: searchVariants,
  headless: searchVariants,
};

const sectionTags = new Set<string>(searchSections);
const variantTags = new Set<string>(searchVariants);

export function getSearchTags(slugs: readonly string[]): string[] {
  const sectionIndex = slugs.findIndex((slug) => sectionTags.has(slug));
  if (sectionIndex === -1) return [];

  const section = slugs[sectionIndex];
  const variant = slugs[sectionIndex + 1];
  const tags = [section];

  if (variant && variantTags.has(variant)) tags.push(variant);
  return tags;
}

export interface SearchFilterOption {
  name: string;
  description: string;
  value?: SearchSection | SearchVariant;
}

export function getSearchFilterConfig(locale?: string) {
  const isZh = locale === "zh";

  return {
    label: isZh ? "筛选" : "Filter",
    section: {
      label: isZh ? "文档" : "Docs",
      options: [
        {
          name: isZh ? "全部" : "All",
          description: isZh ? "显示全部文档" : "Search all documentation",
          value: undefined,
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
          name: isZh ? "全部" : "All",
          description: isZh ? "显示全部分类" : "Search all categories",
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
