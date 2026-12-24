// Embedded server-mode DataTable for one RelationManager inside a Card.
// Matches DS patterns `chi-tiet/index.tsx` + `danh-sach/index.tsx`:
// - Card header with title and right action button ("Tạo <con>" for has_many, "Thêm <con>" for belongs_to_many)
// - Local IME-safe search, pagination 10/25/50, 4 states (loading, empty, error, data)
// - Create/Edit/Attach modals and confirmed single/bulk delete or detach without touching parent form state.
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Link2, Pencil, Plus, Trash2, Unlink } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  setPage,
  useToast,
  type MenuItem,
} from "../tino-ui";
import { buildRowLinkMenuItem, EmptyStateActionButton } from "../actions/link-action";
import { BULK_MAX } from "../actions/run-bulk-delete";
import { isCustomAction, isDuoIconName } from "../actions/run-custom-action";
import { isApiError } from "../api/errors";
import type { RowsParams } from "../api/client";
import { useApi } from "../api/queries";
import { formatNumber } from "../format";
import { lowerFirst, retryAfterText, useLocale, useText } from "../i18n";
import { tableColumns, tableRowClassName } from "../nodes/columns";
import { useColumnsForWidth } from "../nodes/columns/columns-for-width";
import { UnsupportedNode } from "../nodes/unsupported-node";
import { useNotify } from "../notify/notify";
import { ReorderLiveRegion } from "../reorder/drag-handle";
import {
  getTableReorderStatus,
  REORDER_TABLE_WRAPPER_CLASS,
  ReorderBlockedHint,
  useTableReorder,
} from "../reorder/use-table-reorder";
import { ListFilters } from "../pages/list/list-filters";
import {
  buildSummaryTableFooter,
  hasSummaryColumns,
  summaryTableClassName,
} from "../pages/list/selection-summary-bar";
import { defaultFilters, resetListFilters, serializeFilterQuery, type ListState } from "../pages/list/use-list-params";
import { isSafeLinkUrl, pageHref, useRouter } from "../router";
import { isKnownColumn, type Page, type RelationManager, type Row } from "../schema";
import { ApiErrorView } from "../states/api-error-view";
import { AttachDialog } from "./attach-dialog";
import { RelationFormDialog, type RelationFormMode } from "./relation-form-dialog";
import { relationQueryKeys } from "./relation-section";

export const RELATION_PAGE_SIZES = [10, 25, 50] as const;
const NOTHING: ReadonlySet<string> = new Set();

export interface RelationTableProps {
  page: Page;
  parentResource: string;
  parentKey: string;
  relation: RelationManager;
  onTotalLoaded?: (relationName: string, total: number) => void;
  /** The page already asked for the first rows (`RelationManager.preview`): show those instead of asking again. */
  previewed?: boolean;
}

type ConfirmTarget =
  | { kind: "delete-one"; key: string; name: string }
  | { kind: "detach-one"; key: string; name: string }
  | { kind: "detach-many"; keys: string[] };

export function initialTableState(relation: RelationManager): ListState {
  const rawPerPage = relation.table.per_page;
  const pageSize =
    rawPerPage && (RELATION_PAGE_SIZES as readonly number[]).includes(rawPerPage) ? rawPerPage : 10;
  const sort = relation.table.default_sort
    ? { key: relation.table.default_sort.column, dir: relation.table.default_sort.direction }
    : null;
  return { q: "", filters: defaultFilters(relation.table), sort, page: 1, pageSize, cursor: null };
}

export function toRowsParams(state: ListState): RowsParams {
  const params: RowsParams = {
    page: state.page,
    per_page: state.pageSize,
    sort: state.sort?.key,
    dir: state.sort?.dir,
    q: state.q.trim() || undefined,
    filter: state.filters,
  };
  if (state.trashed === "with" || state.trashed === "only") {
    params.trashed = state.trashed;
  }
  const rules = serializeFilterQuery(state.rules);
  if (rules) {
    params.rules = rules;
  }
  return params;
}

function rowDisplayName(row: Row, firstColName?: string): string {
  if (row._title) return row._title;
  const val = firstColName ? row[firstColName] : undefined;
  if (val !== null && val !== undefined && String(val).trim() !== "") return String(val);
  return `#${row._key}`;
}

export function RelationTable({
  page,
  parentResource,
  parentKey,
  relation,
  onTotalLoaded,
  previewed = false,
}: RelationTableProps) {
  const t = useText();
  const locale = useLocale();
  const api = useApi();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const toast = useToast();
  const router = useRouter();
  const { path, timezone } = page.panel;
  const singular = lowerFirst(relation.resource.singular_label, locale);
  const pluralLower = lowerFirst(relation.resource.label, locale);

  const [state, setState] = useState<ListState>(() => initialTableState(relation));
  const [clampedLastPage, setClampedLastPage] = useState<number | undefined>(undefined);
  const effectiveState = useMemo<ListState>(
    () =>
      clampedLastPage !== undefined && state.page > clampedLastPage
        ? { ...setPage(state, clampedLastPage), trashed: state.trashed }
        : state,
    [clampedLastPage, state],
  );
  const params = useMemo(() => toRowsParams(effectiveState), [effectiveState]);
  const hasSearch = effectiveState.q.trim() !== "";
  const atDefaultFilters = useMemo(() => {
    const defaults = defaultFilters(relation.table);
    const keys = new Set([...Object.keys(defaults), ...Object.keys(effectiveState.filters)]);
    for (const key of keys) {
      if ((effectiveState.filters[key] ?? "") !== (defaults[key] ?? "")) return false;
    }
    return !effectiveState.trashed && !effectiveState.rules?.rules.length;
  }, [effectiveState.filters, effectiveState.trashed, effectiveState.rules, relation.table]);

  const rows = useQuery({
    queryKey: relationQueryKeys.rows(parentResource, parentKey, relation.name, params),
    queryFn: ({ signal }) => api.relationRows(parentResource, parentKey, relation.name, params, signal),
    placeholderData: keepPreviousData,
    // `refresh()` or a write may have come in between: rows marked as out of date are loaded again.
    refetchOnMount: (query) => !previewed || query.state.isInvalidated,
  });

  // Report unfiltered total up to PageTabs counter pill once loaded.
  const loadedTotal = rows.isPlaceholderData ? undefined : rows.data?.total;
  useEffect(() => {
    if (loadedTotal !== undefined && !hasSearch && atDefaultFilters) {
      onTotalLoaded?.(relation.name, loadedTotal);
    }
  }, [loadedTotal, hasSearch, atDefaultFilters, onTotalLoaded, relation.name]);

  const lastPage = rows.isPlaceholderData ? undefined : rows.data?.last_page;
  const displayState: ListState =
    lastPage !== undefined && effectiveState.page > lastPage
      ? { ...setPage(effectiveState, lastPage), trashed: effectiveState.trashed }
      : effectiveState;
  const handleStateChange = (next: ListState) => {
    setClampedLastPage(undefined);
    setState(next);
  };

  const ctx = useMemo(() => ({ locale, timezone, text: t }), [locale, timezone, t]);
  const shown = useColumnsForWidth(relation.table.columns);
  const { columns, unknown } = useMemo(
    () => tableColumns(shown, ctx),
    [shown, ctx],
  );
  const firstColumnName = useMemo(() => {
    const first = relation.table.columns.find(isKnownColumn);
    return first?.name;
  }, [relation.table.columns]);
  const relationRowLabel = useCallback(
    (row: Row) => rowDisplayName(row, firstColumnName),
    [firstColumnName],
  );
  // The rows of a record in the trash are only read, until it is restored.
  const readOnly = Boolean(page.page.trashed);
  const relationReorderable = !readOnly && relation.kind === "has_many" && Boolean(relation.table.reorderable);
  const reorderStatus = useMemo(
    () =>
      getTableReorderStatus({
        reorderable: relationReorderable,
        q: displayState.q,
        filters: displayState.filters,
        trashed: displayState.trashed,
        hasRules: Boolean(displayState.rules?.rules.length),
        sort: displayState.sort,
        total: rows.isPlaceholderData ? undefined : rows.data?.total,
        visibleCount: rows.isPlaceholderData ? 0 : (rows.data?.data.length ?? 0),
        page: displayState.page,
      }),
    [relationReorderable, displayState.q, displayState.filters, displayState.trashed, displayState.rules, displayState.sort, displayState.page, rows.isPlaceholderData, rows.data],
  );
  const persistReorder = useCallback(
    (keys: string[]) => api.relationReorder(parentResource, parentKey, relation.name, keys),
    [api, parentResource, parentKey, relation.name],
  );
  const refreshReorder = useCallback(
    () =>
      queryClient.invalidateQueries({
        queryKey: relationQueryKeys.all(parentResource, parentKey, relation.name),
      }),
    [queryClient, parentResource, parentKey, relation.name],
  );
  const tableReorder = useTableReorder({
    status: reorderStatus,
    rows: rows.data?.data ?? [],
    rowLabel: relationRowLabel,
    text: t,
    onPersist: persistReorder,
    onRefresh: refreshReorder,
  });
  const displayColumns = useMemo(
    () => tableReorder.decorateColumns(columns),
    [tableReorder, columns],
  );

  const canCreate = relation.kind === "has_many" && relation.can.create && Boolean(relation.form);
  const canAttach = relation.kind === "belongs_to_many" && relation.can.attach;
  const canDetach = relation.kind === "belongs_to_many" && relation.can.detach;
  const hasSummaries = useMemo(
    () => hasSummaryColumns(relation.table.columns),
    [relation.table.columns],
  );

  const hasViewAction = (relation.table.actions ?? []).some((a) => a.type === "view");
  const hasEditAction = !readOnly && (relation.table.actions ?? []).some((a) => a.type === "edit");
  const hasDeleteAction = !readOnly && (relation.table.actions ?? []).some((a) => a.type === "delete");
  const customLinkRowActions = useMemo(
    () => (relation.table.actions ?? []).filter(isCustomAction).filter((a) => Boolean(a.link)),
    [relation.table.actions],
  );

  // Selection belongs to the current page/search/sort snapshot.
  const rowsKey = JSON.stringify(params);
  const [selection, setSelection] = useState(() => ({ rowsKey, keys: new Set<string>() }));
  const selected = selection.rowsKey === rowsKey ? selection.keys : NOTHING;

  const [formMode, setFormMode] = useState<RelationFormMode | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const confirmInFlight = useRef(false);

  const runConfirm = async () => {
    if (!confirmTarget || confirmInFlight.current) return;
    confirmInFlight.current = true;
    setConfirmBusy(true);
    try {
      if (confirmTarget.kind === "delete-one") {
        await api.relationRemove(parentResource, parentKey, relation.name, confirmTarget.key);
        notify({ status: "success", title: t.deleted(singular) });
      } else {
        const keys = confirmTarget.kind === "detach-one" ? [confirmTarget.key] : confirmTarget.keys.slice(0, BULK_MAX);
        const result = await api.relationDetach(parentResource, parentKey, relation.name, keys);
        notify(result.notification);
        if (confirmTarget.kind === "detach-many") {
          setSelection({ rowsKey, keys: new Set() });
        }
        await queryClient.invalidateQueries({
          queryKey: relationQueryKeys.attachOptionsPrefix(parentResource, parentKey, relation.name),
        });
      }
      await queryClient.invalidateQueries({
        queryKey: relationQueryKeys.all(parentResource, parentKey, relation.name),
      });
      if (rows.data && rows.data.data.length <= (confirmTarget.kind === "detach-many" ? confirmTarget.keys.length : 1) && displayState.page > 1) {
        setClampedLastPage(displayState.page - 1);
      }
    } catch (err) {
      if (!isApiError(err, "unauthenticated") && !isApiError(err, "user-changed")) {
        const isDetach = confirmTarget.kind !== "delete-one";
        const text = isApiError(err, "forbidden")
          ? isDetach
            ? t.relationDetachForbidden
            : t.deleteForbidden
          : isApiError(err, "session-refreshed")
            ? t.sessionRefreshed
            : isApiError(err, "not-found")
              ? t.notFoundText
              : isApiError(err, "throttled")
                ? retryAfterText(t, err.retryAfter)
                : isApiError(err, "network")
                  ? t.networkErrorText
                  : t.serverErrorText;
        toast({
          tone: "bad",
          title: isDetach ? t.relationDetachFailed : t.deleteFailed,
          text: (isApiError(err, "conflict") && err.detail) || text,
          duration: 0,
        });
      }
    } finally {
      confirmInFlight.current = false;
      setConfirmBusy(false);
      setConfirmTarget(null);
    }
  };

  const rowActions = (row: Row): MenuItem[] => {
    const items: MenuItem[] = [];
    if (hasViewAction && row._can.view) {
      items.push({
        key: "view",
        label: t.view,
        icon: <Eye className="size-4" strokeWidth={2} />,
        onSelect: () => router.navigate(pageHref(path, `${relation.resource.slug}/${row._key}`)),
      });
    }
    if (relation.kind === "has_many" && hasEditAction && row._can.update) {
      items.push({
        key: "edit",
        label: t.edit,
        icon: <Pencil className="size-4" strokeWidth={2} />,
        onSelect: () => {
          if (relation.form) {
            setFormMode({ kind: "edit", row });
          } else {
            router.navigate(pageHref(path, `${relation.resource.slug}/${row._key}/edit`));
          }
        },
      });
    }
    items.push(...tableReorder.rowMoveMenuItems(row));
    for (const action of customLinkRowActions) {
      const linkItem = buildRowLinkMenuItem(action, row, t.opensNewTab);
      if (linkItem) items.push(linkItem);
    }
    if (relation.kind === "has_many" && hasDeleteAction && row._can.delete) {
      items.push({
        key: "delete",
        label: t.delete,
        icon: <Trash2 className="size-4" strokeWidth={2} />,
        tone: "danger",
        onSelect: () =>
          setConfirmTarget({
            kind: "delete-one",
            key: row._key,
            name: rowDisplayName(row, firstColumnName),
          }),
      });
    }
    if (canDetach) {
      items.push({
        key: "detach",
        label: t.relationDetach,
        icon: <Unlink className="size-4" strokeWidth={2} />,
        tone: "danger",
        onSelect: () =>
          setConfirmTarget({
            kind: "detach-one",
            key: row._key,
            name: rowDisplayName(row, firstColumnName),
          }),
      });
    }
    return items;
  };

  const hasRowMenu =
    tableReorder.enabled ||
    hasViewAction ||
    customLinkRowActions.length > 0 ||
    (relation.kind === "has_many" && (hasEditAction || hasDeleteAction)) ||
    canDetach;

  const headerButton = canCreate ? (
    <Button
      kind="primary"
      size="sm"
      icon={<Plus aria-hidden="true" className="size-4" strokeWidth={2.2} />}
      onClick={() => setFormMode({ kind: "create" })}
    >
      {t.formCreate(singular)}
    </Button>
  ) : canAttach ? (
    <Button
      kind="primary"
      size="sm"
      icon={<Link2 aria-hidden="true" className="size-4" strokeWidth={2} />}
      onClick={() => setAttachOpen(true)}
    >
      {t.relationAttach(singular)}
    </Button>
  ) : undefined;

  const emptyTitle = relation.table.empty_state?.title ?? t.relationEmptyTitle(pluralLower);
  const emptyText =
    relation.table.empty_state?.description ??
    (canCreate
      ? t.relationEmptyHasManyText(singular)
      : canAttach
        ? t.relationEmptyBelongsToManyText(singular)
        : t.relationEmptyReadOnlyText);

  const confirmProps = (() => {
    if (!confirmTarget) return null;
    if (confirmTarget.kind === "delete-one") {
      return {
        title: t.deleteTitle(singular),
        description: t.deleteText(confirmTarget.name),
        confirmLabel: t.delete,
      };
    }
    if (confirmTarget.kind === "detach-one") {
      return {
        title: t.relationDetachTitle(singular),
        description: t.relationDetachOneText(confirmTarget.name),
        confirmLabel: t.relationDetach,
      };
    }
    return {
      title: t.relationDetachManyTitle(formatNumber(confirmTarget.keys.length, locale), singular),
      description: t.relationDetachManyText,
      confirmLabel: t.relationDetach,
    };
  })();

  const hasFilterValues =
    Object.keys(displayState.filters).length > 0 ||
    Boolean(displayState.trashed) ||
    Boolean(displayState.rules?.rules.length);
  const emptyAction = relation.table.empty_state?.action
    ? !hasSearch && !hasFilterValues && isSafeLinkUrl(relation.table.empty_state.action.url)
      ? <EmptyStateActionButton action={relation.table.empty_state.action} />
      : undefined
    : headerButton;

  return (
    <>
      <Card title={relation.title} actions={headerButton} divider>
        {unknown.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {unknown.map((type, i) => (
              <UnsupportedNode key={`${type}-${i}`} type={type} where="column" />
            ))}
          </div>
        )}
        <ListFilters
          resource={relation.resource.slug}
          label={relation.resource.label}
          locale={locale}
          timezone={timezone}
          table={relation.table}
          state={displayState}
          setState={handleStateChange}
          searchPlaceholder={t.relationSearchPlaceholder(pluralLower)}
          className="mb-3"
        />
        {tableReorder.hintText && (
          <div className="mb-3">
            <ReorderBlockedHint text={tableReorder.hintText} />
          </div>
        )}
        <div className={tableReorder.enabled ? REORDER_TABLE_WRAPPER_CLASS : undefined}>
          <DataTable
            className={summaryTableClassName({
              baseClassName: tableRowClassName(columns),
              hasBulk: canDetach,
              hasSummaries,
              selectedCount: selected.size,
              embedded: true,
            })}
            mode="server"
            embedded
            mobile="cards"
            caption={relation.title}
            columns={displayColumns}
            rows={tableReorder.displayRows}
            rowKey={(row) => row._key}
            total={rows.data?.total ?? 0}
            pageSizes={RELATION_PAGE_SIZES}
            noun={singular}
            state={displayState}
            onStateChange={handleStateChange}
            loading={rows.isPending || rows.isFetching}
            filtered={hasSearch || hasFilterValues}
            onClearFilters={() => handleStateChange(resetListFilters(displayState, relation.table))}
            error={
              rows.isError && rows.data === undefined ? (
                <ApiErrorView error={rows.error} onRetry={() => void rows.refetch()} />
              ) : undefined
            }
            empty={
              <EmptyState
                icon={isDuoIconName(relation.icon) ? relation.icon : "doc"}
                title={emptyTitle}
                text={emptyText}
                action={emptyAction}
              />
            }
            selection={
              canDetach || hasSummaries
                ? {
                    selected,
                    onChange: (next) => setSelection({ rowsKey, keys: next }),
                    bulkActions: canDetach ? (
                      <Button
                        kind="danger"
                        size="sm"
                        icon={<Unlink aria-hidden="true" className="size-4" strokeWidth={2} />}
                        onClick={() => setConfirmTarget({ kind: "detach-many", keys: [...selected] })}
                      >
                        {t.relationDetachSelected}
                      </Button>
                    ) : undefined,
                  }
                : undefined
            }
            footer={buildSummaryTableFooter({
              columns: relation.table.columns,
              summaries: rows.data?.summaries,
              total: rows.data?.total ?? 0,
              rows: rows.data?.data ?? [],
              selected,
              noun: pluralLower,
              locale,
              text: t,
            })}
            rowActions={hasRowMenu ? rowActions : undefined}
          />
        </div>
        {relationReorderable && <ReorderLiveRegion message={tableReorder.announcement} />}
      </Card>

      {relation.kind === "has_many" && relation.form && (
        <RelationFormDialog
          page={page}
          parentResource={parentResource}
          parentKey={parentKey}
          relation={relation}
          mode={formMode}
          onClose={() => setFormMode(null)}
        />
      )}

      {relation.kind === "belongs_to_many" && canAttach && (
        <AttachDialog
          page={page}
          parentResource={parentResource}
          parentKey={parentKey}
          relation={relation}
          open={attachOpen}
          onClose={() => setAttachOpen(false)}
        />
      )}

      <ConfirmDialog
        open={confirmProps !== null}
        onClose={() => {
          if (!confirmBusy) setConfirmTarget(null);
        }}
        tone="danger"
        busy={confirmBusy}
        title={confirmProps?.title ?? ""}
        description={confirmProps?.description}
        confirmLabel={confirmProps?.confirmLabel ?? t.delete}
        cancelLabel={t.formCancel}
        onConfirm={() => void runConfirm()}
      />
    </>
  );
}
