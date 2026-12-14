// Where the site runs: language, theme and the links of the current language. Paths: `/`, `/docs/<page>`,
// `/vi/`, `/vi/docs/<page>`.
import { createContext, useContext, type ReactNode } from "react";
import { DOCS, FIRST_DOC, type DocSlug } from "./content/docs-data";
import type { Lang } from "./i18n";

export type Theme = "light" | "dark";

export interface SiteHref {
  home: (lang?: Lang) => string;
  docs: (slug?: DocSlug, lang?: Lang) => string;
}

export interface SiteEnv {
  lang: Lang;
  setLang: (lang: Lang) => void;
  theme: Theme;
  toggleTheme: () => void;
  href: SiteHref;
}

export type SiteRoute =
  | { kind: "home"; lang: Lang }
  | { kind: "docs"; lang: Lang; slug: DocSlug }
  | { kind: "not-found"; lang: Lang };

const DOC_SLUGS = new Set<string>(DOCS.map((d) => d.slug));

export function parseSiteRoute(pathname: string): SiteRoute {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const parts = clean === "/" || clean === "" ? [] : clean.slice(1).split("/");
  const lang: Lang = parts[0] === "vi" ? "vi" : "en";
  const rest = lang === "vi" ? parts.slice(1) : parts;
  if (rest.length === 0) return { kind: "home", lang };
  if (rest[0] === "docs") {
    if (rest.length === 1) return { kind: "docs", lang, slug: FIRST_DOC };
    if (rest.length === 2 && DOC_SLUGS.has(rest[1]!)) return { kind: "docs", lang, slug: rest[1] as DocSlug };
  }
  return { kind: "not-found", lang };
}

/** The same page in the other language: `/docs/forms` ↔ `/vi/docs/forms`. */
export function toggleSiteLangPath(pathname: string, next: Lang): string {
  const isVi = pathname === "/vi" || pathname.startsWith("/vi/");
  const rest = isVi ? pathname.slice(3) || "/" : pathname || "/";
  if (next === "en") return rest;
  return rest === "/" ? "/vi/" : `/vi${rest}`;
}

export function createSiteHref(lang: Lang): SiteHref {
  return {
    home: (target = lang) => (target === "vi" ? "/vi/" : "/"),
    docs: (slug = FIRST_DOC, target = lang) => `${target === "vi" ? "/vi" : ""}/docs/${slug}`,
  };
}

const SiteEnvContext = createContext<SiteEnv>({
  lang: "en",
  setLang: () => {},
  theme: "light",
  toggleTheme: () => {},
  href: createSiteHref("en"),
});

export function SiteEnvProvider({ value, children }: { value: SiteEnv; children: ReactNode }) {
  return <SiteEnvContext.Provider value={value}>{children}</SiteEnvContext.Provider>;
}

export const useSiteEnv = (): SiteEnv => useContext(SiteEnvContext);
