import { getContentConfig } from "./content-config";

const envSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();

export const siteUrl = envSiteUrl || getContentConfig().site.url;
