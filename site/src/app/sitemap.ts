import type { MetadataRoute } from "next";
import { getEditionSlugs } from "../lib/docs-loader";
import type { DocEdition } from "../lib/docs-types";
import { docPath, SITE_URL } from "../lib/routes";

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
    { url: `${SITE_URL}/demo` },
  ];

  for (const edition of ["rust", "go", "php"] as DocEdition[]) {
    for (const slug of getEditionSlugs(edition)) {
      const enUrl = `${SITE_URL}${docPath(slug, "en", edition)}`;
      const viUrl = `${SITE_URL}${docPath(slug, "vi", edition)}`;
      const languages = { en: enUrl, vi: viUrl, "x-default": enUrl };
      entries.push({ url: enUrl, alternates: { languages } });
      entries.push({ url: viUrl, alternates: { languages } });
    }
  }

  return entries;
}
