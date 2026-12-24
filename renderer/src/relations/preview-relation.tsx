// The first rows of a relation tab in the overview of a record page (`RelationManager.preview`, schema/v1 1.23): a table
// without a visible header, the count beside the title, and a button that opens the tab. It asks for the first page of
// the tab's own table, so opening the tab shows those rows without loading them again.
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useEffect, useMemo } from "react";
import { Card, cx, FOCUS_RING, Skeleton, useTinoLink } from "../tino-ui";
import { isDuoIconName } from "../actions/run-custom-action";
import { useApi } from "../api/queries";
import { formatNumber } from "../format";
import { lowerFirst, useLocale, useText } from "../i18n";
import { tableColumns } from "../nodes/columns";
import { pageHref } from "../router";
import { isKnownColumn, type Page, type RelationManager, type Row } from "../schema";
import { ApiErrorView } from "../states/api-error-view";
import { useWideScreen } from "../use-wide-screen";
import { CompactRow, ROW_LINK } from "./compact-relation";
import { relationQueryKeys } from "./relation-section";
import { initialTableState, toRowsParams } from "./relation-table";

export function PreviewRelation({
  page,
  relation,
  hideEmpty,
  onTotal,
  onOpen,
}: {
  page: Page;
  relation: RelationManager;
  hideEmpty?: boolean;
  onTotal: (name: string, total: number) => void;
  onOpen: (name: string) => void;
}) {
  const t = useText();
  const locale = useLocale();
  const api = useApi();
  const wide = useWideScreen();
  const { Link } = useTinoLink();
  const { path, timezone } = page.panel;
  const parent = page.page.resource!.slug;
  const key = page.page.record_key!;
  const params = useMemo(() => toRowsParams(initialTableState(relation)), [relation]);
  const rows = useQuery({
    queryKey: relationQueryKeys.rows(parent, key, relation.name, params),
    queryFn: ({ signal }) => api.relationRows(parent, key, relation.name, params, signal),
  });
  const total = rows.data?.total;
  useEffect(() => {
    if (total !== undefined) onTotal(relation.name, total);
  }, [onTotal, relation.name, total]);

  const ctx = useMemo(() => ({ locale, timezone, text: t }), [locale, timezone, t]);
  const known = relation.table.columns.filter(isKnownColumn);
  const { columns } = useMemo(() => tableColumns(relation.table.columns, ctx), [relation.table.columns, ctx]);
  if (hideEmpty && total === 0) return null;

  const { resource } = relation;
  // Vietnamese counts take the name of one record ("23 hoá đơn"), English the plural.
  const noun = lowerFirst(locale === "vi" || total === 1 ? resource.singular_label : resource.label, locale);
  const shown = rows.data?.data.slice(0, relation.preview) ?? [];
  const opens = (relation.table.actions ?? []).some((action) => action.type === "view");
  const hrefOf = (row: Row) => (opens && row._can.view ? pageHref(path, `${resource.slug}/${row._key}`) : undefined);

  return (
    <Card
      flush
      icon={isDuoIconName(relation.icon) ? relation.icon : undefined}
      title={
        <>
          {relation.title}
          {Boolean(total) && (
            <span className="ml-2.5 text-[13.5px] font-normal text-ink-3">{t.listTotal(formatNumber(total!, locale), noun)}</span>
          )}
        </>
      }
      actions={
        total ? (
          <button
            type="button"
            aria-label={`${t.widgetAll}: ${relation.title}`}
            onClick={() => onOpen(relation.name)}
            className={cx(
              "inline-flex cursor-pointer items-center gap-0.5 rounded-sm text-[13.5px] font-semibold whitespace-nowrap text-brand-ink hover:text-ink",
              FOCUS_RING,
            )}
          >
            {t.widgetAll}
            <ChevronRight aria-hidden="true" className="size-4" strokeWidth={2} />
          </button>
        ) : undefined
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
          {relation.table.empty_state?.title ?? t.relationEmptyTitle(lowerFirst(resource.label, locale))}
        </p>
      ) : !wide ? (
        <ul>
          {shown.map((row) => (
            <CompactRow key={row._key} row={row} columns={known} ctx={ctx} href={hrefOf(row)} />
          ))}
        </ul>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-ink">
            <caption className="sr-only">{relation.title}</caption>
            <thead className="sr-only">
              <tr>
                {columns.map((column) => (
                  <th key={column.key} scope="col" className={cx(column.hideBelow && "max-2xl:hidden")}>
                    {column.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const href = hrefOf(row);
                return (
                  <tr key={row._key} className={cx("relative border-t border-line", href && "hover:bg-panel-2")}>
                    {columns.map((column, at) => {
                      const sub = column.sub?.(row);
                      const text = column.cell(row);
                      const last = at > 0 && at === columns.length - 1;
                      return (
                        <td
                          key={column.key}
                          className={cx(
                            "px-3 py-3.5 whitespace-nowrap first:pl-5 last:pr-5",
                            (column.numeric || last) && "text-right",
                            column.numeric && "font-semibold tabular-nums",
                            // Half a page wide: columns that may go on small screens go here already.
                            column.hideBelow && "max-2xl:hidden",
                            at > 0 && "[&_a]:relative [&_a]:z-1 [&_button]:relative [&_button]:z-1",
                          )}
                        >
                          <div className={cx(column.lead && "flex items-center gap-3")}>
                            {column.lead?.(row)}
                            <div className="min-w-0">
                              {/* The first cell may hold a link of its own, which keeps its address. */}
                              {at === 0 && href && !row._urls?.[column.key] ? (
                                <Link href={href} className={cx("rounded-sm", ROW_LINK, FOCUS_RING)}>
                                  {text}
                                </Link>
                              ) : (
                                text
                              )}
                              {sub && <div className="mt-px text-[12.5px] text-ink-3">{sub}</div>}
                            </div>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
