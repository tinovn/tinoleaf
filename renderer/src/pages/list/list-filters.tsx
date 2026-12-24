// Filter toolbar of a list or relation table composed from tino-ui primitives:
// - Row 1 (primary): search box + filter trigger ("Bộ lọc" popover/drawer or single inline select) + optional
//   `trailing` slot (e.g., "Tùy chỉnh bảng") aligned to the right edge at every viewport width (below `md`: search
//   with round filter and `trailing` buttons beside it). Keyboard Tab order follows visual order.
// - Row 2 (secondary, when status chips and/or `date_range` filters exist): chips on the left (shrinking with
//   horizontal scroll when narrow) and labeled `DateRangeFilter` controls flush right at `md`+, stacked below `md`.
// - Row 3 (active strip): removable active filter pills + "Xoá lọc".
// With `oneRow` (a table inside a group of page tabs) everything stands on row 1 at `md`+: search, status chips or
// preset pills, one "Bộ lọc" button with every filter in it, date ranges too, then `trailing`. When that is wider than
// the table, the pills take a row of their own below, which scrolls sideways; they move in the document too, so that Tab
// follows what is seen.
// When `table.advanced_filters` is configured, the desktop "Bộ lọc" popover widens to ~656 px (capped at
// `calc(100vw - 2rem)`) for single-row sentence conditions and omits the redundant panel-footer "Xoá lọc" button
// because `SentenceFilterBuilder` already exposes "Xoá điều kiện" + "Áp dụng" and the active strip has "Xoá lọc".
import { useQueries } from "@tanstack/react-query";
import { ListFilter, X } from "lucide-react";
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Button,
  cx,
  DateRangeInput,
  Drawer,
  FilterChips,
  FOCUS_RING,
  SearchBox,
  SelectInput,
  Skeleton,
  setFilter,
  setQuery,
  useFloating,
  useLabels,
  type FilterBarSelect,
} from "../../tino-ui";
import { queryKeys, useApi } from "../../api/queries";
import { lowerFirst, useText } from "../../i18n";
import { formatMonth } from "../../format";
import type { Choice, DateRangeFilter, Filter, Locale, MonthFilter, Table } from "../../schema";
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
import { LazySection } from "../../lazy/lazy-boundary";
import { listOverlaysLoader } from "../../lazy/loaders";
import { useWideScreen } from "../../use-wide-screen";
import { MonthGrid, MonthPicker } from "./month-picker";
import { useImeSafeSearch } from "./use-ime-safe-search";
import { useToolbarFits } from "./use-toolbar-fits";
import { defaultFilterValue, isSearchableTable, resetListFilters, setFilterRules, setTrashed, type ListState } from "./use-list-params";

/** Below `md` a toolbar button is a circle of 40 px on the row of the search box: its label stays for screen readers. */
export const ROUND_ON_PHONES = "max-md:relative max-md:size-10 max-md:justify-center max-md:px-0";

/** The layer an element is in, when that is a popup of its own: the calendar of a date field opens outside the panel. */
const otherDialog = (node: Element | null, panel: Element | null) => {
  const dialog = node?.closest("[role=dialog]") ?? null;
  return dialog !== null && dialog !== panel;
};

/** Whether a popup opened after the panel, and so on top of it, is still there: Escape is for that one. */
const coveredByDialog = (panel: Element | null) =>
  [...document.querySelectorAll("[role=dialog]")].some(
    (dialog) => panel && panel.compareDocumentPosition(dialog) & Node.DOCUMENT_POSITION_FOLLOWING && !panel.contains(dialog),
  );

interface CollapsedFilterPanelProps {
  selects: FilterBarSelect[];
  collapsedCount: number;
  widePopover: boolean;
  labels: ReturnType<typeof useLabels>;
  onClear?: () => void;
  children?: ReactNode;
}

function CollapsedFilterPanel({ selects, collapsedCount, widePopover, labels, onClear, children }: CollapsedFilterPanelProps) {
  const [open, setOpen] = useState(false);
  const isWide = useWideScreen();
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useFloating<HTMLDivElement>(open && isWide, buttonRef, "bottom-start");

  useEffect(() => {
    if (!open || !isWide) return;
    const pop = popoverRef.current;
    const btn = buttonRef.current;
    pop?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !coveredByDialog(pop)) {
        e.preventDefault();
        setOpen(false);
        btn?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element;
      if (pop?.contains(target) || btn?.contains(target) || otherDialog(target, pop)) return;
      const inside = pop?.contains(document.activeElement);
      setOpen(false);
      if (inside) setTimeout(() => (!document.activeElement || document.activeElement === document.body) && btn?.focus(), 0);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, isWide, popoverRef]);

  const fields = (
    <div className="space-y-3">
      {selects.length > 0 && (
        <div className={cx("grid gap-3", widePopover && "md:grid-cols-2")}>
          {selects.map((s) => (
            <label key={s.key} className="block space-y-1.5">
              <span className="block text-[13px] font-semibold text-ink-2">{s.label}</span>
              <SelectInput
                size={isWide ? "sm" : "md"}
                value={s.value}
                disabled={s.disabled}
                onChange={(e) => s.onChange(e.target.value)}
                options={s.options}
              />
            </label>
          ))}
        </div>
      )}
      {children}
    </div>
  );

  const clearBtn = onClear ? (
    <Button kind="ghost" size="sm" onClick={onClear} className="text-brand-ink">
      {labels.clearFilters}
    </Button>
  ) : undefined;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open && isWide ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
        className={cx(
          "inline-flex h-[38px] shrink-0 cursor-pointer items-center gap-2 rounded-full px-3.5 text-sm font-medium text-ink whitespace-nowrap ring-inset transition-colors",
          ROUND_ON_PHONES,
          FOCUS_RING,
          collapsedCount > 0 ? "bg-brand-50 ring-brand-ink hover:bg-brand-100" : "bg-panel ring-line-2 hover:ring-ink-4",
          open ? "ring-[1.5px] ring-brand-ink" : "ring-1",
        )}
      >
        <ListFilter
          aria-hidden="true"
          className={cx("size-4 shrink-0", open || collapsedCount > 0 ? "text-brand-ink" : "text-ink-2")}
          strokeWidth={2}
        />
        <span className="max-md:sr-only">{labels.filtersButton}</span>
        {collapsedCount > 0 && (
          <>
            {" "}
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-fill px-1.5 text-xs leading-none font-semibold text-on-brand tabular-nums max-md:absolute max-md:-top-1 max-md:-right-1">
              {collapsedCount}
            </span>
          </>
        )}
      </button>

      {open &&
        isWide &&
        createPortal(
          <div
            ref={popoverRef}
            id={panelId}
            role="dialog"
            aria-label={labels.filtersButton}
            tabIndex={-1}
            className={cx(
              "z-90 flex max-h-[calc(100vh-16px)] max-w-[calc(100vw-2rem)] flex-col rounded-2xl bg-panel text-sm text-ink shadow-pop focus:outline-hidden",
              widePopover ? "w-[640px]" : "w-[300px]",
            )}
          >
            <div className="min-h-0 flex-1 overflow-y-auto p-4">{fields}</div>
            {clearBtn && <footer className="flex justify-end border-t border-line px-4 py-2.5">{clearBtn}</footer>}
          </div>,
          document.body,
        )}

      <Drawer open={open && !isWide} onClose={() => setOpen(false)} title={labels.filtersButton} footer={clearBtn}>
        {open && !isWide ? fields : null}
      </Drawer>
    </>
  );
}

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
  /** Optional shortcuts bar (`PageTabs` of preset `TableTab` items + saved views) replacing status chips on row 2. */
  shortcuts?: ReactNode;
  /** Optional trailing toolbar control (e.g., "Tùy chỉnh bảng") placed at the end of the primary row. */
  trailing?: ReactNode;
  /** One row at `md`+ for search, pills, one button with every filter, and `trailing`. */
  oneRow?: boolean;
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
  shortcuts,
  trailing,
  oneRow = false,
  className,
}: ListFiltersProps) {
  const t = useText();
  const labels = useLabels();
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
  const choicesOf = (f: Filter): Choice[] =>
    f.type === "ternary"
      ? [
          { value: "true", label: f.true_label ?? t.valueYes },
          { value: "false", label: f.false_label ?? t.valueNo },
        ]
      : f.type === "date_range" || f.type === "month"
        ? []
        : (f.options ?? loaded[remote.indexOf(f)]?.data?.data ?? []);

  const search = useImeSafeSearch((q) => {
    if (q !== state.q) setState(setQuery(state, q));
  });

  const chipFilter = shortcuts
    ? undefined
    : filters.find((f) => f.type === "select" && f.display === "chips" && f.options);
  const dateRangeFilters = filters.filter((f): f is DateRangeFilter => f.type === "date_range");
  const monthFilters = filters.filter((f): f is MonthFilter => f.type === "month");
  const selectFilters = filters.filter((f) => f !== chipFilter && f.type !== "date_range" && f.type !== "month");
  const searchable = table.columns.filter((c) => c.searchable).map((c) => lowerFirst(c.label, locale));
  const hasSearch = isSearchableTable(table);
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

  const wide = useWideScreen();
  const pillsInRow = oneRow && wide;
  const rowRef = useRef<HTMLDivElement>(null);
  const fits = useToolbarFits(rowRef, pillsInRow);
  // On a phone, and in a toolbar of one row, every filter waits behind one button, date ranges too.
  const gather = !wide || oneRow;
  const datesInPanel = gather && dateRangeFilters.length > 0;
  const choosers = selects.length + monthFilters.length;
  const collapseSelects = choosers >= 2 || hasAdvancedFilters || datesInPanel || (gather && choosers > 0);
  const activeRules = state.rules?.rules ?? [];
  const collapsedCount = collapseSelects
    ? [...selectFilters, ...monthFilters, ...(datesInPanel ? dateRangeFilters : [])].filter((f) => (state.filters[f.name] ?? "") !== (defaultFilterValue(f) ?? "")).length +
      (table.soft_deletes && state.trashed ? 1 : 0) +
      activeRules.length
    : 0;

  const active: Array<{ key: string; label: string; onRemove: () => void }> = [];
  const pushActive = (key: string, label: string, onRemove: () => void) => active.push({ key, label, onRemove });
  if (state.q.trim()) {
    pushActive("q", `${t.filterKeyword}: ${state.q.trim()}`, () => setState(setQuery(state, "")));
  }
  for (const f of filters) {
    const value = state.filters[f.name];
    if (!value) continue;
    const chipLabel =
      f.type === "date_range"
        ? formatDateRangeChip(f.label, value, locale, t)
        : f.type === "month"
          ? `${f.label}: ${formatMonth(value, locale)}`
          : `${f.label}: ${choicesOf(f).find((c) => c.value === value)?.label ?? value}`;
    if (chipLabel) pushActive(f.name, chipLabel, () => set(f.name)(""));
  }
  if (table.soft_deletes && state.trashed) {
    pushActive("_trashed", `${t.trashedLabel}: ${state.trashed === "only" ? t.trashedOnly : t.trashedWith}`, () =>
      setState(setTrashed(state, "")),
    );
  }
  if (state.rules && activeRules.length > 0) {
    const match = state.rules.match;
    activeRules.forEach((rule, idx) =>
      pushActive(
        `_rule_${idx}`,
        formatFilterRuleChip(rule, advancedFields.find((f) => f.name === rule.field), locale, t, match === "any" && idx > 0),
        () => setState(setFilterRules(state, toFilterQuery(match, activeRules.filter((_, i) => i !== idx)))),
      ),
    );
  }

  const dateRangeControls =
    dateRangeFilters.length > 0
      ? dateRangeFilters.map((f) => {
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
          const activePresetLabel =
            presetOptions.find((o) => o.value === activePreset)?.label ?? presetOptions[0]!.label;

          return (
            <div key={f.name} className={cx("flex flex-col gap-2", !datesInPanel && "md:flex-row md:items-center")}>
              {/* The preset select already says the name: "Ngày đặt: tất cả". */}
              {datesInPanel ? (
                <span className="text-[13px] font-semibold text-ink-2">{f.label}</span>
              ) : (
                !f.presets && (
                  <span className="text-xs font-medium text-ink-3 md:text-[13px] md:whitespace-nowrap">{f.label}</span>
                )
              )}
              {f.presets && (
                <div className="relative max-md:w-full md:inline-grid md:max-w-60">
                  <span
                    aria-hidden="true"
                    className="invisible inline-flex h-[38px] items-center pr-11 pl-4 text-sm font-medium whitespace-nowrap select-none max-md:hidden"
                  >
                    {activePresetLabel}
                  </span>
                  <SelectInput
                    variant={datesInPanel ? "field" : "filter"}
                    aria-label={t.filterDatePresetLabel(f.label)}
                    value={activePreset}
                    options={presetOptions}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      if (!nextVal) set(f.name)("");
                      else if (nextVal !== "custom") {
                        const r = resolveDateRangePreset(nextVal as DateRangePresetKey, timezone, f.min_date, f.max_date);
                        set(f.name)(encodeDateRangeFilterValue(r.from, r.to));
                      }
                    }}
                    className="max-md:w-full md:absolute md:inset-0"
                  />
                </div>
              )}
              <DateRangeInput
                variant={datesInPanel ? "field" : "filter"}
                label={f.label}
                from={from}
                to={to}
                min={f.min_date}
                max={f.max_date}
                onChange={(range) => set(f.name)(encodeDateRangeFilterValue(range.from, range.to))}
              />
            </div>
          );
        })
      : undefined;

  const sentenceBuilder = hasAdvancedFilters ? (
    <LazySection
      loader={listOverlaysLoader}
      fallback={
        <div role="status" aria-busy="true" aria-label={t.loading} className="space-y-2 pt-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-9 w-full" />
        </div>
      }
      render={({ SentenceFilterBuilder }) => (
        <SentenceFilterBuilder
          key={serializeFilterQuery(state.rules) ?? "empty"}
          resourceLabel={label}
          locale={locale}
          fields={advancedFields}
          committed={state.rules}
          hasLeadingSelects={selects.length > 0}
          onApply={(nextRules) => setState(setFilterRules(state, nextRules))}
        />
      )}
    />
  ) : undefined;

  const controls =
    (hasSearch ? 1 : 0) +
    filters.length +
    (table.soft_deletes ? 1 : 0) +
    (hasAdvancedFilters ? 1 : 0);
  const showActive =
    controls >= 2 ||
    filters.some((f) => defaultFilterValue(f) !== undefined) ||
    hasAdvancedFilters ||
    dateRangeFilters.length > 0;
  const clearAllFilters = () => setState(resetListFilters(state, table));

  if (controls === 0 && !trailing && !shortcuts) return null;

  const pills = (className: string) =>
    shortcuts ? (
      // Empty while the table has no preset tab, no saved view, and nothing to save: then it takes no room at all.
      <div className={cx(className, "empty:hidden")}>{shortcuts}</div>
    ) : (
      chipFilter && (
        <FilterChips
          value={state.filters[chipFilter.name] ?? ""}
          options={[["", t.filterAll], ...choicesOf(chipFilter).map((c): [string, string] => [c.value, c.label])]}
          onChange={set(chipFilter.name)}
          label={chipFilter.label}
          className={className}
        />
      )
    );

  const searchBox = hasSearch && (
    <SearchBox
      variant="filter"
      value={state.q}
      onChange={search.onChange}
      placeholder={table.search_placeholder ?? searchPlaceholder ?? t.listSearch(searchable)}
      delay={300}
      className={
        pillsInRow
          ? "w-full"
          : "min-w-0 flex-[0_1_320px] max-md:flex-[1_1_0] md:max-desk:flex-[1_1_100%]"
      }
    />
  );
  const filterControls = collapseSelects ? (
    <CollapsedFilterPanel
      selects={selects}
      collapsedCount={collapsedCount}
      widePopover={hasAdvancedFilters}
      labels={labels}
      onClear={showActive && (choosers > 0 || datesInPanel) ? clearAllFilters : undefined}
    >
      {monthFilters.map((f) => (
        <div key={f.name} role="group" aria-label={f.label} className="space-y-1.5">
          <span className="block text-[13px] font-semibold text-ink-2">{f.label}</span>
          <MonthGrid value={state.filters[f.name] ?? ""} onChange={set(f.name)} locale={locale} timezone={timezone} />
        </div>
      ))}
      {datesInPanel && dateRangeControls}
      {sentenceBuilder}
    </CollapsedFilterPanel>
  ) : (
    <>
      {selects.map((s) => (
        <SelectInput
          key={s.key}
          variant="filter"
          aria-label={s.label}
          value={s.value}
          disabled={s.disabled}
          onChange={(e) => s.onChange(e.target.value)}
          options={s.options}
          className="md:w-auto md:min-w-36 md:max-w-60"
        />
      ))}
      {monthFilters.map((f) => (
        <MonthPicker
          key={f.name}
          label={f.label}
          value={state.filters[f.name] ?? ""}
          onChange={set(f.name)}
          locale={locale}
          timezone={timezone}
        />
      ))}
    </>
  );
  const pillsPart = pillsInRow && (shortcuts || chipFilter) && (
    <div key="pills" data-part="pills" className={cx("has-[>:empty]:hidden", fits ? "shrink-0" : "min-w-0 basis-full")}>
      {pills("min-w-0 max-w-full")}
    </div>
  );

  return (
    <div
      {...search.handlers}
      role="group"
      aria-label={t.listFilters(lowerFirst(label, locale))}
      className={cx("flex min-w-0 flex-col gap-2.5", className)}
    >
      {(hasSearch || collapseSelects || choosers > 0 || Boolean(trailing) || pillsInRow) && (
        <div ref={rowRef} className="flex flex-wrap items-center gap-2.5 max-md:flex-nowrap max-md:gap-2">
          {pillsInRow && searchBox ? (
            <div
              data-part="search"
              className={fits ? "max-w-[260px] min-w-0 flex-[1_1_200px]" : "max-w-[320px] min-w-0 flex-[1_1_160px]"}
            >
              {searchBox}
            </div>
          ) : (
            searchBox
          )}
          {fits && pillsPart}
          <Fragment key="filters">{filterControls}</Fragment>
          {trailing && (
            <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 max-md:shrink-0 max-md:flex-nowrap">
              {trailing}
            </div>
          )}
          {!fits && pillsPart}
        </div>
      )}

      {((!pillsInRow && (shortcuts || chipFilter)) || (dateRangeControls && !datesInPanel)) && (
        <div className="flex flex-col gap-2.5 has-[>:only-child:empty]:hidden md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-x-4 md:gap-y-2.5">
          {!pillsInRow && pills("max-w-full min-w-0 max-md:w-full md:flex-[1_0_auto]")}
          {dateRangeControls && !datesInPanel && (
            <div className="flex flex-col gap-2.5 md:ml-auto md:shrink-0 md:flex-row md:flex-wrap md:items-center md:justify-end md:gap-2">
              {dateRangeControls}
            </div>
          )}
        </div>
      )}

      {showActive && active.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px]">
          <span className="text-ink-3">{labels.activeFilters}</span>
          {active.map((item) => (
            <span
              key={item.key}
              className="inline-flex h-7 max-w-full items-center gap-0.5 rounded-full bg-panel-3 pr-1 pl-2.5 font-medium text-ink-2"
            >
              <span className="truncate">{item.label}</span>
              <button
                type="button"
                onClick={item.onRemove}
                aria-label={labels.removeFilter(item.label)}
                className={cx("grid size-5 shrink-0 place-items-center rounded-full hover:bg-line-2 hover:text-ink", FOCUS_RING)}
              >
                <X aria-hidden="true" className="size-3.5" strokeWidth={2.2} />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={clearAllFilters}
            className={cx("rounded-md px-1 font-semibold text-brand-ink hover:underline", FOCUS_RING)}
          >
            {labels.clearFilters}
          </button>
        </div>
      )}
    </div>
  );
}
