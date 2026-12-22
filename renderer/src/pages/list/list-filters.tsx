// Filter toolbar of a list or relation table composed from tino-ui primitives:
// - Row 1 (primary): search box + filter trigger ("Bộ lọc" popover/drawer or single inline select) + optional
//   `trailing` slot (e.g., "Tuỳ chỉnh bảng") aligned to the right edge at every viewport width (below `md`: search
//   on line 1, filter trigger left + `trailing` right on line 2). Keyboard Tab order follows visual order.
// - Row 2 (secondary, when status chips and/or `date_range` filters exist): chips on the left (shrinking with
//   horizontal scroll when narrow) and labeled `DateRangeFilter` controls flush right at `md`+, stacked below `md`.
// - Row 3 (active strip): removable active filter pills + "Xoá lọc".
// When `table.advanced_filters` is configured, the desktop "Bộ lọc" popover widens to ~656 px (capped at
// `calc(100vw - 2rem)`) for single-row sentence conditions and omits the redundant panel-footer "Xoá lọc" button
// because `SentenceFilterBuilder` already exposes "Xoá điều kiện" + "Áp dụng" and the active strip has "Xoá lọc".
import { useQueries } from "@tanstack/react-query";
import { ListFilter, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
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
  setFilter,
  setQuery,
  useFloating,
  useLabels,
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

const subWide = (cb: () => void) => {
  const mq = window.matchMedia?.("(min-width: 768px)");
  mq?.addEventListener("change", cb);
  return () => mq?.removeEventListener("change", cb);
};
const isWideNow = () => window.matchMedia?.("(min-width: 768px)").matches ?? window.innerWidth >= 768;

const SECONDARY_ROW_GAP_PX = 16;
const STACK_HYSTERESIS_PX = 8;

export interface SecondaryRowLayoutInput {
  /** Available width of the secondary toolbar row (px). */
  containerWidth: number;
  /** Natural unclipped width required by the leading strip (tabs + trailing action, or filter chips) (px). */
  leadingRequiredWidth: number;
  /** Natural single-row width required by the date-range filter cluster (px). */
  dateRangeWidth: number;
  /** Horizontal gap between leading strip and date-range cluster when sharing one row (px). */
  gap?: number;
  /** Hysteresis buffer (px) when already stacked to prevent flip-flopping near the threshold. */
  hysteresis?: number;
  /** Whether the secondary row is currently stacked onto two rows. */
  currentlyStacked?: boolean;
}

/**
 * Decides whether the date-range filter cluster must drop to its own right-aligned row below the
 * leading shortcuts/chips strip at `md`+ so no tab or chip is ever half-clipped to make room for it.
 */
export function shouldStackDateRange({
  containerWidth,
  leadingRequiredWidth,
  dateRangeWidth,
  gap = SECONDARY_ROW_GAP_PX,
  hysteresis = STACK_HYSTERESIS_PX,
  currentlyStacked = false,
}: SecondaryRowLayoutInput): boolean {
  if (containerWidth <= 0 || leadingRequiredWidth <= 0 || dateRangeWidth <= 0) {
    return false;
  }
  const needed = leadingRequiredWidth + gap + dateRangeWidth;
  return currentlyStacked ? needed > containerWidth - hysteresis : needed > containerWidth;
}

function measureLeadingRequiredWidth(leadingEl: HTMLElement): number {
  const tablist = leadingEl.querySelector<HTMLElement>('[role="tablist"]');
  if (tablist) {
    const tabs = tablist.querySelectorAll<HTMLElement>('[role="tab"]');
    const first = tabs[0];
    const last = tabs[tabs.length - 1];
    const tabsWidth =
      first && last ? Math.ceil(last.getBoundingClientRect().right - first.getBoundingClientRect().left) : 0;
    const trackParent = tablist.parentElement;
    const pageTabsRoot =
      trackParent && trackParent.parentElement && trackParent.parentElement !== leadingEl
        ? trackParent.parentElement
        : null;
    const trailingEl = pageTabsRoot ? (trackParent?.nextElementSibling as HTMLElement | null) : null;
    const trailingWidth = trailingEl ? Math.ceil(trailingEl.getBoundingClientRect().width) : 0;
    if (trailingWidth > 0 && pageTabsRoot) {
      const outerGap = Number.parseFloat(getComputedStyle(pageTabsRoot).columnGap || "0") || 8;
      return tabsWidth > 0 ? tabsWidth + outerGap + trailingWidth : trailingWidth;
    }
    return tabsWidth;
  }
  const chipGroup = leadingEl.querySelector<HTMLElement>('[role="group"]');
  if (chipGroup) {
    const chips = chipGroup.querySelectorAll<HTMLElement>("button");
    const first = chips[0];
    const last = chips[chips.length - 1];
    return first && last ? Math.ceil(last.getBoundingClientRect().right - first.getBoundingClientRect().left) : 0;
  }
  return Math.ceil(leadingEl.getBoundingClientRect().width);
}

function measureInlineClusterWidth(clusterEl: HTMLElement): number {
  const children = Array.from(clusterEl.children) as HTMLElement[];
  if (children.length === 0) return 0;
  const gap = Number.parseFloat(getComputedStyle(clusterEl).columnGap || "0") || 0;
  let total = 0;
  for (const child of children) {
    total += child.getBoundingClientRect().width;
  }
  total += Math.max(0, children.length - 1) * gap;
  return Math.ceil(total);
}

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
  const isWide = useSyncExternalStore(subWide, isWideNow);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useFloating<HTMLDivElement>(open && isWide, buttonRef, "bottom-start");

  useEffect(() => {
    if (!open || !isWide) return;
    const pop = popoverRef.current;
    const btn = buttonRef.current;
    pop?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        setOpen(false);
        btn?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (pop?.contains(target) || btn?.contains(target)) return;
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
        <span>{labels.filtersButton}</span>
        {collapsedCount > 0 && (
          <>
            {" "}
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-fill px-1.5 text-xs leading-none font-semibold text-on-brand tabular-nums">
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
        {fields}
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
  /** Optional trailing toolbar control (e.g., "Tuỳ chỉnh bảng") placed at the end of the primary row. */
  trailing?: ReactNode;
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
      : f.type === "date_range"
        ? []
        : (f.options ?? loaded[remote.indexOf(f)]?.data?.data ?? []);

  const search = useImeSafeSearch((q) => {
    if (q !== state.q) setState(setQuery(state, q));
  });

  const chipFilter = shortcuts
    ? undefined
    : filters.find((f) => f.type === "select" && f.display === "chips" && f.options);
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
    ? selectFilters.filter((f) => (state.filters[f.name] ?? "") !== (defaultFilterValue(f) ?? "")).length +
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
            <div key={f.name} className="flex flex-col gap-2 md:flex-row md:items-center">
              <span className="text-xs font-medium text-ink-3 md:text-[13px] md:whitespace-nowrap">{f.label}</span>
              {f.presets && (
                <div className="relative max-md:w-full md:inline-grid md:max-w-60">
                  <span
                    aria-hidden="true"
                    className="invisible inline-flex h-[38px] items-center pr-11 pl-4 text-sm font-medium whitespace-nowrap select-none max-md:hidden"
                  >
                    {activePresetLabel}
                  </span>
                  <SelectInput
                    variant="filter"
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
                variant="filter"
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
  const showActive =
    controls >= 2 ||
    filters.some((f) => defaultFilterValue(f) !== undefined) ||
    hasAdvancedFilters ||
    dateRangeFilters.length > 0;
  const clearAllFilters = () => setState(resetListFilters(state, table));

  const isWide = useSyncExternalStore(subWide, isWideNow);
  const hasSecondaryPair = Boolean((shortcuts || chipFilter) && dateRangeControls);
  const secondaryRowRef = useRef<HTMLDivElement>(null);
  const leadingRef = useRef<HTMLDivElement>(null);
  const dateRangeRef = useRef<HTMLDivElement>(null);
  const [dateRangeStacked, setDateRangeStacked] = useState(false);

  useLayoutEffect(() => {
    if (!isWide || !hasSecondaryPair) return;
    const rowEl = secondaryRowRef.current;
    const leadingEl = leadingRef.current;
    const dateEl = dateRangeRef.current;
    if (!rowEl || !leadingEl || !dateEl) return;

    const recompute = () => {
      const containerWidth = Math.floor(rowEl.getBoundingClientRect().width);
      const leadingRequiredWidth = measureLeadingRequiredWidth(leadingEl);
      const dateRangeWidth = measureInlineClusterWidth(dateEl);
      setDateRangeStacked((prev) =>
        shouldStackDateRange({
          containerWidth,
          leadingRequiredWidth,
          dateRangeWidth,
          currentlyStacked: prev,
        }),
      );
    };

    recompute();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(recompute);
    ro?.observe(rowEl);
    ro?.observe(leadingEl);
    ro?.observe(dateEl);

    const mo =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(recompute);
    mo?.observe(leadingEl, { childList: true, subtree: true, characterData: true });
    mo?.observe(dateEl, { childList: true, subtree: true, characterData: true });

    let active = true;
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    const onFontsDone = () => {
      if (active) recompute();
    };
    if (fonts && fonts.status !== "loaded") {
      void fonts.ready.then(onFontsDone);
    }
    fonts?.addEventListener?.("loadingdone", onFontsDone);

    return () => {
      active = false;
      ro?.disconnect();
      mo?.disconnect();
      fonts?.removeEventListener?.("loadingdone", onFontsDone);
    };
  }, [isWide, hasSecondaryPair, state]);

  const stackDateRange = isWide && hasSecondaryPair && dateRangeStacked;

  if (controls === 0 && !trailing && !shortcuts) return null;

  return (
    <div
      {...search.handlers}
      role="group"
      aria-label={t.listFilters(lowerFirst(label, locale))}
      className={cx("min-w-0 space-y-2.5", className)}
    >
      {(searchable.length > 0 || collapseSelects || selects.length > 0 || Boolean(trailing)) && (
        <div className="flex flex-wrap items-center gap-2.5">
          {searchable.length > 0 && (
            <SearchBox
              variant="filter"
              value={state.q}
              onChange={search.onChange}
              placeholder={searchPlaceholder ?? t.listSearch(searchable)}
              delay={300}
              className="min-w-0 flex-[0_1_320px] max-desk:flex-[1_1_100%]"
            />
          )}
          {collapseSelects ? (
            <CollapsedFilterPanel
              selects={selects}
              collapsedCount={collapsedCount}
              widePopover={hasAdvancedFilters}
              labels={labels}
              onClear={showActive && selects.length > 0 ? clearAllFilters : undefined}
            >
              {sentenceBuilder}
            </CollapsedFilterPanel>
          ) : (
            selects.map((s) => (
              <SelectInput
                key={s.key}
                variant="filter"
                aria-label={s.label}
                value={s.value}
                disabled={s.disabled}
                onChange={(e) => s.onChange(e.target.value)}
                options={s.options}
                className={cx("md:w-auto md:min-w-36 md:max-w-60", trailing ? "max-md:min-w-0 max-md:flex-1" : "max-md:w-full")}
              />
            ))
          )}
          {trailing && <div className="ml-auto flex shrink-0 items-center gap-2">{trailing}</div>}
        </div>
      )}

      {(shortcuts || chipFilter || dateRangeControls) && (
        <div
          ref={secondaryRowRef}
          data-date-range-stacked={stackDateRange ? "true" : undefined}
          className={cx(
            "flex flex-col gap-2.5",
            !stackDateRange && "md:flex-row md:items-center md:justify-between md:gap-4",
          )}
        >
          {shortcuts ? (
            <div ref={leadingRef} className={cx("min-w-0 max-md:w-full", stackDateRange ? "w-full" : "md:flex-1")}>
              {shortcuts}
            </div>
          ) : (
            chipFilter && (
              <div ref={leadingRef} className={cx("min-w-0 max-md:w-full", stackDateRange ? "w-full" : "md:flex-1")}>
                <FilterChips
                  value={state.filters[chipFilter.name] ?? ""}
                  options={[["", t.filterAll], ...choicesOf(chipFilter).map((c): [string, string] => [c.value, c.label])]}
                  onChange={set(chipFilter.name)}
                  label={chipFilter.label}
                  className="min-w-0 w-full"
                />
              </div>
            )
          )}
          {dateRangeControls && (
            <div
              ref={dateRangeRef}
              className={cx(
                "flex flex-col gap-2.5 md:ml-auto md:flex-row md:flex-wrap md:items-center md:justify-end md:gap-2",
                stackDateRange ? "md:w-fit" : "md:shrink-0",
              )}
            >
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
