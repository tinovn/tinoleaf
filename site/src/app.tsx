// The site's router (History API, no library), theme and language, and the title and description of each page.
import { TinoUIProvider, ToastProvider, type SearchParamsAdapter, type UILinkProps } from "@tino/ui";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type MouseEvent } from "react";
import { siteText } from "./content/site-text";
import { DOCS } from "./content/docs-data";
import { createSiteHref, parseSiteRoute, SiteEnvProvider, toggleSiteLangPath, type SiteRoute, type Theme } from "./env";
import { uiLabels, type Lang } from "./i18n";
import { SiteDocs } from "./pages/docs/docs";
import { SiteHome } from "./pages/home/home";
import { SiteNotFound } from "./pages/not-found";

const NAV_EVENT = "tinoleaf:nav";
const THEME_KEY = "tinoleaf:theme";

interface SiteLocation {
  pathname: string;
  search: string;
}

let locationKey = "";
let locationSnapshot: SiteLocation = { pathname: "/", search: "" };

function readLocation(): SiteLocation {
  const key = `${window.location.pathname}${window.location.search}`;
  if (key !== locationKey) {
    locationKey = key;
    locationSnapshot = { pathname: window.location.pathname, search: window.location.search };
  }
  return locationSnapshot;
}

function subscribeLocation(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(NAV_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(NAV_EVENT, onChange);
  };
}

function siteNavigate(to: string, options?: { replace?: boolean; scroll?: boolean }): void {
  const previous = window.location.pathname;
  const next = new URL(to, window.location.origin);
  const url = `${next.pathname}${next.search}${next.hash}`;
  if (options?.replace) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  window.dispatchEvent(new Event(NAV_EVENT));
  if (options?.scroll !== false && next.pathname !== previous && !next.hash) window.scrollTo(0, 0);
}

/** Links inside the site change the page without a reload; others behave as plain links. */
function SiteLink({ href, onClick, target, ...rest }: UILinkProps) {
  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      (target && target !== "_self") ||
      !href.startsWith("/") ||
      href.startsWith("//") ||
      parseSiteRoute(new URL(href, window.location.origin).pathname).kind === "not-found"
    ) {
      return;
    }
    e.preventDefault();
    siteNavigate(href);
  };
  return <a href={href} target={target} onClick={handleClick} {...rest} />;
}

function readInitialTheme(): Theme {
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    if (stored === "dark" || stored === "light") return stored;
  } catch {
    // Storage blocked by the browser: follow the system.
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function pageMeta(route: SiteRoute, lang: Lang): { title: string; description: string } {
  const s = siteText(lang);
  if (route.kind === "home") return { title: s.homeMetaTitle, description: s.homeMetaDesc };
  if (route.kind === "docs") {
    const page = DOCS.find((d) => d.slug === route.slug) ?? DOCS[0]!;
    return { title: `${page.title[lang]} — ${s.navDocs} — Tinoleaf`, description: page.lead[lang].replaceAll("`", "") };
  }
  return { title: s.notFoundMetaTitle, description: s.notFoundText };
}

export function SiteApp() {
  const location = useSyncExternalStore(subscribeLocation, readLocation);
  const [theme, setTheme] = useState<Theme>(readInitialTheme);
  const route = useMemo(() => parseSiteRoute(location.pathname), [location.pathname]);
  const lang = route.lang;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    const { title, description } = pageMeta(route, lang);
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
  }, [route, lang]);

  const toggleTheme = useCallback(() => {
    setTheme((previous) => {
      const next: Theme = previous === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem(THEME_KEY, next);
      } catch {
        // Not kept across visits when storage is blocked.
      }
      return next;
    });
  }, []);

  const setLang = useCallback((next: Lang) => {
    const target = toggleSiteLangPath(window.location.pathname, next);
    if (target !== window.location.pathname) siteNavigate(target, { scroll: false });
  }, []);

  const navigate = useCallback((to: string) => siteNavigate(to), []);

  const searchParams = useMemo<SearchParamsAdapter>(
    () => ({
      params: new URLSearchParams(location.search),
      setParams: (next, options) => {
        const query = next.toString();
        const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
        if (options?.replace === false) window.history.pushState(null, "", url);
        else window.history.replaceState(null, "", url);
        window.dispatchEvent(new Event(NAV_EVENT));
      },
    }),
    [location.search],
  );

  const env = useMemo(
    () => ({ lang, setLang, theme, toggleTheme, href: createSiteHref(lang) }),
    [lang, setLang, theme, toggleTheme],
  );

  return (
    <TinoUIProvider link={SiteLink} navigate={navigate} labels={uiLabels(lang)} searchParams={searchParams}>
      <SiteEnvProvider value={env}>
        <ToastProvider>
          {route.kind === "home" ? (
            <SiteHome key="home" />
          ) : route.kind === "docs" ? (
            <SiteDocs key={`docs:${route.slug}`} slug={route.slug} />
          ) : (
            <SiteNotFound key="not-found" />
          )}
        </ToastProvider>
      </SiteEnvProvider>
    </TinoUIProvider>
  );
}
