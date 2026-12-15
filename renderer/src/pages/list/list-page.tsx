// List page of a resource (docs/quy-cach-bang.md of tino-ui): PageHeader with "Tạo …", filter row, DataTable in
// server mode on `_rows/{resource}`. Search, filters, sort and page live on the URL (use-list-params.ts).
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Button,
  DataTable,
  EmptyState,
  PageHeader,
  setPage,
  useTinoLink,
  type MenuItem,
} from "../../tino-ui";
import { ConfirmDelete, type DeleteTarget } from "../../actions/confirm-delete";
import { redirectHref } from "../../actions/run-bulk-delete";
import { queryKeys, useApi } from "../../api/queries";
import { lowerFirst, useLocale, useText } from "../../i18n";
import { formatNumber } from "../../format";
import { tableColumns } from "../../nodes/columns";
import { UnsupportedNode } from "../../nodes/unsupported-node";
import { pageHref, useRouter } from "../../router";
import type { Page, Row, Table } from "../../schema";
import { ApiErrorView } from "../../states/api-error-view";
import { ListFilters } from "./list-filters";
import { PER_PAGE, toRowsParams, useListParams } from "./use-list-params";

const NOTHING: ReadonlySet<string> = new Set();

export function ListPage({ page, table }: { page: Page; table: Table }) {
  const t = useText();
  const api = useApi();
  const { navigate } = useTinoLink();
  const router = useRouter();
  const locale = useLocale();
  const { timezone, path } = page.panel;
  const resource = page.page.resource ?? { slug: "", label: page.page.title, singular_label: page.page.title };
  const can = page.page.can;

  const ctx = useMemo(() => ({ locale, timezone, text: t }), [locale, timezone, t]);
  const { columns, unknown } = useMemo(() => tableColumns(table.columns, ctx), [table.columns, ctx]);
  const [state, setState] = useListParams(table);
  const params = toRowsParams(state);
  const rows = useQuery({
    queryKey: queryKeys.rows(resource.slug, params),
    queryFn: ({ signal }) => api.rows(resource.slug, params, signal),
    placeholderData: keepPreviousData,
  });

  // After deleting the last rows of the last page the server answers an empty page: go to the new last page.
  // Not from placeholder data: that belongs to the previous query (another filter, another page count).
  const lastPage = rows.isPlaceholderData ? undefined : rows.data?.last_page;
  useEffect(() => {
    if (lastPage && state.page > lastPage) setState(setPage(state, lastPage));
  }, [lastPage, state, setState]);

  const bulkDelete = can.delete && (table.bulk_actions ?? []).some((a) => a.type === "bulk_delete");
  // Selected keys belong to the rows on screen: another page, sort or filter starts with nothing selected.
  const rowsKey = JSON.stringify(params);
  const [selection, setSelection] = useState(() => ({ rowsKey, keys: new Set<string>() }));
  const selected = selection.rowsKey === rowsKey ? selection.keys : NOTHING;

  const actions = new Set((table.actions ?? []).map((a) => a.type));
  const viewHref = (row: Row) =>
    actions.has("view") && row._can.view ? pageHref(path, `${resource.slug}/${row._key}`) : undefined;
  const editHref = (row: Row) =>
    actions.has("edit") && row._can.update ? pageHref(path, `${resource.slug}/${row._key}/edit`) : undefined;
  const rowHref = (row: Row) => viewHref(row) ?? editHref(row);
  const primary = table.columns[0]?.name;
  const nameOf = (row: Row) => String(primary && row[primary] !== undefined ? row[primary] : row._key);
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const rowActions = (row: Row): MenuItem[] => {
    const items: MenuItem[] = [];
    const view = viewHref(row);
    if (view) items.push({ key: "view", label: t.view, onSelect: () => navigate(view) });
    const edit = editHref(row);
    if (edit) items.push({ key: "edit", label: t.edit, onSelect: () => navigate(edit) });
    if (actions.has("delete") && can.delete && row._can.delete) {
      items.push({
        key: "delete",
        label: t.delete,
        tone: "danger",
        onSelect: () => setDeleting({ kind: "one", key: row._key, name: nameOf(row) }),
      });
    }
    return items;
  };
  const bulkActions = (
    <Button
      kind="danger"
      size="sm"
      icon={<Trash2 aria-hidden="true" className="size-4" strokeWidth={2} />}
      onClick={() => setDeleting({ kind: "many", keys: [...selected] })}
    >
      {t.deleteSelected}
    </Button>
  );

  const label = lowerFirst(resource.label, locale);
  // Sub-title: how many records there are; while searching or filtering the table footer gives the count instead.
  const filtering = state.q.trim() !== "" || Object.keys(state.filters).length > 0;
  const sub = rows.data && !filtering ? t.listTotal(formatNumber(rows.data.total, locale), label) : undefined;
  const icon = page.navigation.flatMap((g) => g.items).find((i) => i.page === resource.slug)?.icon;
  const createButton = can.create ? (
    <Button
      icon={<Plus aria-hidden="true" className="size-[18px]" strokeWidth={2.2} />}
      onClick={() => navigate(pageHref(path, `${resource.slug}/create`))}
    >
      {t.listCreate(resource.singular_label)}
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader title={page.page.title} sub={sub} actions={createButton} />
      <div className="space-y-3">
        {unknown.map((type) => (
          <UnsupportedNode key={type} type={type} where="column" />
        ))}
        <ListFilters
          resource={resource.slug}
          label={resource.label}
          locale={locale}
          table={table}
          state={state}
          setState={setState}
        />
        <DataTable
          caption={t.listCaption(label)}
          noun={resource.singular_label}
          mode="server"
          mobile="cards"
          columns={columns}
          rows={rows.data?.data ?? []}
          rowKey={(row) => row._key}
          state={state}
          onStateChange={setState}
          total={rows.data?.total ?? 0}
          pageSizes={PER_PAGE}
          sortRequired={Boolean(table.default_sort)}
          loading={rows.isPending}
          error={rows.isError ? <ApiErrorView error={rows.error} onRetry={() => void rows.refetch()} /> : undefined}
          empty={
            <EmptyState
              icon={icon ?? "inbox"}
              title={table.empty_state?.title ?? t.listEmptyTitle(label)}
              text={table.empty_state?.description}
              action={createButton}
            />
          }
          selection={
            bulkDelete ? { selected, onChange: (keys) => setSelection({ rowsKey, keys }), bulkActions } : undefined
          }
          rowHref={rowHref}
          rowActions={actions.has("view") || actions.has("edit") || actions.has("delete") ? rowActions : undefined}
          rowActionsLabel={(row) => t.rowActions(nameOf(row))}
        />
      </div>
      <ConfirmDelete
        resource={resource.slug}
        singular={resource.singular_label}
        locale={locale}
        target={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(result) => {
          setSelection({ rowsKey, keys: new Set() });
          const href = redirectHref(path, result?.redirect);
          if (href) router.navigate(href);
        }}
      />
    </>
  );
}
