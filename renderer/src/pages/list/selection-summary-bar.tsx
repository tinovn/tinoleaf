// Excel-style selection summary bar rendered in DataTable's footer right above Pagination (`schema/v1` 1.17):
// - Unselected (`selected.size === 0`): displays server-computed `Rows.summaries` across the entire filtered query.
// - Selected (`selected.size > 0`): switches immediately on the client (zero network calls) to `sum` / `avg` / `min` / `max`
//   across the ticked rows on screen, skipping `null` cells in denominators.
// - Uses phrasing elements only (`<span>`, `<strong>`, `<button>`) so it nests validly inside `DataTable` `<tfoot>` `<span>`.
import { Fragment, useState } from "react";
import { formatMoney, formatNumber } from "../../format";
import type { Text } from "../../i18n/vi";
import {
  isKnownColumn,
  type Column,
  type ColumnSummaryValue,
  type Locale,
  type MoneyColumn,
  type NumberColumn,
  type Row,
  type SummaryKind,
  type UnknownNode,
} from "../../schema";
import type { DataTableProps } from "../../tino-ui";

export type SummaryColumnSpec = (NumberColumn | MoneyColumn) & {
  summaries: readonly SummaryKind[];
};

export function isSummaryColumn(column: Column | UnknownNode): column is SummaryColumnSpec {
  return (
    isKnownColumn(column) &&
    (column.type === "number" || column.type === "money") &&
    Array.isArray(column.summaries) &&
    column.summaries.length > 0
  );
}

export function hasSummaryColumns(columns: readonly (Column | UnknownNode)[]): boolean {
  return columns.some(isSummaryColumn);
}

function formatSummaryMetric(column: SummaryColumnSpec, value: number, locale: Locale): string {
  if (column.type === "money") {
    return formatMoney(value, column.currency, locale, column.decimals ?? 0);
  }
  const formatted = formatNumber(value, locale, column.decimals);
  return column.suffix ? `${formatted}\u00a0${column.suffix}` : formatted;
}

function metricLabel(kind: SummaryKind, text: Text): string {
  switch (kind) {
    case "sum":
      return text.summarySum;
    case "avg":
      return text.summaryAvg;
    case "min":
      return text.summaryMin;
    case "max":
      return text.summaryMax;
  }
}

export function computeClientColumnSummary(
  rows: readonly Row[],
  columnName: string,
  kinds: readonly SummaryKind[],
): ColumnSummaryValue | null {
  const values: number[] = [];
  for (const row of rows) {
    const raw = row[columnName];
    if (typeof raw === "number" && Number.isFinite(raw)) {
      values.push(raw);
    }
  }
  if (values.length === 0) return null;

  let sum = 0;
  let min = values[0]!;
  let max = values[0]!;
  for (const val of values) {
    sum += val;
    if (val < min) min = val;
    if (val > max) max = val;
  }

  const out: ColumnSummaryValue = {};
  for (const kind of kinds) {
    if (kind === "sum") out.sum = sum;
    else if (kind === "avg") out.avg = sum / values.length;
    else if (kind === "min") out.min = min;
    else if (kind === "max") out.max = max;
  }
  return out;
}

interface SummaryMetricView {
  kind: SummaryKind;
  label: string;
  value: string;
}

interface SummaryColumnGroupView {
  name: string;
  label: string;
  metrics: SummaryMetricView[];
}

export interface SelectionSummaryBarProps {
  columns: readonly (Column | UnknownNode)[];
  summaries?: Record<string, ColumnSummaryValue>;
  total: number;
  rows: readonly Row[];
  selected: ReadonlySet<string>;
  noun: string;
  locale: Locale;
  text: Text;
}

function resolveSummaryGroups({
  columns,
  summaries,
  rows,
  selectedRows,
  locale,
  text,
}: {
  columns: readonly (Column | UnknownNode)[];
  summaries?: Record<string, ColumnSummaryValue>;
  rows: readonly Row[];
  selectedRows: readonly Row[];
  locale: Locale;
  text: Text;
}): SummaryColumnGroupView[] {
  const summaryCols = columns.filter(isSummaryColumn);
  if (summaryCols.length === 0) return [];

  const isSelected = selectedRows.length > 0;
  const groups: SummaryColumnGroupView[] = [];

  for (const col of summaryCols) {
    const bag = isSelected
      ? computeClientColumnSummary(selectedRows, col.name, col.summaries)
      : summaries?.[col.name];

    const metrics: SummaryMetricView[] = [];
    for (const kind of col.summaries) {
      const raw = bag?.[kind];
      if (typeof raw === "number" && Number.isFinite(raw)) {
        metrics.push({
          kind,
          label: metricLabel(kind, text),
          value: formatSummaryMetric(col, raw, locale),
        });
      } else if (isSelected && rows.length > 0) {
        metrics.push({
          kind,
          label: metricLabel(kind, text),
          value: "\u2014",
        });
      }
    }

    if (metrics.length > 0) {
      groups.push({ name: col.name, label: col.label, metrics });
    }
  }

  return groups;
}

export function SelectionSummaryBar({
  columns,
  summaries,
  total,
  rows,
  selected,
  noun,
  locale,
  text,
}: SelectionSummaryBarProps) {
  const selectedRows = selected.size > 0 ? rows.filter((row) => selected.has(row._key)) : [];
  const hasSelected = selectedRows.length > 0;
  const selectionKey = selectedRows.map((row) => row._key).join("\0");
  const [peekState, setPeekState] = useState<{ key: string; all: boolean }>({ key: selectionKey, all: false });
  if (peekState.key !== selectionKey) {
    setPeekState({ key: selectionKey, all: false });
  }

  if (total <= 0) return null;

  const allGroups = resolveSummaryGroups({ columns, summaries, rows, selectedRows: [], locale, text });
  const canPeekAll = hasSelected && allGroups.length > 0;
  const peekingAll = canPeekAll && peekState.key === selectionKey && peekState.all;
  const showingSelected = hasSelected && !peekingAll;
  const groups = showingSelected
    ? resolveSummaryGroups({ columns, summaries, rows, selectedRows, locale, text })
    : allGroups;
  if (groups.length === 0) return null;
  const showColumnHeading = (group: SummaryColumnGroupView) => {
    if (groups.length > 1) return true;
    const normalized = group.label.trim().toLowerCase();
    return !group.metrics.some((m) => m.label.trim().toLowerCase() === normalized);
  };

  return (
    <span
      data-testid="selection-summary-bar"
      data-summary-mode={showingSelected ? "selected" : "all"}
      aria-live="polite"
      aria-atomic="true"
      className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[13px] leading-5"
    >
      <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
        {showingSelected ? (
          <>
            <strong className="font-semibold text-brand-ink tabular-nums">
              {text.summarySelectedLead(formatNumber(selectedRows.length, locale))}
            </strong>
            {canPeekAll && (
              <button
                type="button"
                onClick={() => setPeekState({ key: selectionKey, all: true })}
                className="rounded-md text-xs font-semibold text-brand-ink underline-offset-2 hover:text-ink hover:underline"
              >
                {text.summaryShowAll}
              </button>
            )}
          </>
        ) : (
          <>
            <span className="font-medium text-ink-2 tabular-nums">
              {text.summaryFilteredLead(formatNumber(total, locale), noun)}
            </span>
            {hasSelected && (
              <button
                type="button"
                onClick={() => setPeekState({ key: selectionKey, all: false })}
                className="rounded-md text-xs font-semibold text-brand-ink underline-offset-2 hover:text-ink hover:underline"
              >
                {text.summaryShowSelected}
              </button>
            )}
          </>
        )}
      </span>
      <span className="inline-flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        {groups.map((group, groupIdx) => (
          <Fragment key={group.name}>
            {groupIdx > 0 && <span aria-hidden="true" className="h-3.5 w-px bg-line-2 max-sm:hidden" />}
            <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              {showColumnHeading(group) && <span className="font-semibold text-ink">{group.label}:</span>}
              {group.metrics.map((metric, metricIdx) => (
                <Fragment key={metric.kind}>
                  {metricIdx > 0 && (
                    <span aria-hidden="true" className="text-ink-3">
                      {"\u00b7"}
                    </span>
                  )}
                  <span className="inline-flex items-baseline gap-1">
                    <span className="text-ink-2">{metric.label}</span>
                    <strong className="font-semibold whitespace-nowrap text-ink tabular-nums">
                      {metric.value}
                    </strong>
                  </span>
                </Fragment>
              ))}
            </span>
          </Fragment>
        ))}
      </span>
    </span>
  );
}

export function buildSummaryTableFooter(props: SelectionSummaryBarProps): DataTableProps<Row>["footer"] {
  if (props.total <= 0) return undefined;
  const selectedRows = props.selected.size > 0 ? props.rows.filter((row) => props.selected.has(row._key)) : [];
  const groups = resolveSummaryGroups({
    columns: props.columns,
    summaries: props.summaries,
    rows: props.rows,
    selectedRows,
    locale: props.locale,
    text: props.text,
  });
  if (groups.length === 0) return undefined;
  return [{ label: <SelectionSummaryBar {...props} />, value: null }];
}

export function summaryTableClassName({
  baseClassName,
  hasBulk,
  hasSummaries,
  selectedCount,
  embedded = false,
}: {
  baseClassName?: string;
  hasBulk: boolean;
  hasSummaries: boolean;
  selectedCount: number;
  embedded?: boolean;
}): string | undefined {
  const parts: string[] = [];
  if (baseClassName) parts.push(baseClassName);
  if (!hasBulk && hasSummaries) {
    parts.push("[&>[role=region]]:hidden [&_thead>tr]:border-t-0");
  }
  if (hasSummaries) {
    parts.push(
      "[&_tfoot_td>div>span:first-child]:min-w-0 [&_tfoot_td>div>span:first-child]:flex-1 [&_tfoot_td>div>span:last-child]:hidden",
    );
    if (selectedCount > 0) {
      parts.push("[&_tfoot>tr:has([data-summary-mode='selected'])]:bg-brand-50");
      if (!embedded) {
        parts.push("[&_tfoot>tr:has([data-summary-mode='all'])]:bg-panel-2");
      }
    } else if (!embedded) {
      parts.push("[&_tfoot>tr]:bg-panel-2");
    }
  }
  return parts.length > 0 ? parts.join(" ") : undefined;
}
