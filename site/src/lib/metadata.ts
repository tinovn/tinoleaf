// Next.js Metadata API builders for every page in both English and Vietnamese.
import type { Metadata } from "next";
import { DOCS, type DocSlug } from "../content/docs-data";
import { siteText } from "../content/site-text";
import type { Lang } from "../i18n";
import { SITE_URL } from "./routes";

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

export function docMetadata(slug: DocSlug, lang: Lang): Metadata {
  const s = siteText(lang);
  const page = DOCS.find((d) => d.slug === slug) ?? DOCS[0]!;
  const title = `${page.title[lang]} — ${s.navDocs} — Tinoleaf`;
  const description = page.lead[lang].replaceAll("`", "");
  const enPath = `/docs/${page.slug}`;
  const viPath = `/vi/docs/${page.slug}`;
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
