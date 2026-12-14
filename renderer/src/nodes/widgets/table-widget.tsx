// Table widget (design: showcase tinoleaf overview, "Đơn mới nhất"): the rows of `_widgets/{id}` in a client-mode
// DataTable on one page, "View all" to the resource list, a row opens its edit page when the user may update it.
// Loading, error and empty states stay inside the table card; a failure leaves the other widgets alone.
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { CardLink, DataTable, EmptyState } from "../../tino-ui";
import { queryKeys, useApi } from "../../api/queries";
import { pageHref } from "../../router";
import type { Row, TableWidget as TableNode, TableWidgetData } from "../../schema";
import { tableColumns } from "../columns";
import { UnsupportedNode } from "../unsupported-node";
import { leavingPage, WidgetError } from "./stats-widget";
import type { WidgetContext } from "./widget-props";

const NO_ROWS: readonly Row[] = [];

export function TableWidget({ widget, ctx }: { widget: TableNode; ctx: WidgetContext }) {
  const api = useApi();
  const query = useQuery({ queryKey: queryKeys.widget(widget.id), queryFn: () => api.widget(widget.id) });
  const { locale, timezone, text, base } = ctx;
  const { columns, unknown } = useMemo(
    () => tableColumns(widget.columns, { locale, timezone, text }),
    [widget.columns, locale, timezone, text],
  );
  const data = (query.data as Partial<TableWidgetData> | null | undefined)?.data;
  // An answer without a `data` list is a broken answer: shown as a failed widget.
  const failed = query.isError || (query.isSuccess && !Array.isArray(data));
  if (failed && leavingPage(query.error)) return null;

  const rows = Array.isArray(data) ? data : NO_ROWS;
  const title = widget.title ?? widget.resource;
  // Every row on one page, so no pager controls. DataTable reads its page size once, so a new row count starts a
  // new table.
  const pageSize = Math.max(rows.length, 1);
  return (
    <div aria-busy={query.isPending || undefined} className="space-y-3">
      {unknown.map((type) => (
        <UnsupportedNode key={type} type={type} where="column" />
      ))}
      <DataTable
        key={pageSize}
        caption={title}
        title={title}
        actions={<CardLink href={pageHref(base, widget.resource)}>{text.widgetAll}</CardLink>}
        mode="client"
        mobile="cards"
        columns={columns}
        rows={rows}
        rowKey={(row) => row._key}
        rowHref={(row) => (row._can.update ? pageHref(base, `${widget.resource}/${row._key}/edit`) : undefined)}
        pageSizes={[pageSize]}
        defaultState={{ pageSize }}
        loading={query.isPending}
        error={failed ? <WidgetError error={query.error} text={text} onRetry={() => void query.refetch()} /> : undefined}
        empty={<EmptyState title={text.widgetEmpty} />}
      />
    </div>
  );
}
