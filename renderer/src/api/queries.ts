// react-query wiring: one key shape per endpoint, no automatic retries (a failed query shows ErrorState with a
// Retry button the user presses; writes are never re-sent, see client.ts).
import { QueryClient, useQuery } from "@tanstack/react-query";
import { createContext, useContext } from "react";
import type { ApiClient, OptionsParams, RowsParams, WidgetParams } from "./client";

export const queryKeys = {
  me: () => ["me"] as const,
  sessions: () => ["profile-sessions"] as const,
  schemas: () => ["schema"] as const,
  schema: (page: string) => ["schema", page] as const,
  rows: (resource: string, params: RowsParams) => ["rows", resource, params] as const,
  /** Every `_rows` query of a resource, to refresh lists after a write. */
  rowsOf: (resource: string) => ["rows", resource] as const,
  /** Scoped preset tab counts (`/_tab-counts/{resource}`); shares `rowsOf(resource)` prefix so record writes refresh it. */
  tabCounts: (resource: string) => ["rows", resource, "tab-counts"] as const,
  /** Fixed resource KPI strip (`/_list-kpis/{resource}`); ignores list params so paging/sort/filter never re-fetch, while `rowsOf(resource)` invalidation refreshes on writes. */
  listKpis: (resource: string) => ["rows", resource, "list-kpis"] as const,
  savedViews: (panel: string, resource: string) => [panel, "saved-views", resource] as const,
  record: (resource: string, key: string) => ["record", resource, key] as const,
  infolist: (resource: string, key: string) => ["infolist", resource, key] as const,
  widgets: () => ["widget"] as const,
  widget: (id: string, params?: string | WidgetParams) => {
    if (!params) return ["widget", id] as const;
    if (typeof params === "string") return ["widget", id, params] as const;
    return [
      "widget",
      id,
      params.range ?? null,
      params.period ?? null,
      params.from ?? null,
      params.to ?? null,
      params.compare ?? null,
    ] as const;
  },
  globalSearchScope: (panel: string) => [panel, "global-search"] as const,
  globalSearch: (panel: string, q: string) => [panel, "global-search", q] as const,
  notificationsScope: (panel: string) => [panel, "notifications"] as const,
  notifications: (panel: string, unreadOnly: boolean) => [panel, "notifications", unreadOnly] as const,
  tablePreferences: (panel: string, tableKey: string) => [panel, "table-preferences", tableKey] as const,
  contextChoices: (panel: string, endpoint: string) => [panel, "context-choices", endpoint] as const,
  customPageScope: (page: string) => ["custom-page", page] as const,
  customPageTables: (page: string) => ["custom-page", page, "table"] as const,
  customPageTableRows: (page: string, block: string, params: RowsParams) =>
    ["custom-page", page, "table", block, params] as const,
  customPageForm: (page: string, block: string) => ["custom-page", page, "form", block] as const,
  customPageOptions: (page: string, block: string, field: string, params: OptionsParams) =>
    ["custom-page", page, "options", block, field, params.q ?? "", params.action ?? null] as const,
  customPageDependentOptions: (
    page: string,
    block: string,
    fieldPath: string,
    params: {
      action?: string;
      itemIndex?: readonly number[];
      depValues: readonly unknown[];
      q: string;
    },
  ) =>
    [
      "custom-page",
      page,
      "dependent-options",
      block,
      fieldPath,
      params.action ?? null,
      params.itemIndex ?? null,
      params.depValues,
      params.q,
    ] as const,
  options: (resource: string, field: string, params: OptionsParams) =>
    ["options", resource, field, params.q ?? "", params.record ?? null, params.action ?? null] as const,
  dependentOptions: (
    resource: string,
    fieldPath: string,
    params: {
      record?: string;
      action?: string;
      itemIndex?: readonly number[];
      depValues: readonly unknown[];
      q: string;
    },
  ) =>
    [
      "dependent-options",
      resource,
      fieldPath,
      params.record ?? null,
      params.action ?? null,
      params.itemIndex ?? null,
      params.depValues,
      params.q,
    ] as const,
};

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false },
      mutations: { retry: 0 },
    },
  });
}

export const ApiContext = createContext<ApiClient | null>(null);

export function useApi(): ApiClient {
  const api = useContext(ApiContext);
  if (!api) throw new Error("useApi outside ApiContext");
  return api;
}

export function useMe() {
  const api = useApi();
  // Re-checked whenever the tab regains focus: signing in as someone else in another tab reloads this one. The answer
  // the sign-in page just stored is not asked for again when the frame opens.
  return useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => api.me(),
    staleTime: 10_000,
    refetchOnWindowFocus: "always",
  });
}

export function useSchema(page: string) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.schema(page), queryFn: () => api.schema(page) });
}
