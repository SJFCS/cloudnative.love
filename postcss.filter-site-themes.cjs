const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { parse } = require("yaml");

function selectorAttributeValues(selector, attribute) {
  const pattern = new RegExp(`\\[${attribute}=["']?([^\\]"']+)["']?\\]`, "g");
  return [...selector.matchAll(pattern)].map((match) => match[1]);
}

function filterInactiveSiteThemes() {
  return {
    postcssPlugin: "filter-inactive-site-themes",
    OnceExit(root) {
      if (process.env.NODE_ENV !== "production") return;

      const config = parse(readFileSync(resolve(process.cwd(), "content/config.yaml"), "utf8"));
      const activeTheme = config.site.theme;
      const activeBrandTheme = config.site.brandTheme;

      root.walkRules((rule) => {
        const themeIds = selectorAttributeValues(rule.selector, "data-dev-theme");
        if (themeIds.length > 0 && themeIds.some((id) => id !== activeTheme)) {
          rule.remove();
          return;
        }

        const brandThemeIds = selectorAttributeValues(rule.selector, "data-brand-theme");
        if (
          brandThemeIds.length > 0 &&
          (typeof activeBrandTheme !== "string" ||
            brandThemeIds.some((id) => id !== activeBrandTheme))
        ) {
          rule.remove();
        }
      });

      const atRules = [];
      root.walkAtRules((atRule) => atRules.push(atRule));
      for (const atRule of atRules.reverse()) {
        if (
          atRule.nodes?.length === 0 &&
          (atRule.name === "media" || atRule.name === "supports" || atRule.name === "container")
        ) {
          atRule.remove();
        }
      }
    },
  };
}

filterInactiveSiteThemes.postcss = true;

module.exports = filterInactiveSiteThemes;
