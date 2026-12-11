import { z } from "zod";
import {
  articleNavPlacements,
  articleNavTabs,
  defaultArticleNavPlacement,
  defaultArticleNavTab,
  defaultRelatedLimit,
} from "./blog-navigation-shared";
import { type BrandThemeId, isBrandThemeId } from "./brand-themes";
import { type DevThemeId, isDevThemeId } from "./dev-themes";
import {
  defaultScrollMode,
  defaultScrollValue,
  isScrollModeId,
  isScrollValueValid,
  type ScrollModeId,
} from "./smooth-scroll-settings";

const codeBlockConfigSchema = z.object({
  lineNumbers: z.boolean().default(false),
  showLanguage: z.boolean().default(true),
  noHeader: z.boolean().default(false),
});

const siteConfigSchema = z.object({
  name: z.string().trim().min(1),
  github: z.object({
    url: z
      .string()
      .url()
      .refine((value) => {
        const url = new URL(value);
        return url.hostname === "github.com" && url.pathname.split("/").filter(Boolean).length >= 2;
      }, "Expected a GitHub repository URL"),
    branch: z.string().trim().min(1).default("main"),
  }),
  theme: z
    .custom<DevThemeId>((value) => typeof value === "string" && isDevThemeId(value), {
      message: "Expected a valid theme id",
    })
    .default("neutral"),
  brandTheme: z
    .custom<BrandThemeId>((value) => typeof value === "string" && isBrandThemeId(value), {
      message: "Expected a valid brand theme id",
    })
    .default("classic"),
});

const fileExplorerConfigSchema = z.object({
  sidebarOpen: z.boolean().default(true),
});

const pageFooterConfigSchema = z.object({
  gitInfo: z.boolean().default(true),
});

const terminalConfigSchema = z.object({
  collapsed: z.boolean().default(false),
  maxLines: z.number().int().min(1).default(6),
  fit: z.union([z.enum(["width", "height", "both", "none"]), z.literal(false)]).default("width"),
  theme: z.string().trim().min(1).default("monokai"),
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
    repo: z.string().trim().min(1).default("SJFCS/cloudnative.love"),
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
    theme: z
      .object({
        light: z.string().trim().min(1).default("light"),
        dark: z.string().trim().min(1).default("dark"),
      })
      .default({
        light: "light",
        dark: "dark",
      }),
    lang: z.string().trim().default(""),
    loading: z.enum(["lazy", "eager"]).default("lazy"),
  })
  .superRefine((config, context) => {
    if (!config.enabled) return;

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

const blogArticleNavConfigSchema = z.object({
  placement: z.enum(articleNavPlacements).default(defaultArticleNavPlacement),
  defaultTab: z.enum(articleNavTabs).default(defaultArticleNavTab),
  relatedLimit: z.number().int().min(0).max(6).default(defaultRelatedLimit),
});

const blogConfigSchema = z.object({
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
  codeBlock: codeBlockConfigSchema.default({
    lineNumbers: false,
    showLanguage: true,
    noHeader: false,
  }),
  fileExplorer: fileExplorerConfigSchema.default({
    sidebarOpen: true,
  }),
  pageFooter: pageFooterConfigSchema.default({
    gitInfo: true,
  }),
  terminal: terminalConfigSchema.default({
    collapsed: false,
    maxLines: 6,
    fit: "width",
    theme: "monokai",
    terminalFontSize: "medium",
  }),
  giscus: giscusConfigSchema.default({
    enabled: false,
    pages: "blog",
    repo: "SJFCS/cloudnative.love",
    repoId: "",
    category: "General",
    categoryId: "",
    mapping: "pathname",
    strict: false,
    reactionsEnabled: true,
    emitMetadata: false,
    inputPosition: "bottom",
    theme: {
      light: "light",
      dark: "dark",
    },
    lang: "",
    loading: "lazy",
  }),
  blog: blogConfigSchema.default({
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
