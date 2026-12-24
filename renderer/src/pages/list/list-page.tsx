// List page of a resource (docs/quy-cach-bang.md of tino-ui): PageHeader with "Tạo …", filter row, DataTable in
// server mode on `_rows/{resource}`. Search, filters, sort and page live on the URL (use-list-params.ts).
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  PanelRightOpen,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  Breadcrumbs,
  Button,
  DataTable,
  EmptyState,
  Menu,
  PageHeader,
  RowButton,
  StatusBadge,
  cx,
  setPage,
  useTinoLink,
  useToast,
  type MenuItem,
} from "../../tino-ui";
import { ActionDialog, actionIcon } from "../../actions/action-dialog";
import { ConfirmDelete, type DeleteTarget } from "../../actions/confirm-delete";
import { ConfirmForceDelete, type ForceDeleteTarget } from "../../actions/confirm-force-delete";
import { useCsvExport } from "../../actions/export-csv";
import { buildHeaderLinkMenuItem, buildRowLinkMenuItem, EmptyStateActionButton, HeaderLinkButton } from "../../actions/link-action";
import { BULK_MAX, redirectHref } from "../../actions/run-bulk-delete";
import {
  actionButtonKind,
  actionRunKey,
  isCustomAction,
  isDuoIconName,
  useCustomActionRunner,
} from "../../actions/run-custom-action";
import { isApiError } from "../../api/errors";
import { queryKeys, useApi } from "../../api/queries";
import { lowerFirst, retryAfterText, useLocale, useText } from "../../i18n";
import { formatNumber } from "../../format";
import { tableColumns, tableRowClassName } from "../../nodes/columns";
import { UnsupportedNode } from "../../nodes/unsupported-node";
import { useNotify } from "../../notify/notify";
import { ReorderLiveRegion } from "../../reorder/drag-handle";
import {
  getTableReorderStatus,
  REORDER_TABLE_WRAPPER_CLASS,
  ReorderBlockedHint,
  useTableReorder,
} from "../../reorder/use-table-reorder";
import { isSafeLinkUrl, pageHref, useRouter } from "../../router";
import type { Page, Row, Table } from "../../schema";
import { clusterBreadcrumb, resourceNavIcon } from "../../shell/cluster-nav";
import { TabGroupContext } from "../../shell/tab-group-context";
import { ApiErrorView } from "../../states/api-error-view";
import { useWideScreen } from "../../use-wide-screen";
import { LazyOverlay } from "../../lazy/lazy-boundary";
import { listOverlaysLoader } from "../../lazy/loaders";
import { ListFilters, ROUND_ON_PHONES } from "./list-filters";
import { ListKpiHeader } from "./list-kpi-header";
import { buildSummaryTableFooter, hasSummaryColumns, summaryTableClassName } from "./selection-summary-bar";
import { ShortcutsBar, useSavedViews } from "./shortcuts-bar";
import {
  defaultSort,
  PER_PAGE,
  resetListFilters,
  resolveSavedViewVisibleColumns,
  setPreviewKey,
  toRowsParams,
  useListParams,
} from "./use-list-params";
import { useTablePreferences } from "./use-table-preferences";

const NOTHING: ReadonlySet<string> = new Set();

export function ListPage({ page, table }: { page: Page; table: Table }) {
  const t = useText();
  const api = useApi();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const toast = useToast();
  const { navigate } = useTinoLink();
  const router = useRouter();
  const locale = useLocale();
  const { timezone, path } = page.panel;
  const resource = page.page.resource ?? { slug: "", label: page.page.title, singular_label: page.page.title };
  const can = page.page.can;

  const [state, setState] = useListParams(table);
  const hasShortcuts = (table.tabs?.length ?? 0) > 0 || Boolean(table.saved_views);
  const savedViewsQuery = useSavedViews(page.panel.id, resource.slug, Boolean(table.saved_views));
  const savedViewsItems = useMemo(() => savedViewsQuery.data?.items ?? [], [savedViewsQuery.data?.items]);
  const activeView = useMemo(
    () => (state.view ? savedViewsItems.find((item) => item.id === state.view) : undefined),
    [savedViewsItems, state.view],
  );
  const [editedColumnsViewId, setEditedColumnsViewId] = useState<string | null>(null);
  const overrideColumns = useMemo(
    () =>
      activeView && editedColumnsViewId !== activeView.id
        ? resolveSavedViewVisibleColumns(table, activeView.state)
        : null,
    [activeView, editedColumnsViewId, table],
  );

  const prefs = useTablePreferences({
    panelId: page.panel.id,
    tableKey: resource.slug,
    table,
    overrideColumns,
  });
  const [customizerOpen, setCustomizerOpen] = useState(false);

  const ctx = useMemo(
    () => ({ locale, timezone, text: t, density: prefs.density, resourceSlug: resource.slug }),
    [locale, timezone, t, prefs.density, resource.slug],
  );
  const { columns: rawColumns, unknown } = useMemo(
    () => tableColumns(prefs.visibleSchemaColumns, ctx),
    [prefs.visibleSchemaColumns, ctx],
  );
  const columns = useMemo(() => {
    if (!table.soft_deletes || rawColumns.length === 0) return rawColumns;
    const [first, ...rest] = rawColumns;
    const baseCell = first!.cell;
    return [
      {
        ...first!,
        cell: (row: Row) =>
          row._can.trashed ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              <span>{baseCell(row)}</span>
              <StatusBadge tone="warn">{t.trashedBadge}</StatusBadge>
            </span>
          ) : (
            baseCell(row)
          ),
      },
      ...rest,
    ];
  }, [rawColumns, table.soft_deletes, t.trashedBadge]);
  const params = toRowsParams(state, table);
  const rows = useQuery({
    queryKey: queryKeys.rows(resource.slug, params),
    queryFn: ({ signal }) => api.rows(resource.slug, params, signal),
    placeholderData: keepPreviousData,
  });

  // A request that failed found nothing out: no rows of an earlier answer to tick, count, or page through.
  const found = rows.isError ? undefined : rows.data;

  // After deleting the last rows of the last page the server answers an empty page: go to the new last page.
  // Not from placeholder data: that belongs to the previous query (another filter, another page count).
  const lastPage = rows.isPlaceholderData ? undefined : found?.last_page;
  useEffect(() => {
    if (lastPage && state.page > lastPage) {
      setState(setPage(state, lastPage));
    }
  }, [lastPage, state, setState]);

  const bulkDelete = can.delete && (table.bulk_actions ?? []).some((a) => a.type === "bulk_delete");
  const bulkRestore = (table.bulk_actions ?? []).some((a) => a.type === "bulk_restore");
  const bulkForceDelete = (table.bulk_actions ?? []).some((a) => a.type === "bulk_force_delete");
  const customRowActions = useMemo(() => (table.actions ?? []).filter(isCustomAction), [table.actions]);
  const customBulkActions = useMemo(() => (table.bulk_actions ?? []).filter(isCustomAction), [table.bulk_actions]);
  const customHeaderActions = useMemo(() => table.header_actions ?? [], [table.header_actions]);
  const hasBulk = bulkDelete || bulkRestore || bulkForceDelete || customBulkActions.length > 0;
  const hasSummaries = useMemo(() => hasSummaryColumns(prefs.visibleSchemaColumns), [prefs.visibleSchemaColumns]);
  // Ticking rows needs something to do with them: a bulk action, or the totals of the ticked rows. Exporting the ticked
  // rows comes along; exporting what the filters match is in the page header.
  const selectable = hasBulk || hasSummaries;
  const hasBulkBar = hasBulk || Boolean(table.csv_export);
  const csvExport = useCsvExport(resource.slug, table.csv_export, table);
  const [importOpen, setImportOpen] = useState(false);
  // Selected keys belong to the rows on screen: another page, sort or filter starts with nothing selected.
  const rowsKey = JSON.stringify(params);
  const [selection, setSelection] = useState(() => ({ rowsKey, keys: new Set<string>() }));
  const selected = selection.rowsKey === rowsKey && !rows.isError ? selection.keys : NOTHING;

  const custom = useCustomActionRunner({
    resource: resource.slug,
    panelPath: path,
    onCompleted: (target) => {
      if (target.kind === "bulk") setSelection({ rowsKey, keys: new Set() });
    },
  });

  const [restoringKey, setRestoringKey] = useState<string | null>(null);
  const restoringInFlight = useRef(new Set<string>());
  const notifyRestoreError = (err: unknown) => {
    if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) return;
    const text = isApiError(err, "forbidden")
      ? t.restoreForbidden
      : isApiError(err, "session-refreshed")
        ? t.sessionRefreshed
        : isApiError(err, "not-found")
          ? t.notFoundText
          : isApiError(err, "throttled")
            ? retryAfterText(t, err.retryAfter)
            : isApiError(err, "network")
              ? t.networkErrorText
              : t.serverErrorText;
    toast({ tone: "bad", title: t.restoreFailed, text, duration: 0 });
  };
  const runRestore = async (target: { kind: "one"; key: string } | { kind: "many"; keys: string[] }) => {
    const runId = target.kind === "one" ? `row:${target.key}` : "bulk";
    if (restoringInFlight.current.has(runId)) return;
    restoringInFlight.current.add(runId);
    setRestoringKey(runId);
    try {
      const result =
        target.kind === "one"
          ? await api.runAction(resource.slug, "restore", { key: target.key })
          : target.keys.length >= 1 && target.keys.length <= BULK_MAX
            ? await api.runAction(resource.slug, "bulk_restore", {
                ids: [...target.keys] as [string, ...string[]],
              })
            : await Promise.reject(new RangeError(`bulk restore takes 1 to ${BULK_MAX} keys, got ${target.keys.length}`));
      notify(result.notification);
      await queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resource.slug) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.schemas() });
      if (target.kind === "many") setSelection({ rowsKey, keys: new Set() });
      const href = redirectHref(path, result.redirect);
      if (href) router.navigate(href);
    } catch (err) {
      notifyRestoreError(err);
    } finally {
      restoringInFlight.current.delete(runId);
      setRestoringKey((current) => (current === runId ? null : current));
    }
  };

  const actions = useMemo(() => new Set((table.actions ?? []).map((a) => a.type)), [table.actions]);
  const viewHref = (row: Row) =>
    actions.has("view") && row._can.view ? pageHref(path, `${resource.slug}/${row._key}`) : undefined;
  const editHref = (row: Row) =>
    !row._can.trashed && actions.has("edit") && row._can.update
      ? pageHref(path, `${resource.slug}/${row._key}/edit`)
      : undefined;
  const rowHref = (row: Row) => viewHref(row) ?? editHref(row);
  // Opening is all a row does: an arrow says so, where a menu of one item would hide it.
  const onlyOpens =
    !table.reorderable && actions.size === 1 && (actions.has("view") || actions.has("edit"));
  const primary = table.columns.find((c) => c.type !== "image")?.name ?? table.columns[0]?.name;
  const nameOf = useCallback(
    (row: Row) => row._title ?? String(primary && row[primary] !== undefined ? row[primary] : row._key),
    [primary],
  );
  const activeTabSpec = useMemo(
    () => table.tabs?.find((item) => item.slug === state.tab),
    [table.tabs, state.tab],
  );
  const narrowedByTab = Boolean(activeTabSpec && !activeTabSpec.is_all);
  const reorderStatus = useMemo(
    () =>
      getTableReorderStatus({
        reorderable: Boolean(table.reorderable),
        q: state.q,
        filters: state.filters,
        trashed: state.trashed,
        hasRules: Boolean(state.rules?.rules.length) || narrowedByTab,
        sort: state.sort,
        total: rows.isPlaceholderData ? undefined : found?.total,
        visibleCount: rows.isPlaceholderData ? 0 : (found?.data.length ?? 0),
        page: state.page,
      }),
    [table.reorderable, state.q, state.filters, state.trashed, state.rules, narrowedByTab, state.sort, state.page, rows.isPlaceholderData, found],
  );
  const persistReorder = useCallback(
    (keys: string[]) => api.reorder(resource.slug, keys),
    [api, resource.slug],
  );
  const refreshReorder = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resource.slug) }),
    [queryClient, resource.slug],
  );
  const tableReorder = useTableReorder({
    status: reorderStatus,
    rows: found?.data ?? [],
    rowLabel: nameOf,
    text: t,
    onPersist: persistReorder,
    onRefresh: refreshReorder,
  });
  const displayColumns = useMemo(
    () => tableReorder.decorateColumns(columns),
    [tableReorder, columns],
  );
  const hasRowMenuIcons = useMemo(
    () =>
      tableReorder.enabled ||
      customRowActions.some((a) => isDuoIconName(a.icon)) ||
      actions.has("restore") ||
      actions.has("force_delete"),
    [tableReorder.enabled, customRowActions, actions],
  );
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const [forceDeleting, setForceDeleting] = useState<ForceDeleteTarget | null>(null);
  const rowActions = (row: Row): MenuItem[] => {
    const items: MenuItem[] = [];
    const trashed = Boolean(row._can.trashed);
    const view = viewHref(row);
    if (view) {
      items.push({
        key: "view",
        label: t.view,
        icon: hasRowMenuIcons ? <Eye aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} /> : undefined,
        onSelect: () => navigate(view),
      });
    }
    if (trashed) {
      if (actions.has("restore") && row._can.restore) {
        items.push({
          key: "restore",
          label: t.restore,
          icon: <RotateCcw aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />,
          disabled: restoringKey === `row:${row._key}`,
          onSelect: () => void runRestore({ kind: "one", key: row._key }),
        });
      }
      if (actions.has("force_delete") && row._can.force_delete) {
        items.push({
          key: "force_delete",
          label: t.forceDelete,
          icon: <Trash2 aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />,
          tone: "danger",
          onSelect: () => setForceDeleting({ kind: "one", key: row._key, name: nameOf(row) }),
        });
      }
      return items;
    }
    const href = editHref(row);
    if (href) {
      items.push({
        key: "edit",
        label: t.edit,
        icon: hasRowMenuIcons ? <Pencil aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} /> : undefined,
        onSelect: () => navigate(href),
      });
    }
    items.push(...tableReorder.rowMoveMenuItems(row));
    const allowed = row._can.actions;
    for (const action of customRowActions) {
      if (allowed?.[action.name] !== true) continue;
      if (action.link) {
        const linkItem = buildRowLinkMenuItem(action, row, t.opensNewTab);
        if (linkItem) items.push(linkItem);
        continue;
      }
      const target = {
        kind: "row" as const,
        key: row._key,
        name: nameOf(row),
        expectedVersion: row._version,
      };
      items.push({
        key: `custom:${action.name}`,
        label: action.label,
        icon: actionIcon(action.icon, "md"),
        tone: action.color === "danger" ? "danger" : undefined,
        disabled: custom.runningKey === actionRunKey(action.name, target),
        onSelect: () => custom.trigger(action, target),
      });
    }
    if (actions.has("delete") && can.delete && row._can.delete) {
      items.push({
        key: "delete",
        label: t.delete,
        icon: hasRowMenuIcons ? <Trash2 aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} /> : undefined,
        tone: "danger",
        onSelect: () => setDeleting({ kind: "one", key: row._key, name: nameOf(row) }),
      });
    }
    return items;
  };
  const visibleRows = found?.data ?? [];
  const selectedRows = visibleRows.filter((row) => selected.has(row._key));
  const activeSelectedKeys = selectedRows.filter((row) => !row._can.trashed).map((row) => row._key);
  const trashedSelectedKeys = selectedRows.filter((row) => row._can.trashed).map((row) => row._key);
  const anySelectedRestorable = selectedRows.some((row) => row._can.trashed && row._can.restore);
  const anySelectedForceDeletable = selectedRows.some((row) => row._can.trashed && row._can.force_delete);
  const showActiveBulk = !table.soft_deletes || activeSelectedKeys.length > 0;
  const bulkActions = (
    <>
      {table.csv_export &&
        selected.size > 0 &&
        (table.csv_export.can_export_unmasked && csvExport.busy === null ? (
          <Menu
            label={t.csvExportSelected(formatNumber(selected.size, locale))}
            triggerClassName="inline-flex h-8 items-center justify-center gap-2 rounded-ctl bg-panel px-3 text-[13px] font-semibold whitespace-nowrap text-ink shadow-ctl transition-colors duration-200 hover:text-brand-ink"
            items={[
              {
                key: "masked",
                label: t.csvExportMaskedOption,
                icon: <Download aria-hidden="true" className="size-4" strokeWidth={2} />,
                onSelect: () => void csvExport.exportRows(state, [...selected], false),
              },
              {
                key: "unmasked",
                label: t.csvExportUnmaskedOption,
                icon: <Download aria-hidden="true" className="size-4" strokeWidth={2} />,
                onSelect: () => void csvExport.exportRows(state, [...selected], true),
              },
            ]}
          >
            <Download aria-hidden="true" className="size-4" strokeWidth={2} />
            {t.csvExportSelected(formatNumber(selected.size, locale))}
            <ChevronDown aria-hidden="true" className="size-3.5 text-ink-3" strokeWidth={2} />
          </Menu>
        ) : (
          <Button
            kind="secondary"
            size="sm"
            icon={<Download aria-hidden="true" className="size-4" strokeWidth={2} />}
            disabled={csvExport.busy !== null}
            onClick={() => void csvExport.exportRows(state, [...selected])}
          >
            {t.csvExportSelected(formatNumber(selected.size, locale))}
          </Button>
        ))}
      {showActiveBulk &&
        customBulkActions.map((action) => {
          const target = { kind: "bulk" as const, keys: table.soft_deletes ? activeSelectedKeys : [...selected] };
          return (
            <Button
              key={action.name}
              kind={actionButtonKind(action.color, "secondary")}
              size="sm"
              icon={actionIcon(action.icon, "sm")}
              disabled={custom.runningKey === actionRunKey(action.name, target)}
              onClick={() => custom.trigger(action, target)}
            >
              {action.label}
            </Button>
          );
        })}
      {bulkRestore && anySelectedRestorable && (
        <Button
          kind="secondary"
          size="sm"
          icon={<RotateCcw aria-hidden="true" className="size-4" strokeWidth={2} />}
          disabled={restoringKey === "bulk"}
          onClick={() => void runRestore({ kind: "many", keys: trashedSelectedKeys })}
        >
          {t.restoreSelected}
        </Button>
      )}
      {bulkForceDelete && anySelectedForceDeletable && (
        <Button
          kind="danger"
          size="sm"
          icon={<Trash2 aria-hidden="true" className="size-4" strokeWidth={2} />}
          onClick={() => setForceDeleting({ kind: "many", keys: trashedSelectedKeys })}
        >
          {t.forceDeleteSelected}
        </Button>
      )}
      {bulkDelete && showActiveBulk && (
        <Button
          kind="danger"
          size="sm"
          icon={<Trash2 aria-hidden="true" className="size-4" strokeWidth={2} />}
          onClick={() => setDeleting({ kind: "many", keys: table.soft_deletes ? activeSelectedKeys : [...selected] })}
        >
          {t.deleteSelected}
        </Button>
      )}
    </>
  );

  const label = lowerFirst(resource.label, locale);
  // Vietnamese counts take the name of one record ("3 mẫu chào"), as under the table; English takes the plural.
  const countNoun = locale === "vi" ? resource.singular_label : label;
  // Sub-title: how many records there are; while searching or filtering the table footer gives the count instead.
  const hasRules = Boolean(state.rules?.rules.length);
  const filtering =
    state.q.trim() !== "" ||
    Object.keys(state.filters).length > 0 ||
    Boolean(state.trashed) ||
    hasRules ||
    narrowedByTab ||
    Boolean(state.view);
  const sub = page.list_kpis
    ? found
      ? t.listTotal(formatNumber(found.total, locale), countNoun)
      : <span aria-hidden="true">{"\u00a0"}</span>
    : found && !filtering
      ? t.listTotal(formatNumber(found.total, locale), countNoun)
      : undefined;
  // The count beside the open tab: every record of the table, so searching or filtering leaves it alone.
  const wide = useWideScreen();
  const setTabCount = useContext(TabGroupContext);
  const inTabGroup = setTabCount !== null;
  const allRecords = filtering || rows.isPlaceholderData ? undefined : found?.total;
  useEffect(() => {
    if (allRecords !== undefined) setTabCount?.(resource.slug, allRecords);
  }, [setTabCount, resource.slug, allRecords]);
  const icon = resourceNavIcon(page, resource.slug);
  const createButton = can.create ? (
    <Button
      icon={<Plus aria-hidden="true" className="size-[18px]" strokeWidth={2.2} />}
      onClick={() => navigate(pageHref(path, `${resource.slug}/create`))}
    >
      {t.listCreate(resource.singular_label)}
    </Button>
  ) : undefined;
  // On a phone only the main button stays a button; the others wait in one round menu beside the search box.
  const canPickMask = Boolean(table.csv_export?.can_export_unmasked) && csvExport.busy === null;
  const exportMenu: MenuItem[] = [
    { key: "masked", label: t.csvExportMaskedOption, onSelect: () => void csvExport.exportRows(state, undefined, false) },
    { key: "unmasked", label: t.csvExportUnmaskedOption, onSelect: () => void csvExport.exportRows(state, undefined, true) },
  ].map((item) => ({ ...item, icon: <Download aria-hidden="true" className="size-4" strokeWidth={2} /> }));
  const moreMenu = (): MenuItem[] => {
    const items: MenuItem[] = [];
    for (const action of customHeaderActions) {
      if (action.link) {
        const link = buildHeaderLinkMenuItem(action, path, t.opensNewTab);
        if (link) items.push(link);
        continue;
      }
      const target = { kind: "header" as const, name: action.label };
      items.push({
        key: `custom:${action.name}`,
        label: action.label,
        icon: actionIcon(action.icon, "md"),
        tone: action.color === "danger" ? "danger" : undefined,
        disabled: custom.runningKey === actionRunKey(action.name, target),
        onSelect: () => custom.trigger(action, target),
      });
    }
    if (table.csv_import) {
      items.push({
        key: "import",
        label: t.csvImport,
        icon: <Upload aria-hidden="true" className="size-4" strokeWidth={2} />,
        onSelect: () => setImportOpen(true),
      });
    }
    if (canPickMask) items.push(...exportMenu);
    else if (table.csv_export) {
      items.push({
        key: "export",
        label: csvExport.busy === "all" ? t.csvExporting : t.csvExport,
        icon: <Download aria-hidden="true" className="size-4" strokeWidth={2} />,
        disabled: csvExport.busy !== null,
        onSelect: () => void csvExport.exportRows(state),
      });
    }
    return items;
  };
  // In a group of page tabs they share one row with the filters, so two or more of them wait in the menu there too.
  const secondaryCount = customHeaderActions.length + (table.csv_import ? 1 : 0) + (table.csv_export ? 1 : 0);
  const secondaryInMenu = !wide || (inTabGroup && secondaryCount > 1);
  const moreItems = secondaryInMenu ? moreMenu() : [];
  const secondaryButtons = !secondaryInMenu && (
    <>
      {customHeaderActions.map((action) => {
        const kind = actionButtonKind(action.color, "secondary");
        if (action.link) return <HeaderLinkButton key={action.name} action={action} base={path} kind={kind} />;
        const target = { kind: "header" as const, name: action.label };
        return (
          <Button
            key={action.name}
            kind={kind}
            icon={actionIcon(action.icon, "md")}
            disabled={custom.runningKey === actionRunKey(action.name, target)}
            onClick={() => custom.trigger(action, target)}
          >
            {action.label}
          </Button>
        );
      })}
      {table.csv_import && (
        <Button
          kind="secondary"
          icon={<Upload aria-hidden="true" className="size-[18px]" strokeWidth={2} />}
          onClick={() => setImportOpen(true)}
        >
          {t.csvImport}
        </Button>
      )}
      {table.csv_export &&
        (canPickMask ? (
          <Menu
            label={t.csvExport}
            triggerClassName="inline-flex h-10 items-center justify-center gap-2 rounded-ctl bg-panel px-4 text-sm font-semibold whitespace-nowrap text-ink shadow-ctl transition-colors duration-200 hover:text-brand-ink"
            items={exportMenu}
          >
            <Download aria-hidden="true" className="size-[18px]" strokeWidth={2} />
            {t.csvExport}
            <ChevronDown aria-hidden="true" className="size-3.5 text-ink-3" strokeWidth={2} />
          </Menu>
        ) : (
          <Button
            kind="secondary"
            icon={<Download aria-hidden="true" className="size-[18px]" strokeWidth={2} />}
            disabled={csvExport.busy !== null}
            onClick={() => void csvExport.exportRows(state)}
          >
            {csvExport.busy === "all" ? t.csvExporting : t.csvExport}
          </Button>
        ))}
    </>
  );
  const pageButtons =
    createButton || (!secondaryInMenu && secondaryCount > 0) ? (
      <>
        {secondaryButtons}
        {createButton}
      </>
    ) : undefined;
  // In a group of page tabs the tab already names the table: its buttons join the row of the search box.
  const buttonsInToolbar = inTabGroup && wide ? pageButtons : undefined;

  const quickViewInfolist = table.quick_view ? page.infolist : undefined;
  const quickViewEnabled = Boolean(quickViewInfolist);
  const activePreviewKey = quickViewEnabled ? (state.preview ?? null) : null;
  const openedPreviewFromListRef = useRef(false);
  useEffect(() => {
    if (activePreviewKey === null) {
      openedPreviewFromListRef.current = false;
    }
  }, [activePreviewKey]);
  const viewableRows = useMemo(
    () => (quickViewEnabled ? tableReorder.displayRows.filter((row) => Boolean(row._can.view)) : []),
    [quickViewEnabled, tableReorder.displayRows],
  );
  const openPreview = useCallback(
    (key: string) => {
      if (!quickViewEnabled) return;
      if (activePreviewKey === null) {
        openedPreviewFromListRef.current = true;
        setState(setPreviewKey(state, key), { replace: false });
      } else if (activePreviewKey !== key) {
        setState(setPreviewKey(state, key), { replace: true });
      }
    },
    [quickViewEnabled, activePreviewKey, setState, state],
  );
  const stepPreview = useCallback(
    (nextKey: string) => {
      if (!quickViewEnabled || activePreviewKey === nextKey) return;
      setState(setPreviewKey(state, nextKey), { replace: true });
    },
    [quickViewEnabled, activePreviewKey, setState, state],
  );
  const closePreview = useCallback(() => {
    if (activePreviewKey === null) return;
    if (openedPreviewFromListRef.current) {
      openedPreviewFromListRef.current = false;
      window.history.back();
      return;
    }
    setState(setPreviewKey(state, null), { replace: true });
  }, [activePreviewKey, setState, state]);
  const handleTableKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (
        !quickViewEnabled ||
        e.key !== " " ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        activePreviewKey !== null ||
        deleting ||
        forceDeleting ||
        custom.dialog ||
        importOpen ||
        customizerOpen
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (!target || target.tagName !== "TR") return;
      const tr = target as HTMLTableRowElement;
      if (tr.parentElement?.tagName !== "TBODY") return;
      const row = tableReorder.displayRows[tr.sectionRowIndex];
      if (!row || !row._can.view) return;
      e.preventDefault();
      openPreview(row._key);
    },
    [
      quickViewEnabled,
      activePreviewKey,
      deleting,
      forceDeleting,
      custom.dialog,
      importOpen,
      customizerOpen,
      tableReorder.displayRows,
      openPreview,
    ],
  );

  const breadcrumbs = clusterBreadcrumb(page);
  return (
    <>
      {breadcrumbs.length > 0 && <Breadcrumbs className="mb-3" items={[...breadcrumbs, [page.page.title]]} />}
      {inTabGroup ? (
        <>
          <h1 className="sr-only">{page.page.title}</h1>
          {!wide && createButton && <div className="mb-3 grid">{createButton}</div>}
        </>
      ) : (
        <PageHeader title={page.page.title} sub={sub} actions={pageButtons} />
      )}
      {page.list_kpis && (
        <ListKpiHeader
          key={resource.slug}
          spec={page.list_kpis}
          resource={resource.slug}
          panelPath={path}
          timezone={timezone}
          locale={locale}
          table={table}
          state={state}
          setState={setState}
        />
      )}
      <div className="space-y-3">
        {unknown.map((type) => (
          <UnsupportedNode key={type} type={type} where="column" />
        ))}
        <ListFilters
          resource={resource.slug}
          label={resource.label}
          locale={locale}
          timezone={timezone}
          table={table}
          state={state}
          setState={setState}
          oneRow={inTabGroup}
          shortcuts={
            hasShortcuts ? (
              <ShortcutsBar
                panelId={page.panel.id}
                panelPath={path}
                resource={resource.slug}
                locale={locale}
                table={table}
                state={state}
                setState={setState}
                activeView={activeView}
                savedViewsItems={savedViewsItems}
                columnSnapshot={
                  prefs.enabled &&
                  (prefs.isCustomized ||
                    Boolean(activeView?.state.column_order || activeView?.state.hidden_columns))
                    ? {
                        columnOrder: prefs.orderedColumns.map((col) => col.name),
                        hiddenColumns: [...prefs.hiddenSet],
                      }
                    : undefined
                }
                onColumnsCommitted={() => setEditedColumnsViewId(null)}
                pills={inTabGroup}
              />
            ) : undefined
          }
          trailing={
            prefs.enabled || moreItems.length > 0 || buttonsInToolbar ? (
              <>
                {prefs.enabled && (
                  <Button
                    kind="secondary"
                    className={cx(
                      "shrink-0",
                      inTabGroup ? "relative size-10 justify-center px-0!" : cx("h-[38px]", ROUND_ON_PHONES),
                    )}
                    icon={<SlidersHorizontal aria-hidden="true" className="size-4" strokeWidth={2} />}
                    title={inTabGroup ? t.tableCustomize : undefined}
                    onClick={() => setCustomizerOpen(true)}
                  >
                    <span className={inTabGroup ? "sr-only" : "max-md:sr-only"}>{t.tableCustomize}</span>
                  </Button>
                )}
                {moreItems.length > 0 && (
                  <Menu
                    label={t.moreActions}
                    items={moreItems}
                    triggerClassName="size-10 shrink-0 bg-panel text-ink shadow-ctl"
                  />
                )}
                {buttonsInToolbar}
              </>
            ) : undefined
          }
        />
        {tableReorder.hintText && <ReorderBlockedHint text={tableReorder.hintText} />}
        <div
          className={tableReorder.enabled ? REORDER_TABLE_WRAPPER_CLASS : undefined}
          onKeyDown={quickViewEnabled ? handleTableKeyDown : undefined}
        >
          <DataTable
            className={summaryTableClassName({
              baseClassName: cx(tableRowClassName(columns), onlyOpens && !quickViewEnabled && "tl-one-row-button"),
              hasBulk: hasBulkBar,
              hasSummaries,
              selectedCount: selected.size,
            })}
            caption={t.listCaption(label)}
            noun={resource.singular_label}
            mode="server"
            mobile="cards"
            density={prefs.density}
            columns={displayColumns}
            rows={tableReorder.displayRows}
            rowKey={(row) => row._key}
            activeRowKey={activePreviewKey ?? undefined}
            state={state}
            onStateChange={setState}
            filtered={Boolean(state.trashed) || hasRules}
            onClearFilters={() => setState(resetListFilters(state, table), { replace: true })}
            total={found?.total ?? 0}
            pageSizes={PER_PAGE}
            sortRequired={Boolean(defaultSort(table, state.tab)) && !table.reorderable}
            loading={rows.isPending}
            error={rows.isError ? <ApiErrorView error={rows.error} onRetry={() => void rows.refetch()} /> : undefined}
            empty={
              <EmptyState
                icon={icon ?? "inbox"}
                title={table.empty_state?.title ?? t.listEmptyTitle(label)}
                text={table.empty_state?.description}
                action={
                  table.empty_state?.action
                    ? !filtering && isSafeLinkUrl(table.empty_state.action.url)
                      ? <EmptyStateActionButton action={table.empty_state.action} />
                      : undefined
                    : createButton
                }
              />
            }
            selection={
              selectable
                ? {
                    selected,
                    onChange: (keys) => setSelection({ rowsKey, keys }),
                    bulkActions: hasBulkBar ? bulkActions : undefined,
                  }
                : undefined
            }
            footer={buildSummaryTableFooter({
              columns: prefs.visibleSchemaColumns,
              summaries: found?.summaries,
              total: found?.total ?? 0,
              rows: visibleRows,
              selected,
              noun: label,
              locale,
              text: t,
            })}
            rowHref={rowHref}
            onRowClick={
              quickViewEnabled && !actions.has("view") && !actions.has("edit")
                ? (row) => {
                    if (row._can.view) openPreview(row._key);
                  }
                : undefined
            }
            rowButtons={
              quickViewEnabled || onlyOpens
                ? (row) => {
                    const href = onlyOpens ? rowHref(row) : undefined;
                    return (
                      <>
                        {quickViewEnabled && row._can.view && (
                          <RowButton
                            label={t.quickViewRowLabel(nameOf(row))}
                            icon={<PanelRightOpen aria-hidden="true" strokeWidth={2} />}
                            onClick={() => openPreview(row._key)}
                          />
                        )}
                        {href && (
                          <RowButton
                            label={t.openRow(nameOf(row))}
                            icon={<ChevronRight aria-hidden="true" strokeWidth={2} />}
                            href={href}
                          />
                        )}
                      </>
                    );
                  }
                : undefined
            }
            rowActions={
              !onlyOpens &&
              (tableReorder.enabled ||
                actions.has("view") ||
                actions.has("edit") ||
                actions.has("delete") ||
                actions.has("restore") ||
                actions.has("force_delete") ||
                customRowActions.length > 0)
                ? rowActions
                : undefined
            }
            rowActionsLabel={(row) => t.rowActions(nameOf(row))}
          />
        </div>
        {table.reorderable && <ReorderLiveRegion message={tableReorder.announcement} />}
      </div>
      <ConfirmDelete
        resource={resource.slug}
        singular={resource.singular_label}
        locale={locale}
        softDeletes={Boolean(table.soft_deletes)}
        target={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(result) => {
          setSelection({ rowsKey, keys: new Set() });
          const href = redirectHref(path, result?.redirect);
          if (href) router.navigate(href);
        }}
      />
      <ConfirmForceDelete
        resource={resource.slug}
        singular={resource.singular_label}
        locale={locale}
        target={forceDeleting}
        onClose={() => setForceDeleting(null)}
        onDeleted={(result) => {
          setSelection({ rowsKey, keys: new Set() });
          const href = redirectHref(path, result.redirect);
          if (href) router.navigate(href);
        }}
      />
      <ActionDialog
        resource={resource.slug}
        panelPath={path}
        timezone={timezone}
        state={custom.dialog}
        onClose={custom.closeDialog}
        onCompleted={custom.handleDialogCompleted}
      />
      {table.csv_import && (
        <LazyOverlay
          open={importOpen}
          onClose={() => setImportOpen(false)}
          kind="dialog"
          closeOnBackdrop={false}
          dialogClassName="max-w-[520px]"
          title={t.csvImportTitle(resource.singular_label)}
          loader={listOverlaysLoader}
          render={({ ImportCsvDialog }) => (
            <ImportCsvDialog
              open={importOpen}
              onClose={() => setImportOpen(false)}
              resource={resource.slug}
              singular={resource.singular_label}
              panelPath={path}
              spec={table.csv_import!}
            />
          )}
        />
      )}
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
              onToggleColumn={(name, visible) => {
                if (activeView) setEditedColumnsViewId(activeView.id);
                prefs.toggleColumn(name, visible);
              }}
              onReorderColumn={(from, to) => {
                if (activeView) setEditedColumnsViewId(activeView.id);
                prefs.reorderColumn(from, to);
              }}
              onReset={() => {
                if (activeView) setEditedColumnsViewId(activeView.id);
                void prefs.reset();
              }}
            />
          )}
        />
      )}
      {quickViewInfolist && (
        <LazyOverlay
          open={activePreviewKey !== null}
          onClose={closePreview}
          kind="drawer"
          size="lg"
          title={t.quickViewButton}
          sub={resource.label}
          loader={listOverlaysLoader}
          render={({ QuickViewDrawer }) => (
            <QuickViewDrawer
              page={page}
              table={table}
              infolist={quickViewInfolist}
              recordKey={activePreviewKey}
              viewableRows={viewableRows}
              rowNameOf={nameOf}
              onStep={stepPreview}
              onClose={closePreview}
            />
          )}
        />
      )}
    </>
  );
}
