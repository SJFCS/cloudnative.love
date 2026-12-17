import { z } from "zod";
import { blogLayouts, defaultBlogLayout } from "./blog-layout";
import {
  articleNavPlacements,
  articleNavTabs,
  defaultArticleNavPlacement,
  defaultArticleNavTab,
  defaultRelatedLimit,
} from "./blog-navigation-shared";
import { type BrandThemeSelection, isBrandThemeSelection } from "./brand-themes";
import { type DevThemeId, isDevThemeId } from "./dev-themes";
import { i18n } from "./i18n";
import { normalizeResumeIconifyIconName } from "./resume-icons.mjs";
import { type SiteMenuCollapse, siteMenuCollapseValues } from "./site-menu";
import {
  defaultScrollMode,
  defaultScrollValue,
  isScrollModeId,
  isScrollValueValid,
  type ScrollModeId,
} from "./smooth-scroll-settings";
import { defaultThemeMode, themeModes } from "./theme-mode";

const codeBlockConfigSchema = z.object({
  lineNumbers: z.boolean().default(false),
  showLanguage: z.boolean().default(true),
  noHeader: z.boolean().default(false),
});

const siteAssetSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value) => {
    if (value.startsWith("/")) return true;

    try {
      new URL(value);
      return true;
    } catch {
      return false;
    }
  }, "Expected a root-relative path or absolute URL");

const githubRepositoryUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((value) => {
    const url = new URL(value);
    return url.hostname === "github.com" && url.pathname.split("/").filter(Boolean).length >= 2;
  }, "Expected a GitHub repository URL");

const contentSourceConfigSchema = z
  .object({
    repo: githubRepositoryUrlSchema.optional(),
    branch: z.string().trim().min(1).optional(),
    repoPath: z
      .string()
      .trim()
      .transform((value) => value.replace(/^\/+|\/+$/g, ""))
      .refine((value) => {
        if (!value) return true;
        if (value.includes("\\")) return false;
        return value.split("/").every((segment) => segment && segment !== "." && segment !== "..");
      }, "Expected a repository-relative path without empty, . or .. segments")
      .optional(),
  })
  .strict();

const contentSourcesConfigSchema = z
  .object({
    docs: contentSourceConfigSchema.optional(),
    blog: contentSourceConfigSchema.optional(),
  })
  .strict();

const siteMenuLanguages = new Set<string>(i18n.languages);

const localizedTextSchema = z.union([
  z.string().trim().min(1),
  z.record(z.string(), z.string().trim().min(1)).superRefine((value, context) => {
    const entries = Object.entries(value);

    if (entries.length === 0) {
      context.addIssue({
        code: "custom",
        message: "Expected at least one locale",
      });
    }

    for (const [language] of entries) {
      if (!siteMenuLanguages.has(language)) {
        context.addIssue({
          code: "custom",
          path: [language],
          message: `Unknown locale "${language}"; expected one of ${i18n.languages.join(", ")}`,
        });
      }
    }
  }),
]);

const siteMenuItemTextSchema = localizedTextSchema;
const iconifyIconIdSchema = z
  .string()
  .trim()
  .min(1)
  .refine(
    (value) => normalizeResumeIconifyIconName(value) !== null,
    "Expected a full Iconify icon ID such as lucide:newspaper or simple-icons:github",
  );

export interface SiteMenuLinkConfig {
  label: string | Record<string, string>;
  href?: string | Record<string, string>;
  icon?: string;
  collapse?: SiteMenuCollapse;
  prefetch?: boolean;
  children?: SiteMenuLinkConfig[];
}

const siteMenuLinkSchema: z.ZodType<SiteMenuLinkConfig> = z.lazy(() =>
  z
    .object({
      label: siteMenuItemTextSchema,
      href: siteMenuItemTextSchema.optional(),
      icon: iconifyIconIdSchema.optional(),
      collapse: z.enum(siteMenuCollapseValues).optional(),
      prefetch: z.boolean().optional(),
      children: z.array(siteMenuLinkSchema).default([]),
    })
    .strict()
    .superRefine((link, context) => {
      if (!link.href && !link.children?.length) {
        context.addIssue({
          code: "custom",
          path: ["href"],
          message: "A menu link needs an href or at least one child",
        });
      }
    }),
);

const siteMoreMenuConfigSchema = z
  .object({
    prefetch: z.boolean().default(false),
    links: z.array(siteMenuLinkSchema).default([]),
  })
  .superRefine(({ links }, context) => {
    const validateChildren = (items: SiteMenuLinkConfig[], path: PropertyKey[]) => {
      items.forEach((item, index) => {
        if (item.collapse) {
          context.addIssue({
            code: "custom",
            path: [...path, index, "collapse"],
            message: "collapse is only available on top-level menu links",
          });
        }
        if (item.children?.length) {
          validateChildren(item.children, [...path, index, "children"]);
        }
      });
    };

    links.forEach((link, index) => {
      if (link.children?.length) {
        validateChildren(link.children, ["links", index, "children"]);
      }
    });
  });

const fileExplorerConfigSchema = z.object({
  sidebarOpen: z.boolean().default(true),
});

const pageFooterConfigSchema = z.object({
  gitInfo: z.boolean().default(true),
});

const encryptedPagesConfigSchema = z.object({
  autoOpenDialog: z.boolean().default(false),
  gitInfo: z.boolean().default(false),
  comments: z.boolean().default(false),
});

const featureToggleConfigSchema = z
  .object({
    enabled: z.boolean().default(true),
  })
  .strict();

const homeActionVariants = ["primary", "secondary", "github"] as const;

const homeHeroActionSchema = z
  .object({
    active: z.boolean().default(true),
    label: localizedTextSchema,
    href: localizedTextSchema,
    icon: iconifyIconIdSchema.optional(),
    variant: z.enum(homeActionVariants).default("secondary"),
    arrow: z.boolean().default(true),
  })
  .strict();

const homeTerminalConfigSchema = z
  .object({
    cast: siteAssetSchema.default("/home.cast"),
  })
  .strict();

const homeHeroConfigSchema = z
  .object({
    eyebrow: localizedTextSchema.optional(),
    title: localizedTextSchema.optional(),
    description: localizedTextSchema.optional(),
    actions: z.array(homeHeroActionSchema).optional(),
    tags: z.array(localizedTextSchema).optional(),
    terminal: homeTerminalConfigSchema.optional(),
    footer: z
      .object({
        left: localizedTextSchema.optional(),
        right: localizedTextSchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const homeNotesConfigSchema = z
  .object({
    limit: z.number().int().min(1).max(9).default(3),
  })
  .strict();

const homeSeoConfigSchema = z
  .object({
    title: localizedTextSchema.optional(),
    description: localizedTextSchema.optional(),
  })
  .strict();

const homeConfigSchema = z
  .object({
    hero: homeHeroConfigSchema.optional(),
    notes: homeNotesConfigSchema.optional(),
    seo: homeSeoConfigSchema.optional(),
  })
  .strict();

const terminalConfigSchema = z.object({
  autoPlay: z.boolean().default(false),
  collapsed: z.boolean().default(false),
  loop: z.union([z.boolean(), z.number().min(0)]).default(false),
  maxLines: z.number().int().min(1).default(6),
  fit: z.union([z.enum(["width", "height", "both", "none"]), z.literal(false)]).default("width"),
  theme: z.string().trim().min(1).default("auto"),
  terminalFontSize: z
    .union([z.string(), z.number().positive()])
    .default("medium")
    .transform((value) => (typeof value === "number" ? `${value}px` : value.trim()))
    .refine((value) => value.length > 0, "Expected a terminal font size"),
});

const giscusConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    pages: z.enum(["blog", "docs", "all"]).default("blog"),
    repo: z.string().trim(),
    repoId: z.string().trim().default(""),
    category: z.string().trim().min(1).default("General"),
    categoryId: z.string().trim().default(""),
    mapping: z
      .enum(["pathname", "url", "title", "og:title", "specific", "number"])
      .default("pathname"),
    strict: z.boolean().default(false),
    reactionsEnabled: z.boolean().default(true),
    emitMetadata: z.boolean().default(false),
    inputPosition: z.enum(["top", "bottom"]).default("bottom"),
    loading: z.enum(["lazy", "eager"]).default("lazy"),
  })
  .superRefine((config, context) => {
    if (!config.enabled) return;

    if (!config.repo) {
      context.addIssue({
        code: "custom",
        path: ["repo"],
        message: "repo is required when Giscus is enabled",
      });
    }
    if (!config.repoId) {
      context.addIssue({
        code: "custom",
        path: ["repoId"],
        message: "repoId is required when Giscus is enabled",
      });
    }
    if (!config.categoryId) {
      context.addIssue({
        code: "custom",
        path: ["categoryId"],
        message: "categoryId is required when Giscus is enabled",
      });
    }
  });

const siteConfigSchema = z
  .object({
    title: z.string().trim().min(1),
    description: localizedTextSchema,
    url: z.string().trim().url(),
    favicon: siteAssetSchema.default("/icon.svg"),
    titleIcon: z.union([siteAssetSchema, z.literal(false)]).optional(),
    github: z.object({
      url: githubRepositoryUrlSchema,
      branch: z.string().trim().min(1).default("main"),
    }),
    contentSources: contentSourcesConfigSchema.optional(),
    theme: z
      .custom<DevThemeId>((value) => typeof value === "string" && isDevThemeId(value), {
        message: "Expected a valid theme id",
      })
      .default("neutral"),
    defaultTheme: z.enum(themeModes).default(defaultThemeMode),
    brandTheme: z
      .custom<BrandThemeSelection>((value) => isBrandThemeSelection(value), {
        message: "Expected a valid brand theme id or false",
      })
      .default("classic"),
    moreMenu: siteMoreMenuConfigSchema.default({
      prefetch: false,
      links: [],
    }),
    pageFooter: pageFooterConfigSchema.default({
      gitInfo: true,
    }),
    encryptedPages: encryptedPagesConfigSchema.default({
      autoOpenDialog: false,
      gitInfo: false,
      comments: false,
    }),
    encryption: featureToggleConfigSchema.default({ enabled: true }),
    resume: featureToggleConfigSchema.default({ enabled: true }),
    giscus: giscusConfigSchema.default({
      enabled: false,
      pages: "blog",
      repo: "",
      repoId: "",
      category: "General",
      categoryId: "",
      mapping: "pathname",
      strict: false,
      reactionsEnabled: true,
      emitMetadata: false,
      inputPosition: "bottom",
      loading: "lazy",
    }),
  })
  .superRefine((site, context) => {
    if (site.resume.enabled && !site.encryption.enabled) {
      context.addIssue({
        code: "custom",
        path: ["resume", "enabled"],
        message: "site.resume.enabled requires site.encryption.enabled",
      });
    }
  });

const componentsConfigSchema = z.object({
  codeBlock: codeBlockConfigSchema.default({
    lineNumbers: false,
    showLanguage: true,
    noHeader: false,
  }),
  fileExplorer: fileExplorerConfigSchema.default({
    sidebarOpen: true,
  }),
  terminal: terminalConfigSchema.default({
    autoPlay: false,
    collapsed: false,
    loop: false,
    maxLines: 6,
    fit: "width",
    theme: "auto",
    terminalFontSize: "medium",
  }),
});

const blogArticleNavConfigSchema = z.object({
  placement: z.enum(articleNavPlacements).default(defaultArticleNavPlacement),
  defaultTab: z.enum(articleNavTabs).default(defaultArticleNavTab),
  relatedLimit: z.number().int().min(0).max(6).default(defaultRelatedLimit),
});

const defaultBlogSeoConfig = {
  title: {
    zh: "博客",
    en: "Blog",
  },
  description: {
    zh: "记录云原生实践、工具链与学习笔记。",
    en: "Notes on cloud native practices, tooling, and learning.",
  },
};

const blogSeoConfigSchema = z.object({
  title: localizedTextSchema.default(defaultBlogSeoConfig.title),
  description: localizedTextSchema.default(defaultBlogSeoConfig.description),
});

const blogConfigSchema = z.object({
  defaultLayout: z.enum(blogLayouts).default(defaultBlogLayout),
  showImages: z.boolean().default(true),
  seo: blogSeoConfigSchema.default(defaultBlogSeoConfig),
  articleNav: blogArticleNavConfigSchema.default({
    placement: defaultArticleNavPlacement,
    defaultTab: defaultArticleNavTab,
    relatedLimit: defaultRelatedLimit,
  }),
});

const smoothScrollConfigSchema = z.object({
  mode: z
    .custom<ScrollModeId>((value) => typeof value === "string" && isScrollModeId(value), {
      message: "Expected off, lerp, or duration",
    })
    .default(defaultScrollMode),
  value: z.number().finite().min(0).default(defaultScrollValue),
});

const smoothScrollConfigSchemaWithValidation = smoothScrollConfigSchema.superRefine(
  ({ mode, value }, context) => {
    if (!isScrollValueValid(mode, value)) {
      context.addIssue({
        code: "custom",
        message: `Invalid value for ${mode} scroll mode`,
        path: ["value"],
      });
    }
  },
);

export const contentConfigSchema = z.object({
  site: siteConfigSchema,
  home: homeConfigSchema.optional(),
  components: componentsConfigSchema.default({
    codeBlock: {
      lineNumbers: false,
      showLanguage: true,
      noHeader: false,
    },
    fileExplorer: {
      sidebarOpen: true,
    },
    terminal: {
      autoPlay: false,
      collapsed: false,
      loop: false,
      maxLines: 6,
      fit: "width",
      theme: "auto",
      terminalFontSize: "medium",
    },
  }),
  blog: blogConfigSchema.default({
    defaultLayout: defaultBlogLayout,
    showImages: true,
    seo: defaultBlogSeoConfig,
    articleNav: {
      placement: defaultArticleNavPlacement,
      defaultTab: defaultArticleNavTab,
      relatedLimit: defaultRelatedLimit,
    },
  }),
  smoothScroll: smoothScrollConfigSchemaWithValidation.default({
    mode: defaultScrollMode,
    value: defaultScrollValue,
  }),
});

export type ContentConfig = z.infer<typeof contentConfigSchema>;
