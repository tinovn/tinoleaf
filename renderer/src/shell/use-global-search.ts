// Panel-wide global search (⌘K / Ctrl+K) wired into tino-ui Topbar.search:
// - 180 ms debounce with immediate AbortController cancellation on subsequent input or route change;
// - 15-second React Query cache under [panel, "global-search", trimmedQuery];
// - Accent-insensitive quick navigation matches from `navigation` shown first, followed by `_search` hits;
// - Enter without a highlighted item applies `?q=` to the current searchable list page, or jumps to the first
//   searchable resource in `navigation` with `?q=`.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DUO, type DuoIconName, type SearchOption, type TopbarSearch } from "../tino-ui";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { retryAfterText, useText } from "../i18n";
import { pageHref, safeNext, useRouter, type Route } from "../router";
import type { NavGroup, NavItem, Page } from "../schema";

const DEBOUNCE_MS = 180;
const CACHE_STALE_MS = 15_000;
const MAX_QUERY_CHARS = 100;
const DEFAULT_ICON: DuoIconName = "doc";

/** Accent-insensitive Vietnamese folding matching server search (`crates/tinoleaf/src/search`, `go/fold`). */
export function foldVietnamese(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[\u0110\u0111]/g, "d")
    .toLocaleLowerCase("en-US");
}

function asDuoIcon(name: string | undefined): DuoIconName | undefined {
  return name && name in DUO ? (name as DuoIconName) : undefined;
}

function tableHasSearch(page: Page | undefined): boolean {
  return Boolean(page?.page.kind === "list" && page.table?.columns.some((c) => c.searchable));
}

function isResourcePage(page: string): boolean {
  return page !== "" && !page.includes("/");
}

interface FlatNavEntry {
  item: NavItem;
  groupLabel?: string;
  foldedLabel: string;
}

export interface UseGlobalSearchParams {
  panelId: string;
  base: string;
  route: Route;
  pathname: string;
  page: Page | undefined;
}

export function useGlobalSearch({
  panelId,
  base,
  route,
  pathname,
  page,
}: UseGlobalSearchParams): TopbarSearch | undefined {
  const t = useText();
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();

  const globalSearch = page?.global_search;
  const hasGlobalSearch = Boolean(globalSearch);

  // Key search input state by pathname so navigating to a result clears the previous query without an effect setState.
  const [searchState, setSearchState] = useState(() => ({ path: pathname, live: "", debounced: "" }));
  const liveQuery = searchState.path === pathname ? searchState.live : "";
  const debouncedQuery = searchState.path === pathname ? searchState.debounced : "";

  const timerRef = useRef<number | undefined>(undefined);
  const abortRef = useRef<AbortController | null>(null);

  const cancelPending = useCallback(() => {
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      void queryClient.cancelQueries({ queryKey: queryKeys.globalSearchScope(panelId) });
    }
  }, [panelId, queryClient]);

  useEffect(() => {
    return () => {
      cancelPending();
    };
  }, [pathname, cancelPending]);

  const tooLong = useMemo(() => [...liveQuery].length > MAX_QUERY_CHARS, [liveQuery]);
  const debouncedTooLong = useMemo(() => [...debouncedQuery].length > MAX_QUERY_CHARS, [debouncedQuery]);

  const searchQuery = useQuery({
    queryKey: queryKeys.globalSearch(panelId, debouncedQuery),
    queryFn: async ({ signal }) => {
      const controller = new AbortController();
      abortRef.current = controller;
      const forwardAbort = () => {
        controller.abort();
      };
      if (signal.aborted) {
        controller.abort();
      } else {
        signal.addEventListener("abort", forwardAbort, { once: true });
      }
      try {
        return await api.globalSearch(debouncedQuery, controller.signal);
      } finally {
        signal.removeEventListener("abort", forwardAbort);
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    enabled: hasGlobalSearch && debouncedQuery.length > 0 && !debouncedTooLong,
    staleTime: CACHE_STALE_MS,
  });

  const navigation: readonly NavGroup[] = useMemo(() => page?.navigation ?? [], [page?.navigation]);

  const flatNav = useMemo<FlatNavEntry[]>(() => {
    const entries: FlatNavEntry[] = [];
    for (const group of navigation) {
      for (const item of group.items) {
        entries.push({
          item,
          groupLabel: group.label,
          foldedLabel: foldVietnamese(item.label),
        });
      }
    }
    return entries;
  }, [navigation]);

  const resourceIcons = useMemo(() => {
    const map = new Map<string, DuoIconName>();
    for (const { item } of flatNav) {
      const icon = asDuoIcon(item.icon);
      if (isResourcePage(item.page) && icon) {
        map.set(item.page, icon);
      }
    }
    return map;
  }, [flatNav]);

  const onQueryChange = useCallback(
    (next: string) => {
      const trimmed = next.trim();
      if (timerRef.current !== undefined) {
        window.clearTimeout(timerRef.current);
        timerRef.current = undefined;
      }
      if (trimmed !== debouncedQuery) {
        if (abortRef.current) {
          abortRef.current.abort();
          abortRef.current = null;
          void queryClient.cancelQueries({ queryKey: queryKeys.globalSearchScope(panelId) });
        }
      }
      if (!trimmed) {
        setSearchState({ path: pathname, live: "", debounced: "" });
        return;
      }
      setSearchState((prev) => ({
        path: pathname,
        live: trimmed,
        debounced: prev.path === pathname ? prev.debounced : "",
      }));
      if (trimmed === debouncedQuery || [...trimmed].length > MAX_QUERY_CHARS) {
        return;
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = undefined;
        setSearchState({ path: pathname, live: trimmed, debounced: trimmed });
      }, DEBOUNCE_MS);
    },
    [debouncedQuery, panelId, pathname, queryClient],
  );

  const onSubmit = useCallback(
    (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed) return;
      cancelPending();
      const queryPart = `?q=${encodeURIComponent(trimmed)}`;
      if (route.name === "list" && tableHasSearch(page)) {
        router.navigate(`${pageHref(base, route.resource)}${queryPart}`);
        return;
      }
      const currentListSlug = route.name === "list" ? route.resource : null;
      const target = flatNav.find(({ item }) => {
        if (!isResourcePage(item.page)) return false;
        if (currentListSlug && item.page === currentListSlug) return false;
        const cached = queryClient.getQueryData<Page>(queryKeys.schema(item.page));
        if (cached && cached.page.kind === "list" && !tableHasSearch(cached)) {
          return false;
        }
        return true;
      });
      if (target) {
        router.navigate(`${pageHref(base, target.item.page)}${queryPart}`);
      }
    },
    [base, cancelPending, flatNav, page, queryClient, route, router],
  );

  const options = useCallback(
    (raw: string): SearchOption[] => {
      const trimmed = raw.trim();
      if (!trimmed) return [];
      const folded = foldVietnamese(trimmed);
      const navMatches: SearchOption[] = [];
      for (const { item, groupLabel, foldedLabel } of flatNav) {
        if (!foldedLabel.includes(folded)) continue;
        navMatches.push({
          key: `nav:${item.page}`,
          label: item.label,
          sub: groupLabel ? `${t.globalSearchPage} · ${groupLabel}` : t.globalSearchPage,
          icon: asDuoIcon(item.icon) ?? DEFAULT_ICON,
          href: pageHref(base, item.page),
        });
      }

      if (trimmed !== debouncedQuery || !searchQuery.data?.hits.length) {
        return navMatches;
      }

      const hitMatches: SearchOption[] = [];
      for (const hit of searchQuery.data.hits) {
        const href = safeNext(hit.href, base);
        if (!href) continue;
        hitMatches.push({
          key: `hit:${hit.resource}:${hit.key}`,
          label: hit.title,
          sub: hit.subtitle ? `${hit.resource_label} · ${hit.subtitle}` : hit.resource_label,
          icon: asDuoIcon(hit.icon) ?? resourceIcons.get(hit.resource) ?? DEFAULT_ICON,
          href,
        });
      }
      return [...navMatches, ...hitMatches];
    },
    [base, debouncedQuery, flatNav, resourceIcons, searchQuery.data, t.globalSearchPage],
  );

  if (!globalSearch) {
    return undefined;
  }

  const placeholder = globalSearch.placeholder?.trim() || t.globalSearchPlaceholder;
  const isDebouncing = liveQuery.length > 0 && liveQuery !== debouncedQuery && !tooLong;
  const loading = !tooLong && debouncedQuery.length > 0 && debouncedQuery === liveQuery && searchQuery.isFetching;

  let emptyText: string | undefined;
  if (tooLong) {
    emptyText = t.globalSearchTooLong;
  } else if (isDebouncing) {
    emptyText = "";
  } else if (debouncedQuery.length > 0 && debouncedQuery === liveQuery && searchQuery.isError) {
    if (isApiError(searchQuery.error, "throttled")) {
      emptyText = retryAfterText(t, searchQuery.error.retryAfter);
    } else if (isApiError(searchQuery.error, "validation")) {
      emptyText = t.globalSearchTooLong;
    } else {
      emptyText = t.globalSearchFailed;
    }
  }

  return {
    hint: placeholder,
    placeholder,
    delay: 0,
    onQueryChange,
    loading,
    emptyText,
    options,
    onSubmit,
  };
}
