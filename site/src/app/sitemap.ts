import type { MetadataRoute } from "next";
import { DOCS } from "../content/docs-data";
import { SITE_URL } from "../lib/routes";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const homeLanguages = {
    en: `${SITE_URL}/`,
    vi: `${SITE_URL}/vi`,
    "x-default": `${SITE_URL}/`,
  };

  const entries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, alternates: { languages: homeLanguages } },
    { url: `${SITE_URL}/vi`, alternates: { languages: homeLanguages } },
  ];

  for (const doc of DOCS) {
    const enUrl = `${SITE_URL}/docs/${doc.slug}`;
    const viUrl = `${SITE_URL}/vi/docs/${doc.slug}`;
    const languages = { en: enUrl, vi: viUrl, "x-default": enUrl };
    entries.push({ url: enUrl, alternates: { languages } });
    entries.push({ url: viUrl, alternates: { languages } });
  }

  return entries;
}
