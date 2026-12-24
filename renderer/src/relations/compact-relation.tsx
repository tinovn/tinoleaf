// A relation of the view page as a short list in a card: tile, name, a second line, status, and the count beside the
// title (`RelationManager.compact`, schema/v1 1.23). View only: writing stays with the table of the edit page.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Button, Card, cx, FOCUS_RING, Skeleton, useTinoLink } from "../tino-ui";
import { useApi } from "../api/queries";
import { isDuoIconName } from "../actions/run-custom-action";
import { formatNumber } from "../format";
import { lowerFirst, useLocale, useText } from "../i18n";
import { toTableColumn, type CellContext } from "../nodes/columns";
import { cellValue, isEmpty } from "../nodes/columns/cell-props";
import { pageHref } from "../router";
import { isKnownColumn, type Column, type Page, type RelationManager, type Row } from "../schema";
import { ApiErrorView } from "../states/api-error-view";
import { relationQueryKeys } from "./relation-section";
import { initialTableState, toRowsParams } from "./relation-table";

/** Sizes the server gives; "more" moves to the next one. */
const SIZES = [10, 25, 50, 100] as const;

// The name's link covers the row; links and buttons of other cells stay above it.
export const ROW_LINK = "after:absolute after:inset-0";
const ABOVE_ROW_LINK = "[&_a]:relative [&_a]:z-1 [&_button]:relative [&_button]:z-1";

export function CompactRow({ row, columns, ctx, href }: { row: Row; columns: Column[]; ctx: CellContext; href?: string }) {
  const { Link } = useTinoLink();
  const [name, ...others] = columns;
  const lead = name && toTableColumn(name, ctx);
  const filled = others.filter((column) => column.type !== "image" && !isEmpty(cellValue(row, column.name)));
  const badges = filled.filter((column) => column.type === "badge");
  const details = filled.filter((column) => column.type !== "badge");
  const sub = lead?.sub?.(row);
  // A description takes the rest of the line and ends in an ellipsis; a note alone is as wide as its words.
  const described = name?.type === "text" && name.description && !isEmpty(cellValue(row, name.description));
  // A name that is already a link keeps its own address.
  const linked = href && name && !row._urls?.[name.name];
  return (
    <li className={cx("relative flex items-center gap-3 border-t border-line px-5 py-3 max-sm:px-4", linked && "hover:bg-panel-2")}>
      {lead?.lead?.(row)}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-ink">
          {linked ? (
            <Link href={href} className={cx("rounded-sm", ROW_LINK, FOCUS_RING)}>
              {lead!.cell(row)}
            </Link>
          ) : (
            lead?.cell(row)
          )}
        </div>
        {(sub || details.length > 0) && (
          <div className={cx("mt-px flex flex-wrap items-baseline gap-x-3 text-[12.5px] text-ink-3", ABOVE_ROW_LINK)}>
            {sub && <div className={cx(described && "min-w-24 flex-1")}>{sub}</div>}
            {details.map((column) => (
              <span key={column.name} className="min-w-0 max-w-full truncate">
                <span className="sr-only">{column.label}: </span>
                {toTableColumn(column, ctx).cell(row)}
              </span>
            ))}
          </div>
        )}
      </div>
      {badges.map((column) => (
        <span key={column.name} className="shrink-0">
          {toTableColumn(column, ctx).cell(row)}
        </span>
      ))}
    </li>
  );
}

export function CompactRelation({ page, relation, hideEmpty }: { page: Page; relation: RelationManager; hideEmpty?: boolean }) {
  const t = useText();
  const locale = useLocale();
  const api = useApi();
  const { path, timezone } = page.panel;
  const parent = page.page.resource!.slug;
  const key = page.page.record_key!;
  const [size, setSize] = useState<number>(SIZES[0]);
  const params = useMemo(() => toRowsParams({ ...initialTableState(relation), pageSize: size }), [relation, size]);
  const rows = useQuery({
    queryKey: relationQueryKeys.rows(parent, key, relation.name, params),
    queryFn: ({ signal }) => api.relationRows(parent, key, relation.name, params, signal),
    placeholderData: keepPreviousData,
  });
  const ctx = useMemo(() => ({ locale, timezone, text: t }), [locale, timezone, t]);
  const columns = relation.table.columns.filter(isKnownColumn);
  const opens = (relation.table.actions ?? []).some((action) => action.type === "view");

  const data = rows.data?.data ?? [];
  const total = rows.data?.total ?? 0;
  if (hideEmpty && rows.data && total === 0) return null;
  const next = SIZES.find((option) => option > size);
  const rest = total - data.length;

  return (
    <Card
      flush
      icon={isDuoIconName(relation.icon) ? relation.icon : undefined}
      title={
        <>
          {relation.title}{" "}
          {rows.data && (
            <span className="ml-2 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-panel-3 px-1.5 text-[11px] leading-none font-semibold text-ink-3 tabular-nums">
              {formatNumber(total, locale)}
            </span>
          )}
        </>
      }
    >
      {rows.isPending ? (
        <div role="status" aria-label={t.loading} className="space-y-3 border-t border-line px-5 py-4 max-sm:px-4">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-4/5" />
        </div>
      ) : rows.data === undefined ? (
        <div className="border-t border-line px-5 py-4 max-sm:px-4">
          <ApiErrorView error={rows.error} onRetry={() => void rows.refetch()} />
        </div>
      ) : total === 0 ? (
        <p className="border-t border-line px-5 py-4 text-sm text-ink-3 max-sm:px-4">
          {relation.table.empty_state?.title ?? t.relationEmptyTitle(lowerFirst(relation.resource.label, locale))}
        </p>
      ) : (
        <ul>
          {data.map((row) => (
            <CompactRow
              key={row._key}
              row={row}
              columns={columns}
              ctx={ctx}
              href={opens && row._can.view ? pageHref(path, `${relation.resource.slug}/${row._key}`) : undefined}
            />
          ))}
        </ul>
      )}
      {rest > 0 && (
        <div className="border-t border-line px-5 py-2 text-[13px] text-ink-3 max-sm:px-4">
          {next ? (
            <Button kind="ghost" size="sm" disabled={rows.isFetching} onClick={() => setSize(next)}>
              {t.relationMore(formatNumber(rest, locale))}
            </Button>
          ) : (
            t.relationRest(formatNumber(rest, locale))
          )}
        </div>
      )}
    </Card>
  );
}
