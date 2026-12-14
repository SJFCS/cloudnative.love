import { resolve } from "node:path";

const themeFilterPluginPath = resolve(process.cwd(), "postcss.filter-site-themes.cjs");

const config = {
  plugins: {
    "@tailwindcss/postcss": {},
    [themeFilterPluginPath]: {},
  },
};

export default config;
