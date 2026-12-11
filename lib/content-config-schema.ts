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
