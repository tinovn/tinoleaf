"use client";
// Client providers for the Next.js App Router: TinoUIProvider adapter over next/link and next/navigation,
// synced light/dark theme (initialized synchronously before paint by /theme-init.js), and ToastProvider.
import { TinoUIProvider, ToastProvider, type SearchParamsAdapter, type UILinkProps } from "@tino/ui";
import NextLink from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { SiteEnvProvider, type Theme } from "./env";
import { uiLabels, type Lang } from "./i18n";
import { createSiteHref, isInternalSitePath, toggleSiteLangPath } from "./lib/routes";

const THEME_KEY = "tinoleaf:theme";
const THEME_EVENT = "tinoleaf:theme";
const SEARCH_EVENT = "tinoleaf:search";

function readClientTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function readServerTheme(): Theme {
  return "light";
}

function subscribeTheme(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== THEME_KEY) return;
    if (e.newValue === "dark" || e.newValue === "light") {
      document.documentElement.dataset.theme = e.newValue;
    }
    onChange();
  };
  window.addEventListener(THEME_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(THEME_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function writeTheme(next: Theme): void {
  document.documentElement.dataset.theme = next;
  try {
    window.localStorage.setItem(THEME_KEY, next);
  } catch {
    // Not kept across visits when storage is blocked.
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

function readClientSearch(): string {
  return typeof window === "undefined" ? "" : window.location.search;
}

function readServerSearch(): string {
  return "";
}

function subscribeSearch(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener(SEARCH_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(SEARCH_EVENT, onChange);
  };
}

/** Internal site links use next/link; external links and /rust, /go demos stay plain anchors. */
function SiteLink({ href, target, children, ...rest }: UILinkProps) {
  if ((target && target !== "_self") || !isInternalSitePath(href)) {
    return (
      <a href={href} target={target} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <NextLink href={href} {...rest}>
      {children}
    </NextLink>
  );
}

export function SiteProviders({ lang, children }: { lang: Lang; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || (lang === "vi" ? "/vi" : "/");
  const theme = useSyncExternalStore(subscribeTheme, readClientTheme, readServerTheme);
  const search = useSyncExternalStore(subscribeSearch, readClientSearch, readServerSearch);

  const toggleTheme = useCallback(() => {
    const next: Theme = readClientTheme() === "dark" ? "light" : "dark";
    writeTheme(next);
  }, []);

  const setLang = useCallback(
    (next: Lang) => {
      const target = toggleSiteLangPath(pathname, next);
      if (target !== pathname) {
        router.push(target, { scroll: false });
      }
    },
    [pathname, router],
  );

  const navigate = useCallback(
    (to: string) => {
      if (isInternalSitePath(to)) {
        router.push(to);
      } else {
        window.location.assign(to);
      }
    },
    [router],
  );

  const searchParams = useMemo<SearchParamsAdapter>(
    () => ({
      params: new URLSearchParams(search),
      setParams: (next, options) => {
        const query = next.toString();
        const hash = typeof window === "undefined" ? "" : window.location.hash;
        const url = `${pathname}${query ? `?${query}` : ""}${hash}`;
        if (options?.replace === false) router.push(url, { scroll: false });
        else router.replace(url, { scroll: false });
        window.dispatchEvent(new Event(SEARCH_EVENT));
      },
    }),
    [pathname, router, search],
  );

  const env = useMemo(
    () => ({ lang, setLang, theme, toggleTheme, href: createSiteHref(lang) }),
    [lang, setLang, theme, toggleTheme],
  );

  return (
    <TinoUIProvider link={SiteLink} navigate={navigate} labels={uiLabels(lang)} searchParams={searchParams}>
      <SiteEnvProvider value={env}>
        <ToastProvider>{children}</ToastProvider>
      </SiteEnvProvider>
    </TinoUIProvider>
  );
}
