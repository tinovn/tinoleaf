// List state ↔ URL. The URL uses the same names as `_rows` (http-contract.md §5): ?q&sort&dir&page&per_page,
// trashed=with|only, filter[<name>], rules=<FilterQuery JSON>, tab=<slug>, and view=<id>, so a list link opens the
// exact same rows. Filters with `default` are written into the URL when absent, kept as empty `filter[name]=` when
// explicitly cleared, and restored on clear-all.
import { useCallback, useEffect, useMemo } from "react";
import { useSearchParamsAdapter, type TableState } from "../../tino-ui";
import type { RowsParams } from "../../api/client";
import {
  isKnownColumn,
  type Column,
  type Filter,
  type FilterQuery,
  type SavedViewItem,
  type SavedViewState,
  type Table,
  type UnknownNode,
} from "../../schema";
import { parseFilterQuery, serializeFilterQuery } from "./advanced-filter-query-utils";

export { parseFilterQuery, serializeFilterQuery };

export type TrashedFilter = "with" | "only";

export interface ListState extends TableState {
  /** Soft-delete scope (`with` or `only`); omitted when hiding trashed records (the default). */
  trashed?: TrashedFilter;
  /** Sentence-based advanced filter query (`?rules=`, schema v1.15); omitted when inactive. */
  rules?: FilterQuery;
  /** Active preset tab slug (`?tab=`, schema v1.16); defined when `table.tabs` is non-empty. */
  tab?: string;
  /** Active saved shortcut ID (`?view=`, schema v1.16); defined when a saved shortcut is selected. */
  view?: string;
  /** Active quick-view record key (`?preview=`, schema v1.20); defined only when `table.quick_view` is true. */
  preview?: string;
}

const MAX_PREVIEW_KEY_LENGTH = 128;

function sanitizePreviewKey(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_PREVIEW_KEY_LENGTH) return undefined;
  return trimmed;
}

/** Page sizes the server accepts (§5); any other value falls back to the table's own size. */
export const PER_PAGE = [10, 25, 50, 100] as const;

const defaultPerPage = (table: Table) => table.per_page ?? 25;

export function resolvedDefaultTab(table: Table): string | undefined {
  return (table.tabs?.length ?? 0) > 0 ? (table.default_tab ?? table.tabs?.[0]?.slug) : undefined;
}

/** The order until the user sorts: the open tab's own (schema v1.22), else the table's. */
export function defaultSort(table: Table, tab: string | undefined): TableState["sort"] {
  const slug = tab ?? resolvedDefaultTab(table);
  const sort = table.tabs?.find((t) => t.slug === slug)?.default_sort ?? table.default_sort;
  return sort ? { key: sort.column, dir: sort.direction } : null;
}

const sameSort = (a: TableState["sort"], b: TableState["sort"]) =>
  (a?.key ?? "") === (b?.key ?? "") && (a?.dir ?? "") === (b?.dir ?? "");

export function defaultFilterValue(filter: Filter): string | undefined {
  if (filter.type === "ternary") {
    return typeof filter.default === "boolean" ? String(filter.default) : undefined;
  }
  if (filter.type === "date_range") {
    const from = filter.default_from ?? "";
    const to = filter.default_to ?? "";
    return from || to ? `${from}..${to}` : undefined;
  }
  if (filter.type === "month") return undefined;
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

/** Whether the table has a search box: a searchable column, or a server that searches its own way (1.22). */
export function isSearchableTable(table: Table): boolean {
  return Boolean(table.searchable) || table.columns.some((c) => c.searchable);
}

export function resetListFilters(state: ListState, table: Table): ListState {
  const next: ListState = {
    ...state,
    q: "",
    filters: defaultFilters(table),
    page: 1,
    cursor: null,
  };
  if (state.view && (table.tabs?.length ?? 0) > 0) {
    next.tab = resolvedDefaultTab(table);
    next.sort = defaultSort(table, next.tab);
  }
  delete next.trashed;
  delete next.rules;
  delete next.view;
  delete next.preview;
  return next;
}

/**
 * Switches to a developer-declared preset tab (`?tab=<slug>`) at page 1, exiting any active saved shortcut. A column the
 * user sorted by stays; otherwise the rows take the order of the new tab.
 */
export function selectPresetTab(state: ListState, table: Table, slug: string): ListState {
  const tab = table.tabs?.some((t) => t.slug === slug) ? slug : resolvedDefaultTab(table);
  const sortedByUser = !state.view && !sameSort(state.sort, defaultSort(table, state.tab));
  const next: ListState = state.view
    ? {
        ...state,
        q: "",
        filters: defaultFilters(table),
        page: 1,
        cursor: null,
      }
    : {
        ...state,
        page: 1,
        cursor: null,
      };
  if (!sortedByUser) next.sort = defaultSort(table, tab);
  if (state.view) {
    delete next.trashed;
    delete next.rules;
  }
  delete next.view;
  delete next.preview;
  if (tab) next.tab = tab;
  else delete next.tab;
  return next;
}

/** Restores full list state (`tab`, `q`, `filters`, `rules`, `sort`, `page: 1`, `view`) from a saved shortcut. */
export function applySavedViewState(current: ListState, table: Table, view: SavedViewItem): ListState {
  const sortable = new Set(table.columns.filter((c) => c.sortable).map((c) => c.name));
  const tab =
    view.state.tab && table.tabs?.some((t) => t.slug === view.state.tab) ? view.state.tab : resolvedDefaultTab(table);
  const sort =
    view.state.sort && sortable.has(view.state.sort)
      ? { key: view.state.sort, dir: view.state.dir === "desc" ? ("desc" as const) : ("asc" as const) }
      : defaultSort(table, tab);
  const declaredFilters = new Set((table.filters ?? []).map((f) => f.name));
  const filters: Record<string, string> = {};
  for (const [name, value] of Object.entries(view.state.filters ?? {})) {
    if (declaredFilters.has(name) && value !== "") {
      filters[name] = value;
    }
  }
  const next: ListState = {
    sort,
    page: 1,
    pageSize: current.pageSize,
    cursor: null,
    filters,
    q: view.state.q ?? "",
    view: view.id,
  };
  if (tab) next.tab = tab;
  if (view.state.rules && (table.advanced_filters?.length ?? 0) > 0) {
    const parsed = parseFilterQuery(JSON.stringify(view.state.rules), table);
    if (parsed) next.rules = parsed;
  }
  return next;
}

/** Captures the active list state as a schema-compliant `SavedViewState` payload for `POST`/`PATCH /_views`. */
export function listStateToSavedViewState(
  state: ListState,
  table: Table,
  columnConfig?: { columnOrder: readonly string[]; hiddenColumns: readonly string[] },
): SavedViewState {
  const out: SavedViewState = {};
  if ((table.tabs?.length ?? 0) > 0 && state.tab && table.tabs!.some((t) => t.slug === state.tab)) {
    out.tab = state.tab;
  }
  const q = state.q.trim().slice(0, 200);
  if (q) out.q = q;

  const declaredFilters = new Set((table.filters ?? []).map((f) => f.name));
  const filters: Record<string, string> = {};
  for (const [name, value] of Object.entries(state.filters)) {
    if (declaredFilters.has(name) && value !== "") {
      filters[name] = value;
    }
  }
  if (Object.keys(filters).length > 0) out.filters = filters;

  if ((table.advanced_filters?.length ?? 0) > 0 && state.rules && state.rules.rules.length > 0) {
    out.rules = state.rules;
  }

  const sortable = new Set(table.columns.filter((c) => c.sortable).map((c) => c.name));
  if (state.sort && sortable.has(state.sort.key) && !sameSort(state.sort, defaultSort(table, state.tab))) {
    out.sort = state.sort.key;
    out.dir = state.sort.dir;
  }

  if (table.customizable && columnConfig) {
    const known = (table.columns as ReadonlyArray<Column | UnknownNode>).filter(isKnownColumn);
    const declaredCols = known.map((c) => c.name);
    const declaredColSet = new Set(declaredCols);
    const lockedSet = new Set(
      table.customizable.locked_columns && table.customizable.locked_columns.length > 0
        ? table.customizable.locked_columns
        : [known.find((c) => c.type !== "image")?.name ?? known[0]?.name].filter((v): v is string => Boolean(v)),
    );
    const seenOrder = new Set<string>();
    const columnOrder: string[] = [];
    for (const col of columnConfig.columnOrder) {
      if (declaredColSet.has(col) && !seenOrder.has(col)) {
        seenOrder.add(col);
        columnOrder.push(col);
      }
    }
    for (const col of declaredCols) {
      if (!seenOrder.has(col)) {
        seenOrder.add(col);
        columnOrder.push(col);
      }
    }
    const hiddenColumns = columnConfig.hiddenColumns.filter(
      (col, idx, arr) => declaredColSet.has(col) && !lockedSet.has(col) && arr.indexOf(col) === idx,
    );
    if (columnOrder.length > 0 && hiddenColumns.length < columnOrder.length) {
      out.column_order = columnOrder;
      if (hiddenColumns.length > 0) out.hidden_columns = hiddenColumns;
    }
  }
  return out;
}

/** Computes temporary visible column names for `useTablePreferences.overrideColumns` when a saved shortcut sets columns. */
export function resolveSavedViewVisibleColumns(table: Table, saved: SavedViewState): string[] | null {
  if (!table.customizable || (!saved.column_order && !saved.hidden_columns)) return null;
  const known = (table.columns as ReadonlyArray<Column | UnknownNode>).filter(isKnownColumn);
  const declaredCols = known.map((c) => c.name);
  const declaredSet = new Set(declaredCols);
  const lockedSet = new Set(
    table.customizable.locked_columns && table.customizable.locked_columns.length > 0
      ? table.customizable.locked_columns
      : [known.find((c) => c.type !== "image")?.name ?? known[0]?.name].filter((v): v is string => Boolean(v)),
  );
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const col of saved.column_order ?? []) {
    if (declaredSet.has(col) && !seen.has(col)) {
      seen.add(col);
      ordered.push(col);
    }
  }
  for (const col of declaredCols) {
    if (!seen.has(col)) {
      seen.add(col);
      ordered.push(col);
    }
  }
  const hidden = new Set((saved.hidden_columns ?? []).filter((col) => declaredSet.has(col) && !lockedSet.has(col)));
  const visible = ordered.filter((col) => !hidden.has(col));
  return visible.length > 0 ? visible : null;
}

function sameFilters(a: Record<string, string>, b: Record<string, string>, table: Table): boolean {
  for (const f of table.filters ?? []) {
    if ((a[f.name] ?? "") !== (b[f.name] ?? "")) return false;
  }
  return true;
}

/** Returns true when the active list filters/search/rules/sort differ from the active preset tab or saved shortcut. */
export function isListStateDirtyFromBaseline(
  state: ListState,
  table: Table,
  activeView: SavedViewItem | undefined,
): boolean {
  if (activeView) {
    const baseline = applySavedViewState(state, table, activeView);
    if ((state.tab ?? "") !== (baseline.tab ?? "")) return true;
    if (state.q.trim() !== baseline.q.trim()) return true;
    if (!sameFilters(state.filters, baseline.filters, table)) return true;
    if ((serializeFilterQuery(state.rules) ?? "") !== (serializeFilterQuery(baseline.rules) ?? "")) return true;
    if (!sameSort(state.sort, baseline.sort)) return true;
    return Boolean(state.trashed);
  }
  if (state.q.trim() !== "") return true;
  if (state.trashed) return true;
  if (state.rules && state.rules.rules.length > 0) return true;
  if (!sameFilters(state.filters, defaultFilters(table), table)) return true;
  return !sameSort(state.sort, defaultSort(table, state.tab));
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
  delete next.preview;
  return next;
}

export function setFilterRules(state: ListState, rules: FilterQuery | undefined): ListState {
  const next: ListState = { ...state, page: 1, cursor: null };
  if (rules && rules.rules.length > 0) next.rules = rules;
  else delete next.rules;
  delete next.preview;
  return next;
}

export function setPreviewKey(state: ListState, key: string | null | undefined): ListState {
  const next: ListState = { ...state };
  const clean = sanitizePreviewKey(key);
  if (clean) next.preview = clean;
  else delete next.preview;
  return next;
}

export function readListState(params: URLSearchParams, table: Table): ListState {
  const sortable = new Set(table.columns.filter((c) => c.sortable).map((c) => c.name));
  const sortKey = params.get("sort");
  const rawTab = params.get("tab");
  const tab = rawTab && table.tabs?.some((t) => t.slug === rawTab) ? rawTab : resolvedDefaultTab(table);
  const sort =
    sortKey && sortable.has(sortKey)
      ? { key: sortKey, dir: params.get("dir") === "desc" ? ("desc" as const) : ("asc" as const) }
      : defaultSort(table, tab);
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
  if (tab) state.tab = tab;
  if (table.saved_views) {
    const rawView = params.get("view")?.trim();
    if (rawView) state.view = rawView;
  }
  if (table.quick_view) {
    const preview = sanitizePreviewKey(params.get("preview"));
    if (preview) state.preview = preview;
  }
  return state;
}

/** The list part of the URL for a state; keys of other features are kept. */
export function writeListState(state: ListState, table: Table, keep?: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  const hasTabs = (table.tabs?.length ?? 0) > 0;
  const hasSavedViews = Boolean(table.saved_views);
  const hasQuickView = Boolean(table.quick_view);
  for (const [key, value] of keep ?? []) {
    if (
      !/^(q|sort|dir|page|per_page|trashed|rules|filter\[.*\])$/.test(key) &&
      !(hasTabs && key === "tab") &&
      !(hasSavedViews && key === "view") &&
      !(hasQuickView && key === "preview")
    ) {
      next.append(key, value);
    }
  }
  if (hasTabs) {
    const fallbackTab = resolvedDefaultTab(table);
    if (state.tab && state.tab !== fallbackTab) {
      next.set("tab", state.tab);
    }
  }
  if (state.q.trim()) next.set("q", state.q);
  if (state.sort && !sameSort(state.sort, defaultSort(table, state.tab))) {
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
  if (hasSavedViews && state.view) {
    next.set("view", state.view);
  }
  if (hasQuickView) {
    const preview = sanitizePreviewKey(state.preview);
    if (preview) next.set("preview", preview);
  }
  if (state.pageSize !== defaultPerPage(table)) next.set("per_page", String(state.pageSize));
  if (state.page > 1) next.set("page", String(state.page));
  return next;
}

export function toRowsParams(state: ListState, table?: Table): RowsParams {
  // A default order may be on a column that is not shown or cannot be sorted: the server refuses its name in `sort`
  // and orders by it on its own.
  const sort = table && !table.columns.some((c) => c.sortable && c.name === state.sort?.key) ? null : state.sort;
  const params: RowsParams = {
    page: state.page,
    per_page: state.pageSize,
    sort: sort?.key,
    dir: sort?.dir,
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
  if (state.tab && (!table || state.tab !== resolvedDefaultTab(table))) {
    params.tab = state.tab;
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
      // Automatically clear `?preview=` when the user changes list query state (filters, search, tab, sort, page)
      // without explicitly changing `preview`.
      const listQueryChanged =
        next.q !== state.q ||
        next.page !== state.page ||
        next.pageSize !== state.pageSize ||
        next.tab !== state.tab ||
        next.view !== state.view ||
        next.trashed !== state.trashed ||
        next.sort?.key !== state.sort?.key ||
        next.sort?.dir !== state.sort?.dir ||
        !sameFilters(next.filters, state.filters, table) ||
        (serializeFilterQuery(next.rules) ?? "") !== (serializeFilterQuery(state.rules) ?? "");
      const effective: ListState =
        listQueryChanged && next.preview === state.preview && next.preview !== undefined
          ? setPreviewKey(next, null)
          : next;
      // Typing in search replaces the entry (no history step per word); sort, filter and page add one, so the back
      // button returns to the previous view.
      setParams(writeListState(effective, table, params), { replace: options?.replace ?? effective.q !== state.q });
    },
    [params, setParams, state, table],
  );
  return [state, setState];
}
