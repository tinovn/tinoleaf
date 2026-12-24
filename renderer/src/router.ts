// History API router of the panel (no react-router). The panel prefix comes from Boot.panel.path.
// Routes and page ids: schema/v1/http-contract.md §2. Segments starting with "_" belong to the API.
// "forgot-password" and "reset-password" are pages only with Boot.password_reset; otherwise they stay resource slugs.
import { createContext, useContext, useMemo, useSyncExternalStore } from "react";
import { refreshPage } from "./shell/refresh-page";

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

/** One URL path segment; "." and ".." are encoded too, or the browser would resolve them away. */
export const segment = (value: string) =>
  value === "." || value === ".." ? value.replace(/\./g, "%2E") : encodeURIComponent(value);

/** URL of a page id (NavItem.page, ActionResult.redirect). */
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
 * Address of another site for a `TextColumn` or `TextEntry` with `link: "external"`: a complete `https://` one, or an
 * `http://` one that the server let through, without user info, backslashes, whitespace or control characters.
 */
export function isSafeExternalUrl(url: unknown): url is string {
  if (typeof url !== "string" || !/^https?:\/\/[^/?#@]+(?:[/?#]|$)/.test(url)) return false;
  if (url.length > MAX_SAFE_LINK_URL_LENGTH || !isSafeLinkUrl(url.slice(url.indexOf("/") + 1))) return false;
  if (!URL.canParse(url)) return false;
  const { username, password } = new URL(url);
  return !username && !password;
}

/** Address of a page-header link: a safe relative one, or an absolute https one without user info. */
export function isSafeHeaderUrl(url: unknown): url is string {
  return isSafeLinkUrl(url) || (isSafeExternalUrl(url) && url.startsWith("https://"));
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

export type NavigationKind = "push" | "replace" | "pop" | "action";

export interface NavigationBlocker {
  /** Return `true` to block the transition to `nextUrl`; invoke `confirm` later to discard changes and proceed. */
  shouldBlock: (nextUrl: string, kind: NavigationKind, confirm: () => void, cancel: () => void) => boolean;
  /** Invoked across all mounted blockers right before a confirmed discard navigation executes. */
  onConfirmLeave?: () => void;
}

export interface Router {
  /** pathname + search of the current URL. */
  current(): string;
  subscribe(onChange: () => void): () => void;
  navigate(href: string, options?: { replace?: boolean }): void;
  /**
   * Asks active leave blockers before executing an async session/context change (sign-out, ContextPicker).
   * Calls `proceed(commitLeave)` only if unblocked or once the user confirms discarding changes; if the server
   * request inside `proceed` fails and returns without calling `commitLeave`, the form's leave guard remains active.
   */
  requestLeave(
    href: string,
    proceed: (commitLeave: (fn: () => void) => void) => void | Promise<void>,
  ): void;
  /** Registers an unsaved-changes leave blocker; multiple form blocks on one page can register simultaneously. */
  registerBlocker(blocker: NavigationBlocker): () => void;
  /**
   * Loads the data of the open page again, in place: the record, the lists, the counts, and the props of `app` blocks.
   * Components stay mounted, so the open tab, the scroll position, and what is typed in a form are kept. A failed
   * request keeps what is on screen. Resolves when the new data is there.
   */
  refresh(): Promise<void>;
  /** Full page load (used when the signed-in user or working context changed). */
  reload(): void;
}

const URL_EVENT = "tinoleaf:navigate";
// tino-ui writes the query string itself when no adapter is given; listen to it too.
const TINO_UI_URL_EVENT = "tino-ui:urlchange";

function readHistoryIndex(state: unknown): number {
  if (typeof state !== "object" || state === null || Array.isArray(state)) return 0;
  const idx = (state as { __tlIdx?: unknown }).__tlIdx;
  return typeof idx === "number" && Number.isInteger(idx) ? idx : 0;
}

function stateForIndex(state: unknown, idx: number): Record<string, unknown> | null {
  if (typeof state === "object" && state !== null && !Array.isArray(state)) {
    const rest = { ...(state as Record<string, unknown>) };
    delete rest.__tlIdx;
    if (idx === 0 && Object.keys(rest).length === 0) return null;
    return { ...rest, __tlIdx: idx };
  }
  return idx === 0 ? null : { __tlIdx: idx };
}

export function createRouter(win: Window = window): Router {
  const readUrl = () => `${win.location.pathname}${win.location.search}`;

  let activeIdx = readHistoryIndex(win.history.state);
  let activeUrl = readUrl();

  const listeners = new Set<() => void>();
  const blockers = new Set<NavigationBlocker>();
  let listening = false;
  let bypassing = false;
  let restoringInFlight = false;
  let restoreTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingPopTarget: { idx: number; url: string } | null = null;
  let allowingPop = false;

  const notify = () => {
    for (const fn of [...listeners]) fn();
  };

  const clearRestoreTimer = () => {
    if (restoreTimer !== null) {
      clearTimeout(restoreTimer);
      restoreTimer = null;
    }
  };

  const runConfirmLeaveHooks = () => {
    for (const b of [...blockers]) {
      b.onConfirmLeave?.();
    }
  };

  const scheduleHistoryRestore = (poppedIdx: number) => {
    if (restoringInFlight) return;
    restoringInFlight = true;
    const delta = activeIdx - poppedIdx;
    if (delta !== 0) {
      win.history.go(delta);
    } else {
      restoringInFlight = false;
    }
    clearRestoreTimer();
    // Safety net when a browser coalesces back-to-back popstate / history.go transitions.
    restoreTimer = setTimeout(() => {
      restoreTimer = null;
      if (!restoringInFlight) return;
      restoringInFlight = false;
      if (allowingPop || pendingPopTarget === null) return;
      const curIdx = readHistoryIndex(win.history.state);
      const curUrl = readUrl();
      if (curIdx !== activeIdx) {
        scheduleHistoryRestore(curIdx);
      } else if (curUrl !== activeUrl) {
        win.history.pushState(stateForIndex(null, activeIdx), "", activeUrl);
      }
    }, 40);
  };

  const checkBlockers = (nextUrl: string, kind: NavigationKind, onConfirm: () => void, onCancel: () => void): boolean => {
    if (bypassing || blockers.size === 0) return false;
    for (const b of [...blockers]) {
      if (b.shouldBlock(nextUrl, kind, onConfirm, onCancel)) {
        return true;
      }
    }
    return false;
  };

  const onPopState = () => {
    const poppedIdx = readHistoryIndex(win.history.state);
    const poppedUrl = readUrl();

    if (allowingPop) {
      allowingPop = false;
      restoringInFlight = false;
      clearRestoreTimer();
      pendingPopTarget = null;
      activeIdx = poppedIdx;
      activeUrl = poppedUrl;
      notify();
      return;
    }

    // Arrived back at the guarded history slot after `history.go(delta)`.
    if (poppedIdx === activeIdx && poppedUrl === activeUrl) {
      restoringInFlight = false;
      clearRestoreTimer();
      return;
    }

    // Another Back/Forward press occurred while a restore or leave dialog is already active.
    if (pendingPopTarget !== null) {
      restoringInFlight = false;
      clearRestoreTimer();
      pendingPopTarget = { idx: poppedIdx, url: poppedUrl };
      scheduleHistoryRestore(poppedIdx);
      return;
    }

    const cancelPop = () => {
      pendingPopTarget = null;
    };

    const confirmPop = () => {
      const target = pendingPopTarget ?? { idx: poppedIdx, url: poppedUrl };
      pendingPopTarget = null;
      restoringInFlight = false;
      clearRestoreTimer();
      runConfirmLeaveHooks();
      const curIdx = readHistoryIndex(win.history.state);
      const delta = target.idx - curIdx;
      if (delta === 0) {
        if (readUrl() !== target.url) {
          bypassing = true;
          try {
            router.navigate(target.url, { replace: true });
          } finally {
            bypassing = false;
          }
        } else {
          activeIdx = target.idx;
          activeUrl = readUrl();
          notify();
        }
      } else {
        allowingPop = true;
        win.history.go(delta);
      }
    };

    if (checkBlockers(poppedUrl, "pop", confirmPop, cancelPop)) {
      pendingPopTarget = { idx: poppedIdx, url: poppedUrl };
      scheduleHistoryRestore(poppedIdx);
      return;
    }

    activeIdx = poppedIdx;
    activeUrl = poppedUrl;
    notify();
  };

  const onUrlEvent = () => {
    activeUrl = readUrl();
    activeIdx = readHistoryIndex(win.history.state);
    notify();
  };

  const onTinoUiUrlEvent = () => {
    activeUrl = readUrl();
    notify();
  };

  const syncWindowListeners = () => {
    const needed = listeners.size > 0 || blockers.size > 0;
    if (needed && !listening) {
      listening = true;
      activeUrl = readUrl();
      activeIdx = readHistoryIndex(win.history.state);
      win.addEventListener("popstate", onPopState);
      win.addEventListener(URL_EVENT, onUrlEvent);
      win.addEventListener(TINO_UI_URL_EVENT, onTinoUiUrlEvent);
    } else if (!needed && listening) {
      listening = false;
      clearRestoreTimer();
      restoringInFlight = false;
      pendingPopTarget = null;
      allowingPop = false;
      win.removeEventListener("popstate", onPopState);
      win.removeEventListener(URL_EVENT, onUrlEvent);
      win.removeEventListener(TINO_UI_URL_EVENT, onTinoUiUrlEvent);
    }
  };

  const router: Router = {
    current: () => (listening ? activeUrl : readUrl()),
    subscribe(onChange) {
      listeners.add(onChange);
      syncWindowListeners();
      return () => {
        listeners.delete(onChange);
        syncWindowListeners();
      };
    },
    registerBlocker(blocker) {
      blockers.add(blocker);
      syncWindowListeners();
      return () => {
        blockers.delete(blocker);
        if (blockers.size === 0) {
          pendingPopTarget = null;
        }
        syncWindowListeners();
      };
    },
    navigate(href, options) {
      const url = new URL(href, win.location.href);
      if (url.origin !== win.location.origin) {
        win.location.assign(url.href);
        return;
      }
      const nextPathSearch = `${url.pathname}${url.search}`;
      const target = `${nextPathSearch}${url.hash}`;
      const currentPathSearch = listening ? activeUrl : readUrl();
      const kind: NavigationKind = options?.replace ? "replace" : "push";

      if (nextPathSearch !== currentPathSearch) {
        const confirmNav = () => {
          pendingPopTarget = null;
          runConfirmLeaveHooks();
          bypassing = true;
          try {
            router.navigate(href, options);
          } finally {
            bypassing = false;
          }
        };
        if (checkBlockers(nextPathSearch, kind, confirmNav, () => {})) {
          return;
        }
      }

      const prevPathname = new URL(currentPathSearch, ORIGIN).pathname;
      const samePage = url.pathname === prevPathname;
      if (options?.replace) {
        win.history.replaceState(stateForIndex(win.history.state, activeIdx), "", target);
      } else {
        activeIdx += 1;
        win.history.pushState(stateForIndex(null, activeIdx), "", target);
      }
      activeUrl = nextPathSearch;
      if (listening) {
        win.dispatchEvent(new Event(URL_EVENT));
      }
      if (!samePage && !options?.replace) win.scrollTo(0, 0);
    },
    requestLeave(href, proceed) {
      const url = new URL(href, win.location.href);
      const nextPathSearch = url.origin === win.location.origin ? `${url.pathname}${url.search}` : url.href;
      const commitLeave = (fn: () => void) => {
        pendingPopTarget = null;
        runConfirmLeaveHooks();
        bypassing = true;
        try {
          fn();
        } finally {
          bypassing = false;
        }
      };
      if (
        checkBlockers(
          nextPathSearch,
          "action",
          () => {
            void proceed(commitLeave);
          },
          () => {},
        )
      ) {
        return;
      }
      void proceed(commitLeave);
    },
    refresh: refreshPage,
    reload: () => win.location.reload(),
  };

  return router;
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
