// Filter row of a list or relation table (tino-ui FilterBar, docs/quy-cach-bang.md §2): search first; the first
// `select` filter with `display: chips` becomes the chip group; other filters (plus `_trashed` when soft deletes are
// on) are drop-downs. When there are 2+ select drop-downs, FilterBar collapses them into the "Bộ lọc" button with a
// count of selects whose value differs from their default. A `select` without static options loads its first 50
// choices from `_options`. Changes apply at once; every change goes back to page 1. The search waits 300 ms after
// typing and for the input method to finish a word (use-ime-safe-search.ts).
import { useQueries } from "@tanstack/react-query";
import { FilterBar, setFilter, setQuery, type FilterBarActiveItem, type FilterBarSelect } from "../../tino-ui";
import { queryKeys, useApi } from "../../api/queries";
import { lowerFirst, useText } from "../../i18n";
import type { Choice, Filter, Table } from "../../schema";
import { useImeSafeSearch } from "./use-ime-safe-search";
import { defaultFilterValue, resetListFilters, setTrashed, type ListState } from "./use-list-params";

export interface ListFiltersProps {
  resource: string;
  label: string;
  locale: string;
  table: Table;
  state: ListState;
  setState: (next: ListState) => void;
  /** Optional custom placeholder for the search box (used by embedded relation tables). */
  searchPlaceholder?: string;
  className?: string;
}

export function ListFilters({
  resource,
  label,
  locale,
  table,
  state,
  setState,
  searchPlaceholder,
  className,
}: ListFiltersProps) {
  const t = useText();
  const api = useApi();
  const filters: Filter[] = table.filters ?? [];
  const remote = filters.filter((f) => f.type === "select" && !f.options);
  const loaded = useQueries({
    queries: remote.map((f) => ({
      queryKey: queryKeys.options(resource, f.name, {}),
      queryFn: ({ signal }: { signal: AbortSignal }) => api.options(resource, f.name, {}, signal),
      staleTime: 60_000,
    })),
  });
  const choicesOf = (f: Filter): Choice[] => {
    if (f.type === "ternary") {
      return [
        { value: "true", label: f.true_label ?? t.valueYes },
        { value: "false", label: f.false_label ?? t.valueNo },
      ];
    }
    if (f.type === "date_range") {
      return [];
    }
    return f.options ?? loaded[remote.indexOf(f)]?.data?.data ?? [];
  };

  const search = useImeSafeSearch((q) => {
    if (q !== state.q) setState(setQuery(state, q));
  });

  const chipFilter = filters.find((f) => f.type === "select" && f.display === "chips" && f.options);
  const searchable = table.columns.filter((c) => c.searchable).map((c) => lowerFirst(c.label, locale));
  const set = (name: string) => (value: string) => setState(setFilter(state, name, value));

  const selectFilters = filters.filter((f) => f !== chipFilter);
  const selects: FilterBarSelect[] = selectFilters.map((f) => ({
    key: f.name,
    label: f.label,
    value: state.filters[f.name] ?? "",
    onChange: set(f.name),
    disabled: f.type === "select" && !f.options && !loaded[remote.indexOf(f)]?.isSuccess,
    options: [{ value: "", label: t.filterAllOf(f.label) }, ...choicesOf(f)],
  }));

  if (table.soft_deletes) {
    selects.push({
      key: "_trashed",
      label: t.trashedLabel,
      value: state.trashed ?? "",
      onChange: (value) => setState(setTrashed(state, value)),
      options: [
        { value: "", label: t.trashedDefault },
        { value: "with", label: t.trashedWith },
        { value: "only", label: t.trashedOnly },
      ],
    });
  }

  const collapseSelects = selects.length >= 2;
  const collapsedCount = collapseSelects
    ? selectFilters.reduce((count, f) => {
        const current = state.filters[f.name] ?? "";
        const fallback = defaultFilterValue(f) ?? "";
        return count + (current !== fallback ? 1 : 0);
      }, 0) + (table.soft_deletes && state.trashed ? 1 : 0)
    : undefined;

  const active: FilterBarActiveItem[] = [];
  if (state.q.trim()) {
    active.push({ key: "q", label: `${t.filterKeyword}: ${state.q.trim()}`, onRemove: () => setState(setQuery(state, "")) });
  }
  for (const f of filters) {
    const value = state.filters[f.name];
    if (!value) continue;
    const choice = choicesOf(f).find((c) => c.value === value);
    active.push({ key: f.name, label: `${f.label}: ${choice?.label ?? value}`, onRemove: () => set(f.name)("") });
  }
  if (table.soft_deletes && state.trashed) {
    const trashedLabel = state.trashed === "only" ? t.trashedOnly : t.trashedWith;
    active.push({
      key: "_trashed",
      label: `${t.trashedLabel}: ${trashedLabel}`,
      onRemove: () => setState(setTrashed(state, "")),
    });
  }
  const controls = (searchable.length ? 1 : 0) + filters.length + (table.soft_deletes ? 1 : 0);
  const hasDefaultFilter = filters.some((f) => defaultFilterValue(f) !== undefined);

  if (controls === 0) return null;
  return (
    <div {...search.handlers} className={className}>
      <FilterBar
        label={t.listFilters(lowerFirst(label, locale))}
        search={
          searchable.length
            ? {
                value: state.q,
                onChange: search.onChange,
                placeholder: searchPlaceholder ?? t.listSearch(searchable),
                delay: 300,
              }
            : undefined
        }
        selects={selects.length ? selects : undefined}
        collapseSelects={collapseSelects}
        collapsedCount={collapsedCount}
        chips={
          chipFilter
            ? {
                label: chipFilter.label,
                value: state.filters[chipFilter.name] ?? "",
                onChange: set(chipFilter.name),
                options: [["", t.filterAll], ...choicesOf(chipFilter).map((c): [string, string] => [c.value, c.label])],
              }
            : undefined
        }
        active={
          controls >= 2 || hasDefaultFilter
            ? {
                items: active,
                onClear: () => setState(resetListFilters(state, table)),
              }
            : undefined
        }
      />
    </div>
  );
}
