// Filter row of a list or relation table (tino-ui FilterBar, docs/quy-cach-bang.md §2): search first; the first
// `select` filter with `display: chips` becomes the chip group; `date_range` filters render inline with
// `DateRangeInput variant="filter"` (and optional quick presets); other filters (plus `_trashed` when soft deletes
// are on) are drop-downs. When there are 2+ select drop-downs or `table.advanced_filters` is configured, FilterBar
// collapses selects + `SentenceFilterBuilder` into the "Bộ lọc" button with an active badge count.
import { useQueries } from "@tanstack/react-query";
import { Fragment } from "react";
import {
  DateRangeInput,
  FilterBar,
  SelectInput,
  setFilter,
  setQuery,
  type FilterBarActiveItem,
  type FilterBarSelect,
} from "../../tino-ui";
import { queryKeys, useApi } from "../../api/queries";
import { lowerFirst, useText } from "../../i18n";
import type { Choice, DateRangeFilter, Filter, Locale, Table } from "../../schema";
import {
  detectDateRangePreset,
  encodeDateRangeFilterValue,
  formatDateRangeChip,
  formatFilterRuleChip,
  parseDateRangeFilterValue,
  resolveDateRangePreset,
  serializeFilterQuery,
  toFilterQuery,
  type DateRangePresetKey,
} from "./advanced-filter-query-utils";
import { SentenceFilterBuilder } from "./sentence-filter-builder";
import { useImeSafeSearch } from "./use-ime-safe-search";
import { defaultFilterValue, resetListFilters, setFilterRules, setTrashed, type ListState } from "./use-list-params";

export interface ListFiltersProps {
  resource: string;
  label: string;
  locale: Locale;
  timezone?: string;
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
  timezone,
  table,
  state,
  setState,
  searchPlaceholder,
  className,
}: ListFiltersProps) {
  const t = useText();
  const api = useApi();
  const filters: Filter[] = table.filters ?? [];
  const advancedFields = table.advanced_filters ?? [];
  const hasAdvancedFilters = advancedFields.length > 0;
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
  const dateRangeFilters = filters.filter((f): f is DateRangeFilter => f.type === "date_range");
  const selectFilters = filters.filter((f) => f !== chipFilter && f.type !== "date_range");
  const searchable = table.columns.filter((c) => c.searchable).map((c) => lowerFirst(c.label, locale));
  const set = (name: string) => (value: string) => setState(setFilter(state, name, value));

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

  const collapseSelects = selects.length >= 2 || hasAdvancedFilters;
  const activeRules = state.rules?.rules ?? [];
  const collapsedCount = collapseSelects
    ? selectFilters.reduce((count, f) => {
        const current = state.filters[f.name] ?? "";
        const fallback = defaultFilterValue(f) ?? "";
        return count + (current !== fallback ? 1 : 0);
      }, 0) +
      (table.soft_deletes && state.trashed ? 1 : 0) +
      activeRules.length
    : undefined;

  const active: FilterBarActiveItem[] = [];
  if (state.q.trim()) {
    active.push({ key: "q", label: `${t.filterKeyword}: ${state.q.trim()}`, onRemove: () => setState(setQuery(state, "")) });
  }
  for (const f of filters) {
    const value = state.filters[f.name];
    if (!value) continue;
    if (f.type === "date_range") {
      const chipLabel = formatDateRangeChip(f.label, value, locale, t);
      if (chipLabel) {
        active.push({ key: f.name, label: chipLabel, onRemove: () => set(f.name)("") });
      }
      continue;
    }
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
  if (state.rules && activeRules.length > 0) {
    const advMap = new Map(advancedFields.map((f) => [f.name, f]));
    const isAny = state.rules.match === "any";
    activeRules.forEach((rule, idx) => {
      const spec = advMap.get(rule.field);
      const chipLabel = formatFilterRuleChip(rule, spec, locale, t, isAny && idx > 0);
      active.push({
        key: `_rule_${idx}`,
        label: chipLabel,
        onRemove: () => {
          const remaining = activeRules.filter((_, i) => i !== idx);
          setState(setFilterRules(state, toFilterQuery(state.rules!.match, remaining)));
        },
      });
    });
  }

  const dateRangeControls =
    dateRangeFilters.length > 0 ? (
      <>
        {dateRangeFilters.map((f) => {
          const { from, to } = parseDateRangeFilterValue(state.filters[f.name]);
          const activePreset = f.presets
            ? detectDateRangePreset(from, to, timezone, f.min_date, f.max_date)
            : "";
          const presetOptions = [
            { value: "", label: t.filterAllOf(f.label) },
            { value: "today", label: t.filterPresetToday },
            { value: "7d", label: t.filterPreset7Days },
            { value: "30d", label: t.filterPreset30Days },
            { value: "month", label: t.filterPresetThisMonth },
            ...(activePreset === "custom" ? [{ value: "custom", label: t.filterPresetCustom(f.label), disabled: true }] : []),
          ];

          return (
            <Fragment key={f.name}>
              {f.presets && (
                <SelectInput
                  variant="filter"
                  aria-label={t.filterDatePresetLabel(f.label)}
                  value={activePreset}
                  options={presetOptions}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    if (!nextVal) {
                      set(f.name)("");
                      return;
                    }
                    if (nextVal === "today" || nextVal === "7d" || nextVal === "30d" || nextVal === "month") {
                      const range = resolveDateRangePreset(
                        nextVal as DateRangePresetKey,
                        timezone,
                        f.min_date,
                        f.max_date,
                      );
                      set(f.name)(encodeDateRangeFilterValue(range.from, range.to));
                    }
                  }}
                  className="md:w-auto md:min-w-[144px] md:max-w-[220px] max-md:w-full"
                />
              )}
              <DateRangeInput
                variant="filter"
                label={f.label}
                from={from}
                to={to}
                min={f.min_date}
                max={f.max_date}
                onChange={(range) => set(f.name)(encodeDateRangeFilterValue(range.from, range.to))}
              />
            </Fragment>
          );
        })}
      </>
    ) : undefined;

  const sentenceBuilder = hasAdvancedFilters ? (
    <SentenceFilterBuilder
      key={serializeFilterQuery(state.rules) ?? "empty"}
      resourceLabel={label}
      locale={locale}
      fields={advancedFields}
      committed={state.rules}
      hasLeadingSelects={selects.length > 0}
      onApply={(nextRules) => setState(setFilterRules(state, nextRules))}
    />
  ) : undefined;

  const controls =
    (searchable.length ? 1 : 0) +
    filters.length +
    (table.soft_deletes ? 1 : 0) +
    (hasAdvancedFilters ? 1 : 0);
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
        actions={collapseSelects ? dateRangeControls : undefined}
        active={
          controls >= 2 || hasDefaultFilter || hasAdvancedFilters || dateRangeFilters.length > 0
            ? {
                items: active,
                onClear: () => setState(resetListFilters(state, table)),
              }
            : undefined
        }
      >
        {collapseSelects ? sentenceBuilder : dateRangeControls}
      </FilterBar>
    </div>
  );
}
