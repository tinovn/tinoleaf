// Embedded read-only table block (`CustomPageTableBlock`) on a `kind = "custom"` page:
// - Scoped local state (`page`, `per_page`, `q`, `sort`, `dir`, `filters`) per block instance so multiple
//   table blocks on the same page paginate, search, and filter independently without touching the page URL.
// - Row actions (`view` -> `/{path}/{resource}/{key}`, `edit` -> `/{path}/{resource}/{key}/edit`) open the
//   target resource's canonical view/edit routes.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Eye, Pencil, SlidersHorizontal } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  setPage,
  useTinoLink,
  type MenuItem,
} from "../../tino-ui";
import { EmptyStateActionButton } from "../../actions/link-action";
import type { RowsParams } from "../../api/client";
import { queryKeys, useApi } from "../../api/queries";
import { lowerFirst, useLocale, useText } from "../../i18n";
import { tableColumns } from "../../nodes/columns";
import { UnsupportedNode } from "../../nodes/unsupported-node";
import { isSafeLinkUrl, pageHref } from "../../router";
import type { CustomPageTableBlock, Page, Row, Table } from "../../schema";
import { ApiErrorView } from "../../states/api-error-view";
import { LazyOverlay } from "../../lazy/lazy-boundary";
import { listOverlaysLoader } from "../../lazy/loaders";
import { ListFilters } from "../list/list-filters";
import {
  buildSummaryTableFooter,
  hasSummaryColumns,
  summaryTableClassName,
} from "../list/selection-summary-bar";
import {
  defaultFilters,
  PER_PAGE,
  resetListFilters,
  serializeFilterQuery,
  type ListState,
} from "../list/use-list-params";
import { useTablePreferences } from "../list/use-table-preferences";

export interface CustomTableBlockProps {
  page: Page;
  pageId: string;
  block: CustomPageTableBlock;
}

const NOTHING: ReadonlySet<string> = new Set();

function initialBlockState(table: Table): ListState {
  const rawPerPage = table.per_page;
  const pageSize =
    rawPerPage && (PER_PAGE as readonly number[]).includes(rawPerPage) ? rawPerPage : 10;
  const sort = table.default_sort
    ? { key: table.default_sort.column, dir: table.default_sort.direction }
    : null;
  return {
    q: "",
    filters: defaultFilters(table),
    sort,
    page: 1,
    pageSize,
    cursor: null,
  };
}

function toBlockRowsParams(state: ListState): RowsParams {
  const params: RowsParams = {
    page: state.page,
    per_page: state.pageSize,
    sort: state.sort?.key,
    dir: state.sort?.dir,
    q: state.q.trim() || undefined,
    filter: state.filters,
  };
  const rules = serializeFilterQuery(state.rules);
  if (rules) params.rules = rules;
  return params;
}

export function CustomTableBlock({ page, pageId, block }: CustomTableBlockProps) {
  const t = useText();
  const locale = useLocale();
  const api = useApi();
  const { navigate } = useTinoLink();
  const { path, timezone } = page.panel;
  const lowerTitle = lowerFirst(block.title, locale);

  const [state, setState] = useState<ListState>(() => initialBlockState(block.table));
  const params = useMemo(() => toBlockRowsParams(state), [state]);

  const rows = useQuery({
    queryKey: queryKeys.customPageTableRows(pageId, block.id, params),
    queryFn: ({ signal }) => api.customPageTableRows(pageId, block.id, params, signal),
    placeholderData: keepPreviousData,
  });

  const lastPage = rows.isPlaceholderData ? undefined : rows.data?.last_page;
  const displayState: ListState =
    lastPage !== undefined && state.page > lastPage ? setPage(state, lastPage) : state;

  const prefs = useTablePreferences({
    panelId: page.panel.id,
    tableKey: `page--${pageId}--${block.id}`,
    table: block.table,
  });
  const [customizerOpen, setCustomizerOpen] = useState(false);

  const ctx = useMemo(() => ({ locale, timezone, text: t }), [locale, timezone, t]);
  const { columns, unknown } = useMemo(
    () => tableColumns(prefs.visibleSchemaColumns, ctx),
    [prefs.visibleSchemaColumns, ctx],
  );
  const hasSummaries = useMemo(
    () => hasSummaryColumns(prefs.visibleSchemaColumns),
    [prefs.visibleSchemaColumns],
  );
  const rowsKey = JSON.stringify(params);
  const [selection, setSelection] = useState(() => ({ rowsKey, keys: new Set<string>() }));
  const selected = selection.rowsKey === rowsKey ? selection.keys : NOTHING;

  const actionTypes = useMemo(
    () => new Set((block.table.actions ?? []).map((a) => a.type)),
    [block.table.actions],
  );
  const hasView = actionTypes.has("view");
  const hasEdit = actionTypes.has("edit");

  const viewHref = (row: Row) =>
    hasView && row._can.view ? pageHref(path, `${block.resource}/${row._key}`) : undefined;
  const editHref = (row: Row) =>
    !row._can.trashed && hasEdit && row._can.update
      ? pageHref(path, `${block.resource}/${row._key}/edit`)
      : undefined;
  const rowHref = (row: Row) => viewHref(row) ?? editHref(row);
  const primary = block.table.columns.find((c) => c.type !== "image")?.name ?? block.table.columns[0]?.name;
  const nameOf = useCallback(
    (row: Row) => String(primary && row[primary] !== undefined ? row[primary] : row._key),
    [primary],
  );

  const rowActions = (row: Row): MenuItem[] => {
    const items: MenuItem[] = [];
    const view = viewHref(row);
    if (view) {
      items.push({
        key: "view",
        label: t.view,
        icon: <Eye aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />,
        onSelect: () => navigate(view),
      });
    }
    const edit = editHref(row);
    if (edit) {
      items.push({
        key: "edit",
        label: t.edit,
        icon: <Pencil aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />,
        onSelect: () => navigate(edit),
      });
    }
    return items;
  };

  const hasSearch = displayState.q.trim() !== "";
  const hasFilterValues =
    Object.values(displayState.filters).some((v) => v !== "") ||
    Boolean(displayState.rules?.rules.length);
  const hasFilterBar =
    block.table.columns.some((c) => Boolean((c as { searchable?: boolean }).searchable)) ||
    (block.table.filters?.length ?? 0) > 0 ||
    (block.table.advanced_filters?.length ?? 0) > 0;

  const emptyTitle = block.table.empty_state?.title ?? t.listEmptyTitle(lowerTitle);
  const emptyText = block.table.empty_state?.description;
  const emptyAction =
    block.table.empty_state?.action &&
    !hasSearch &&
    !hasFilterValues &&
    isSafeLinkUrl(block.table.empty_state.action.url) ? (
      <EmptyStateActionButton action={block.table.empty_state.action} />
    ) : undefined;

  return (
    <Card title={block.title} sub={block.description} divider>
      {unknown.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {unknown.map((type, i) => (
            <UnsupportedNode key={`${type}-${i}`} type={type} where="column" />
          ))}
        </div>
      )}
      {(hasFilterBar || prefs.enabled) && (
        <div className="mb-3 flex flex-wrap items-start gap-2.5">
          {hasFilterBar && (
            <ListFilters
              resource={block.resource}
              label={block.title}
              locale={locale}
              timezone={timezone}
              table={block.table}
              state={displayState}
              setState={setState}
              className="min-w-0 flex-1 max-md:basis-full"
            />
          )}
          {prefs.enabled && (
            <Button
              kind="secondary"
              className="ml-auto shrink-0 max-md:w-full"
              icon={<SlidersHorizontal aria-hidden="true" className="size-4" strokeWidth={2} />}
              onClick={() => setCustomizerOpen(true)}
            >
              {t.tableCustomize}
            </Button>
          )}
        </div>
      )}
      <DataTable
        className={summaryTableClassName({
          hasBulk: false,
          hasSummaries,
          selectedCount: selected.size,
          embedded: true,
        })}
        mode="server"
        embedded
        mobile="cards"
        density={prefs.density}
        caption={block.title}
        columns={columns}
        rows={rows.data?.data ?? []}
        rowKey={(row) => row._key}
        rowHref={hasView || hasEdit ? rowHref : undefined}
        total={rows.data?.total ?? 0}
        pageSizes={PER_PAGE}
        noun={lowerTitle}
        state={displayState}
        onStateChange={setState}
        sortRequired={Boolean(block.table.default_sort)}
        loading={rows.isPending}
        filtered={hasSearch || hasFilterValues}
        onClearFilters={() => setState(resetListFilters(displayState, block.table))}
        error={
          rows.isError && rows.data === undefined ? (
            <ApiErrorView error={rows.error} onRetry={() => void rows.refetch()} />
          ) : undefined
        }
        empty={<EmptyState icon="doc" title={emptyTitle} text={emptyText} action={emptyAction} />}
        selection={
          hasSummaries
            ? {
                selected,
                onChange: (keys) => setSelection({ rowsKey, keys }),
              }
            : undefined
        }
        footer={buildSummaryTableFooter({
          columns: prefs.visibleSchemaColumns,
          summaries: rows.data?.summaries,
          total: rows.data?.total ?? 0,
          rows: rows.data?.data ?? [],
          selected,
          noun: lowerTitle,
          locale,
          text: t,
        })}
        rowActions={hasView || hasEdit ? rowActions : undefined}
        rowActionsLabel={(row) => t.rowActions(nameOf(row))}
      />
      {prefs.enabled && (
        <LazyOverlay
          open={customizerOpen}
          onClose={() => setCustomizerOpen(false)}
          kind="drawer"
          size="md"
          title={t.tableCustomize}
          sub={t.tableCustomizeSub}
          loader={listOverlaysLoader}
          render={({ TableCustomizerDrawer }) => (
            <TableCustomizerDrawer
              open={customizerOpen}
              onClose={() => setCustomizerOpen(false)}
              columns={prefs.orderedColumns}
              hiddenSet={prefs.hiddenSet}
              lockedSet={prefs.lockedSet}
              density={prefs.density}
              isCustomized={prefs.isCustomized}
              resetting={prefs.resetting}
              onDensityChange={prefs.setDensity}
              onToggleColumn={prefs.toggleColumn}
              onReorderColumn={prefs.reorderColumn}
              onReset={() => void prefs.reset()}
            />
          )}
        />
      )}
    </Card>
  );
}
