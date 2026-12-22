// History API router of the panel (no react-router). The panel prefix comes from Boot.panel.path.
// Routes and page ids: schema/v1/http-contract.md §2. Segments starting with "_" belong to the API.
// "forgot-password" and "reset-password" are pages only with Boot.password_reset; otherwise they stay resource slugs.
import { createContext, useContext, useMemo, useSyncExternalStore } from "react";

export type Route =
  | { name: "login" }
  | { name: "forgot-password" }
  | { name: "reset-password" }
  | { name: "dashboard" }
  | { name: "list"; resource: string }
  | { name: "create"; resource: string }
  | { name: "view"; resource: string; key: string }
  | { name: "edit"; resource: string; key: string }
  | { name: "not-found" };

/** "/admin/" → "/admin"; "/" → "" (panel at the site root). */
export const normalizeBase = (base: string): string => base.replace(/\/+$/, "");

const decode = (segment: string): string | null => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
};

export function parseRoute(pathname: string, rawBase: string, passwordReset = false): Route {
  const base = normalizeBase(rawBase);
  if (pathname !== base && !pathname.startsWith(`${base}/`)) return { name: "not-found" };
  const rest = pathname.slice(base.length).replace(/^\//, "").replace(/\/$/, "");
  if (rest === "") return { name: "dashboard" };
  const parts = rest.split("/").map(decode);
  if (parts.some((p) => p === null || p === "" || p.startsWith("_"))) return { name: "not-found" };
  const [first, second, third] = parts as string[];
  if (parts.length === 1) {
    if (first === "login") return { name: "login" };
    if (passwordReset && (first === "forgot-password" || first === "reset-password")) return { name: first };
    return { name: "list", resource: first! };
  }
  if (first === "login") return { name: "not-found" };
  if (parts.length === 2) {
    return second === "create"
      ? { name: "create", resource: first! }
      : { name: "view", resource: first!, key: second! };
  }
  if (parts.length === 3 && third === "edit") return { name: "edit", resource: first!, key: second! };
  return { name: "not-found" };
}

/** Page id sent to `_schema?page=`; null for routes that do not load a schema. */
export function pageIdOf(route: Route): string | null {
  switch (route.name) {
    case "dashboard":
      return "";
    case "list":
      return route.resource;
    case "create":
      return `${route.resource}/create`;
    case "view":
      return `${route.resource}/${route.key}`;
    case "edit":
      return `${route.resource}/${route.key}/edit`;
    default:
      return null;
  }
}

/** URL of a page id (NavItem.page, ActionResult.redirect). */
/** One URL path segment; "." and ".." are encoded too, or the browser would resolve them away. */
export const segment = (value: string) =>
  value === "." || value === ".." ? value.replace(/\./g, "%2E") : encodeURIComponent(value);

export function pageHref(rawBase: string, pageId: string): string {
  const base = normalizeBase(rawBase);
  if (pageId === "") return base || "/";
  return `${base}/${pageId.split("/").map(segment).join("/")}`;
}

const ORIGIN = "http://tinoleaf.invalid";

/** Ensures a URL is strictly same-origin relative (`/...`, never `//...`, `/\\...` or external scheme) to preserve CSP `img-src 'self'`. */
export function isSafeSameOriginUrl(url: string | undefined): url is string {
  return typeof url === "string" && url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\");
}

export const MAX_SAFE_LINK_URL_LENGTH = 2048;

/**
 * Validates a server-provided link URL for `TextColumn` and `TextEntry` (`_urls`):
 * - starts with `/` and the second character is not `/`;
 * - contains no backslash, whitespace, or control characters (0x00..0x1f, 0x7f..0x9f);
 * - at most 2048 characters.
 */
export function isSafeLinkUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  if (url.length === 0 || url.length > MAX_SAFE_LINK_URL_LENGTH) return false;
  if (!url.startsWith("/") || url[1] === "/") return false;
  if (/[\s\\]/.test(url)) return false;
  for (let i = 0; i < url.length; i++) {
    const code = url.charCodeAt(i);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return false;
  }
  return true;
}

/**
 * `next` after sign-in: only a path inside the panel (not the login page itself), else null.
 * Rejects other origins, "//host", backslashes and paths that leave the panel after normalising "..".
 */
export function safeNext(next: string | null | undefined, rawBase: string): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(next, ORIGIN);
  } catch {
    return null;
  }
  const base = normalizeBase(rawBase);
  // "/..//host" normalises to "//host": a protocol-relative URL once it is navigated to.
  if (url.origin !== ORIGIN || url.pathname.startsWith("//")) return null;
  const inPanel = base === "" || url.pathname === base || url.pathname.startsWith(`${base}/`);
  if (!inPanel || parseRoute(url.pathname, base).name === "login") return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

export function loginHref(rawBase: string, next?: string | null): string {
  const login = `${normalizeBase(rawBase)}/login`;
  const target = safeNext(next, rawBase);
  return target ? `${login}?next=${encodeURIComponent(target)}` : login;
}

export interface Router {
  /** pathname + search of the current URL. */
  current(): string;
  subscribe(onChange: () => void): () => void;
  navigate(href: string, options?: { replace?: boolean }): void;
  /** Full page load (used when the signed-in user changed). */
  reload(): void;
}

const URL_EVENT = "tinoleaf:navigate";
// tino-ui writes the query string itself when no adapter is given; listen to it too.
const TINO_UI_URL_EVENT = "tino-ui:urlchange";

export function createRouter(win: Window = window): Router {
  return {
    current: () => `${win.location.pathname}${win.location.search}`,
    subscribe(onChange) {
      win.addEventListener("popstate", onChange);
      win.addEventListener(URL_EVENT, onChange);
      win.addEventListener(TINO_UI_URL_EVENT, onChange);
      return () => {
        win.removeEventListener("popstate", onChange);
        win.removeEventListener(URL_EVENT, onChange);
        win.removeEventListener(TINO_UI_URL_EVENT, onChange);
      };
    },
    navigate(href, options) {
      const url = new URL(href, win.location.href);
      if (url.origin !== win.location.origin) {
        win.location.assign(url.href);
        return;
      }
      const target = `${url.pathname}${url.search}${url.hash}`;
      const samePage = url.pathname === win.location.pathname;
      if (options?.replace) win.history.replaceState(null, "", target);
      else win.history.pushState(null, "", target);
      win.dispatchEvent(new Event(URL_EVENT));
      if (!samePage && !options?.replace) win.scrollTo(0, 0);
    },
    reload: () => win.location.reload(),
  };
}

/** 401 anywhere: open the login page and remember the current page for `next` (nothing when already there). */
export function goToLogin(router: Router, rawBase: string): void {
  const current = router.current();
  if (parseRoute(new URL(current, ORIGIN).pathname, rawBase).name === "login") return;
  router.navigate(loginHref(rawBase, current), { replace: true });
}

export interface Location {
  pathname: string;
  search: string;
  params: URLSearchParams;
}

/** The panel's router, for navigation that needs `replace` (tino-ui's `navigate` only pushes). */
export const RouterContext = createContext<Router | null>(null);

export function useRouter(): Router {
  const router = useContext(RouterContext);
  if (!router) throw new Error("useRouter needs <RouterContext.Provider>");
  return router;
}

export function useLocation(router: Router): Location {
  const current = useSyncExternalStore(router.subscribe, router.current, router.current);
  return useMemo(() => {
    const url = new URL(current, ORIGIN);
    return { pathname: url.pathname, search: url.search, params: url.searchParams };
  }, [current]);
}
