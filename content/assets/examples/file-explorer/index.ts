export interface SiteConfig {
  name: string;
  locale: "zh" | "en";
}

export function siteLabel(config: SiteConfig) {
  return `${config.name} (${config.locale})`;
}
