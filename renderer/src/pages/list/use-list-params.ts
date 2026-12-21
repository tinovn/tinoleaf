// List state ↔ URL. The URL uses the same names as `_rows` (http-contract.md §5): ?q&sort&dir&page&per_page,
// trashed=with|only, filter[<name>] and rules=<FilterQuery JSON>, so a list link opens the exact same rows.
// Filters with `default` are written into the URL when absent, kept as empty `filter[name]=` when explicitly cleared,
// and restored on clear-all.
import { useCallback, useEffect, useMemo } from "react";
import { useSearchParamsAdapter, type TableState } from "../../tino-ui";
import type { RowsParams } from "../../api/client";
import type { Filter, FilterQuery, Table } from "../../schema";
import { parseFilterQuery, serializeFilterQuery } from "./advanced-filter-query-utils";

export { parseFilterQuery, serializeFilterQuery };

export type TrashedFilter = "with" | "only";

export interface ListState extends TableState {
  /** Soft-delete scope (`with` or `only`); omitted when hiding trashed records (the default). */
  trashed?: TrashedFilter;
  /** Sentence-based advanced filter query (`?rules=`, schema v1.15); omitted when inactive. */
  rules?: FilterQuery;
}

/** Page sizes the server accepts (§5); any other value falls back to the table's own size. */
export const PER_PAGE = [10, 25, 50, 100] as const;

const defaultPerPage = (table: Table) => table.per_page ?? 25;

const defaultSort = (table: Table): TableState["sort"] =>
  table.default_sort ? { key: table.default_sort.column, dir: table.default_sort.direction } : null;

export function defaultFilterValue(filter: Filter): string | undefined {
  if (filter.type === "ternary") {
    return typeof filter.default === "boolean" ? String(filter.default) : undefined;
  }
  if (filter.type === "date_range") {
    const from = filter.default_from ?? "";
    const to = filter.default_to ?? "";
    return from || to ? `${from}..${to}` : undefined;
  }
  return typeof filter.default === "string" && filter.default !== "" ? filter.default : undefined;
}

export function defaultFilters(table: Table): Record<string, string> {
  const filters: Record<string, string> = {};
  for (const filter of table.filters ?? []) {
    const value = defaultFilterValue(filter);
    if (value !== undefined) filters[filter.name] = value;
  }
  return filters;
}

export function resetListFilters(state: ListState, table: Table): ListState {
  const next: ListState = {
    ...state,
    q: "",
    filters: defaultFilters(table),
    page: 1,
    cursor: null,
  };
  delete next.trashed;
  delete next.rules;
  return next;
}

export function hasMissingDefaultFilters(params: URLSearchParams, table: Table): boolean {
  return (table.filters ?? []).some(
    (filter) => defaultFilterValue(filter) !== undefined && !params.has(`filter[${filter.name}]`),
  );
}

export function setTrashed(state: ListState, value: string): ListState {
  const next: ListState = { ...state, page: 1, cursor: null };
  if (value === "with" || value === "only") next.trashed = value;
  else delete next.trashed;
  return next;
}

export function setFilterRules(state: ListState, rules: FilterQuery | undefined): ListState {
  const next: ListState = { ...state, page: 1, cursor: null };
  if (rules && rules.rules.length > 0) next.rules = rules;
  else delete next.rules;
  return next;
}

export function readListState(params: URLSearchParams, table: Table): ListState {
  const sortable = new Set(table.columns.filter((c) => c.sortable).map((c) => c.name));
  const sortKey = params.get("sort");
  const sort =
    sortKey && sortable.has(sortKey)
      ? { key: sortKey, dir: params.get("dir") === "desc" ? ("desc" as const) : ("asc" as const) }
      : defaultSort(table);
  const page = Number.parseInt(params.get("page") ?? "", 10);
  const perPage = Number(params.get("per_page"));
  const filters: Record<string, string> = {};
  for (const filter of table.filters ?? []) {
    const key = `filter[${filter.name}]`;
    if (params.has(key)) {
      const value = params.get(key);
      if (value) filters[filter.name] = value;
    } else {
      const fallback = defaultFilterValue(filter);
      if (fallback !== undefined) filters[filter.name] = fallback;
    }
  }
  const state: ListState = {
    sort,
    page: Number.isFinite(page) && page > 1 ? page : 1,
    pageSize: (PER_PAGE as readonly number[]).includes(perPage) ? perPage : defaultPerPage(table),
    cursor: null,
    filters,
    q: params.get("q") ?? "",
  };
  if (table.soft_deletes) {
    const trashed = params.get("trashed");
    if (trashed === "with" || trashed === "only") state.trashed = trashed;
  }
  const rules = parseFilterQuery(params.get("rules"), table);
  if (rules) state.rules = rules;
  return state;
}

/** The list part of the URL for a state; keys of other features are kept. */
export function writeListState(state: ListState, table: Table, keep?: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  for (const [key, value] of keep ?? []) {
    if (!/^(q|sort|dir|page|per_page|trashed|rules|filter\[.*\])$/.test(key)) next.append(key, value);
  }
  if (state.q.trim()) next.set("q", state.q);
  const fallback = defaultSort(table);
  if (state.sort && (state.sort.key !== fallback?.key || state.sort.dir !== fallback?.dir)) {
    next.set("sort", state.sort.key);
    next.set("dir", state.sort.dir);
  }
  const seenFilters = new Set<string>();
  for (const filter of table.filters ?? []) {
    seenFilters.add(filter.name);
    const value = state.filters[filter.name];
    if (value) {
      next.set(`filter[${filter.name}]`, value);
    } else if (defaultFilterValue(filter) !== undefined) {
      next.set(`filter[${filter.name}]`, "");
    }
  }
  for (const [name, value] of Object.entries(state.filters)) {
    if (!seenFilters.has(name) && value) next.set(`filter[${name}]`, value);
  }
  if (table.soft_deletes && (state.trashed === "with" || state.trashed === "only")) {
    next.set("trashed", state.trashed);
  }
  if ((table.advanced_filters?.length ?? 0) > 0) {
    const rules = serializeFilterQuery(state.rules);
    if (rules) next.set("rules", rules);
  }
  if (state.pageSize !== defaultPerPage(table)) next.set("per_page", String(state.pageSize));
  if (state.page > 1) next.set("page", String(state.page));
  return next;
}

export function toRowsParams(state: ListState): RowsParams {
  const params: RowsParams = {
    page: state.page,
    per_page: state.pageSize,
    sort: state.sort?.key,
    dir: state.sort?.dir,
    // Spaces at either end are not part of the search (and do not make a second request).
    q: state.q.trim(),
    filter: state.filters,
  };
  if (state.trashed === "with" || state.trashed === "only") {
    params.trashed = state.trashed;
  }
  const rules = serializeFilterQuery(state.rules);
  if (rules) {
    params.rules = rules;
  }
  return params;
}

export type SetListState = (next: ListState, options?: { replace?: boolean }) => void;

/** The list state on the URL, through the provider's search params adapter (router history, back button). */
export function useListParams(table: Table): [ListState, SetListState] {
  const { params, setParams } = useSearchParamsAdapter();
  const state = useMemo(() => readListState(params, table), [params, table]);
  useEffect(() => {
    if (!hasMissingDefaultFilters(params, table)) return;
    setParams(writeListState(state, table, params), { replace: true });
  }, [params, setParams, state, table]);
  const setState = useCallback<SetListState>(
    (next, options) => {
      // Typing in search replaces the entry (no history step per word); sort, filter and page add one, so the back
      // button returns to the previous view.
      setParams(writeListState(next, table, params), { replace: options?.replace ?? next.q !== state.q });
    },
    [params, setParams, state.q, table],
  );
  return [state, setState];
}
