// Pure route helpers shared by Server Components (Metadata, sitemap) and Client Components (providers, navigation).
// Canonical paths have no trailing slash: `/`, `/docs/<slug>`, `/vi`, `/vi/docs/<slug>`.
import { FIRST_DOC, type DocSlug } from "../content/docs-data";
import type { Lang } from "../i18n";

export const SITE_URL = "https://tinoleaf.tino.page";

export interface SiteHref {
  home: (lang?: Lang) => string;
  docs: (slug?: DocSlug, lang?: Lang) => string;
}

export function createSiteHref(lang: Lang): SiteHref {
  return {
    home: (target = lang) => (target === "vi" ? "/vi" : "/"),
    docs: (slug = FIRST_DOC, target = lang) => `${target === "vi" ? "/vi" : ""}/docs/${slug}`,
  };
}

/** Normalizes a path to the same page in the other language: `/docs/forms` <-> `/vi/docs/forms`, `/` <-> `/vi`. */
export function toggleSiteLangPath(pathname: string, next: Lang): string {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname || "/";
  if (clean === "/vi/404") return next === "en" ? "/" : "/vi";
  if (clean === "/404" || clean === "/_not-found") return next === "vi" ? "/vi" : "/";
  const isVi = clean === "/vi" || clean.startsWith("/vi/");
  const rest = isVi ? clean.slice(3) || "/" : clean;
  if (next === "en") return rest;
  return rest === "/" ? "/vi" : `/vi${rest}`;
}

/** True only for routes served by this Next.js site (excludes external links and nginx-proxied `/rust` and `/go` demos). */
export function isInternalSitePath(href: string): boolean {
  if (!href.startsWith("/") || href.startsWith("//")) return false;
  const path = href.split(/[?#]/, 1)[0] ?? "";
  if (path === "/rust" || path.startsWith("/rust/")) return false;
  if (path === "/go" || path.startsWith("/go/")) return false;
  return true;
}
