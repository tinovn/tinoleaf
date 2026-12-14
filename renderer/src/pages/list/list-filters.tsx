// Filter row of a list (tino-ui FilterBar, docs/quy-cach-bang.md §2): search first; the first `select` filter with
// `display: chips` becomes the chip group; other filters are drop-downs. A `select` without static options loads
// its first 50 choices from `_options`. Changes apply at once; every change goes back to page 1. The search waits
// 300 ms after typing and for the input method to finish a word (use-ime-safe-search.ts).
//
// Below 768 px FilterBar 2.11.3 puts drop-downs on a fixed two-column grid, which cuts "Trên cửa hàng: tất cả" at
// 390 px. Here they wrap instead: each drop-down is as wide as its longest choice (at least 160 px) and grows to
// fill its row, so two share a row only when both fit (reports/yeu-cau-design-system.md item 5).
const WRAP_SELECTS = "max-md:[&_div:has(>span>select)]:flex max-md:[&_div:has(>span>select)]:flex-wrap";
const SELECT_WIDTH = "max-md:w-auto max-md:min-w-40 max-md:flex-[1_1_auto]";
import { useQueries } from "@tanstack/react-query";
import { FilterBar, setFilter, setQuery, type FilterBarActiveItem, type FilterBarSelect, type TableState } from "../../tino-ui";
import { queryKeys, useApi } from "../../api/queries";
import { lowerFirst, useText } from "../../i18n";
import type { Choice, Filter, Table } from "../../schema";
import { useImeSafeSearch } from "./use-ime-safe-search";

export interface ListFiltersProps {
  resource: string;
  label: string;
  locale: string;
  table: Table;
  state: TableState;
  setState: (next: TableState) => void;
}

export function ListFilters({ resource, label, locale, table, state, setState }: ListFiltersProps) {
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
    return f.options ?? loaded[remote.indexOf(f)]?.data?.data ?? [];
  };

  const search = useImeSafeSearch((q) => {
    if (q !== state.q) setState(setQuery(state, q));
  });

  const chipFilter = filters.find((f) => f.type === "select" && f.display === "chips" && f.options);
  const searchable = table.columns.filter((c) => c.searchable).map((c) => lowerFirst(c.label, locale));
  const set = (name: string) => (value: string) => setState(setFilter(state, name, value));

  const selects: FilterBarSelect[] = filters
    .filter((f) => f !== chipFilter)
    .map((f) => ({
      key: f.name,
      label: f.label,
      value: state.filters[f.name] ?? "",
      onChange: set(f.name),
      disabled: f.type === "select" && !f.options && !loaded[remote.indexOf(f)]?.isSuccess,
      options: [{ value: "", label: t.filterAllOf(f.label) }, ...choicesOf(f)],
      className: SELECT_WIDTH,
    }));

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
  const controls = (searchable.length ? 1 : 0) + filters.length;

  if (controls === 0) return null;
  return (
    <div {...search.handlers}>
      <FilterBar
        className={WRAP_SELECTS}
        label={t.listFilters(lowerFirst(label, locale))}
        search={
          searchable.length
            ? {
                value: state.q,
                onChange: search.onChange,
                placeholder: t.listSearch(searchable),
                delay: 300,
              }
            : undefined
        }
        selects={selects.length ? selects : undefined}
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
          controls >= 2
            ? {
                items: active,
                onClear: () => setState({ ...state, q: "", filters: {}, page: 1, cursor: null }),
              }
            : undefined
        }
      />
    </div>
  );
}
