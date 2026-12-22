// Pure route helpers shared by Server Components (Metadata, sitemap, docs loader) and Client Components.
// Canonical paths have no trailing slash: `/`, `/vi`, `/docs/{rust|go|php}/0.x`, `/docs/{rust|go|php}/0.x/<slug>`.
import type { Lang } from "../i18n";
import type { DocEdition } from "./docs-types";

export const SITE_URL = "https://tinoleaf.tino.page";
export const DOC_EDITIONS: readonly DocEdition[] = ["rust", "go", "php"];
export const DEFAULT_EDITION: DocEdition = "rust";
export const DOC_VERSION = "0.x";

export function isDocEdition(value: string): value is DocEdition {
  return value === "rust" || value === "go" || value === "php";
}

export function docPath(slug = "", lang: Lang = "en", edition: DocEdition = DEFAULT_EDITION): string {
  const prefix = lang === "vi" ? "/vi" : "";
  const clean = slug.replace(/^\/+|\/+$/g, "");
  return clean ? `${prefix}/docs/${edition}/${DOC_VERSION}/${clean}` : `${prefix}/docs/${edition}/${DOC_VERSION}`;
}

export function docMarkdownPath(slug = "", lang: Lang = "en", edition: DocEdition = DEFAULT_EDITION): string {
  return `${docPath(slug, lang, edition)}.md`;
}

/**
 * Resolves the target slug when switching between Rust, Go, and PHP editions:
 * keeps the exact page if it exists in the target edition, otherwise falls back to the section overview page.
 */
export function switchEditionSlug(currentSlug: string, targetSlugs: readonly string[]): string {
  const clean = currentSlug.replace(/^\/+|\/+$/g, "");
  if (!clean) return "";
  if (targetSlugs.includes(clean)) return clean;
  const section = clean.split("/")[0] ?? "";
  return section && targetSlugs.includes(section) ? section : "";
}

export interface SiteHref {
  home: (lang?: Lang) => string;
  docs: (slug?: string, lang?: Lang, edition?: DocEdition) => string;
}

export function createSiteHref(lang: Lang, defaultEdition: DocEdition = DEFAULT_EDITION): SiteHref {
  return {
    home: (target = lang) => (target === "vi" ? "/vi" : "/"),
    docs: (slug = "", target = lang, edition = defaultEdition) => docPath(slug, target, edition),
  };
}

/** Normalizes a path to the same page in the other language: `/docs/rust/0.x/...` <-> `/vi/docs/rust/0.x/...`. */
export function toggleSiteLangPath(pathname: string, next: Lang): string {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname || "/";
  if (clean === "/vi/404") return next === "en" ? "/" : "/vi";
  if (clean === "/404" || clean === "/_not-found") return next === "vi" ? "/vi" : "/";
  const isVi = clean === "/vi" || clean.startsWith("/vi/");
  const rest = isVi ? clean.slice(3) || "/" : clean;
  if (next === "en") return rest;
  return rest === "/" ? "/vi" : `/vi${rest}`;
}

/**
 * True only for HTML routes served by Next.js client navigation
 * (excludes external links, `/rust`, `/go`, and `/demo` live demos, and raw `.md` / `.txt` / `.xml` / `.json` assets).
 */
export function isInternalSitePath(href: string): boolean {
  if (!href.startsWith("/") || href.startsWith("//")) return false;
  const path = href.split(/[?#]/, 1)[0] ?? "";
  if (path === "/rust" || path.startsWith("/rust/")) return false;
  if (path === "/demo" || path.startsWith("/demo/")) return false;
  if (path === "/go" || path.startsWith("/go/")) return false;
  if (/\.(?:md|txt|xml|json)$/i.test(path)) return false;
  return true;
}
