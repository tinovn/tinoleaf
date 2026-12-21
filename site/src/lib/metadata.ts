// Next.js Metadata API builders for Home, 404, and every Docs page across both editions and languages.
import type { Metadata } from "next";
import { siteText } from "../content/site-text";
import type { Lang } from "../i18n";
import { getDocPage } from "./docs-loader";
import type { DocEdition } from "./docs-types";
import { docPath, SITE_URL } from "./routes";

const OG_LOCALE: Record<Lang, string> = {
  vi: "vi_VN",
  en: "en_US",
};

export function rootMetadata(lang: Lang): Metadata {
  const other: Lang = lang === "vi" ? "en" : "vi";
  return {
    metadataBase: new URL(SITE_URL),
    icons: {
      icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    },
    openGraph: {
      siteName: "Tinoleaf",
      type: "website",
      locale: OG_LOCALE[lang],
      alternateLocale: [OG_LOCALE[other]],
    },
    twitter: {
      card: "summary",
    },
  };
}

export function homeMetadata(lang: Lang): Metadata {
  const s = siteText(lang);
  const url = lang === "vi" ? "/vi" : "/";
  return {
    title: s.homeMetaTitle,
    description: s.homeMetaDesc,
    alternates: {
      canonical: url,
      languages: {
        en: "/",
        vi: "/vi",
        "x-default": "/",
      },
    },
    openGraph: {
      title: s.homeMetaTitle,
      description: s.homeMetaDesc,
      url,
      siteName: "Tinoleaf",
      locale: OG_LOCALE[lang],
      type: "website",
    },
    twitter: {
      card: "summary",
      title: s.homeMetaTitle,
      description: s.homeMetaDesc,
    },
  };
}

export function docMetadata(edition: DocEdition, slug: string, lang: Lang): Metadata {
  const s = siteText(lang);
  const page = getDocPage(edition, lang, slug);
  if (!page) return {};
  const editionName = edition === "php" ? "PHP" : edition === "go" ? "Go" : "Rust";
  const title = `${page.title} — ${s.navDocs} (${editionName}) — Tinoleaf`;
  const description = page.description.replaceAll("`", "");
  const enPath = docPath(page.slug, "en", edition);
  const viPath = docPath(page.slug, "vi", edition);
  const url = lang === "vi" ? viPath : enPath;
  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: {
        en: enPath,
        vi: viPath,
        "x-default": enPath,
      },
    },
    openGraph: {
      title,
      description,
      url,
      siteName: "Tinoleaf",
      locale: OG_LOCALE[lang],
      type: "website",
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}

export function notFoundMetadata(lang: Lang): Metadata {
  const s = siteText(lang);
  return {
    title: s.notFoundMetaTitle,
    description: s.notFoundText,
    robots: {
      index: false,
      follow: false,
    },
  };
}
