// Unified "Lối tắt" bar (`PageTabs` of tino-ui 2.21.0) combining developer-declared `TableTab` items (with async
// scoped record counts from `GET /_tab-counts/{resource}`) and user-saved personal / team-shared shortcuts from
// `GET /_views/{resource}` on a single horizontal tab strip without blocking `_rows`. Inside a group of page tabs they
// are pills (`FilterChips`): two rows of underlined tabs on top of each other would look like one level.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, Users } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  Button,
  ConfirmDialog,
  DuoIcon,
  FilterChips,
  Menu,
  PageTabs,
  useToast,
  type MenuItem,
  type PageTabItem,
} from "../../tino-ui";
import { isDuoIconName } from "../../actions/run-custom-action";
import { isApiError } from "../../api/errors";
import { queryKeys, useApi } from "../../api/queries";
import { formatNumber } from "../../format";
import { retryAfterText, useText } from "../../i18n";
import type { Locale, SavedViewItem, SavedViewsListResponse, Table } from "../../schema";
import { SaveShortcutDialog, type SaveShortcutDialogTarget } from "./save-shortcut-dialog";
import {
  applySavedViewState,
  isListStateDirtyFromBaseline,
  listStateToSavedViewState,
  resetListFilters,
  resolvedDefaultTab,
  selectPresetTab,
  type ListState,
  type SetListState,
} from "./use-list-params";

const COUNT_LOADING_PLACEHOLDER = "\u00A0\u00A0";

export function useSavedViews(panelId: string, resource: string, enabled: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.savedViews(panelId, resource),
    queryFn: ({ signal }) => api.listSavedViews(resource, signal),
    enabled,
    staleTime: 30_000,
  });
}

export interface ShortcutsBarProps {
  panelId: string;
  panelPath: string;
  resource: string;
  locale: Locale;
  table: Table;
  state: ListState;
  setState: SetListState;
  activeView: SavedViewItem | undefined;
  savedViewsItems: readonly SavedViewItem[];
  columnSnapshot?: { columnOrder: readonly string[]; hiddenColumns: readonly string[] };
  onColumnsCommitted?: () => void;
  /** Pills instead of underlined tabs. */
  pills?: boolean;
}

export function ShortcutsBar({
  panelId,
  panelPath,
  resource,
  locale,
  table,
  state,
  setState,
  activeView,
  savedViewsItems,
  columnSnapshot,
  onColumnsCommitted,
  pills = false,
}: ShortcutsBarProps) {
  const t = useText();
  const api = useApi();
  const queryClient = useQueryClient();
  const toast = useToast();

  const presetTabs = useMemo(() => table.tabs ?? [], [table.tabs]);
  const hasAnyBadgeTab = useMemo(() => presetTabs.some((tab) => tab.badge), [presetTabs]);
  const savedViewsCap = table.saved_views;
  const canShare = Boolean(savedViewsCap?.can_share);

  const tabCounts = useQuery({
    queryKey: queryKeys.tabCounts(resource),
    queryFn: ({ signal }) => api.tabCounts(resource, signal),
    enabled: Boolean(resource) && hasAnyBadgeTab,
  });

  const [dialogTarget, setDialogTarget] = useState<SaveShortcutDialogTarget | null>(null);
  const [deletingItem, setDeletingItem] = useState<SavedViewItem | null>(null);
  const [updating, setUpdating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const busyRef = useRef(false);

  const buildCurrentState = useCallback(
    () => listStateToSavedViewState(state, table, columnSnapshot),
    [columnSnapshot, state, table],
  );

  const isDirty = useMemo(
    () => isListStateDirtyFromBaseline(state, table, activeView),
    [activeView, state, table],
  );

  const tabItems = useMemo<Array<PageTabItem<string>>>(() => {
    const items: Array<PageTabItem<string>> = presetTabs.map((tab) => ({
      value: `tab:${tab.slug}`,
      label: tab.label,
      icon: tab.icon && isDuoIconName(tab.icon) ? <DuoIcon name={tab.icon} className="size-4" /> : undefined,
      count: tab.badge
        ? tabCounts.data
          ? // Nothing to count needs no pill.
            tabCounts.data.counts[tab.slug]
            ? formatNumber(tabCounts.data.counts[tab.slug]!, locale)
            : undefined
          : tabCounts.isError
            ? undefined
            : COUNT_LOADING_PLACEHOLDER
        : undefined,
      countTone: tab.badge_color === "danger" ? "bad" : "default",
    }));
    for (const item of savedViewsItems) {
      items.push({
        value: `view:${item.id}`,
        label: item.name,
        icon: item.is_shared ? <Users className="size-3.5 text-ink-3" strokeWidth={2} /> : undefined,
      });
    }
    return items;
  }, [locale, presetTabs, savedViewsItems, tabCounts.data, tabCounts.isError]);

  // Room for the numbers still to come (a gap and two digits each): their arrival must not move the pills to another row.
  const countlessTabs = presetTabs.filter((tab) => tab.badge && !tabCounts.data?.counts[tab.slug]).length;

  const activeValue = activeView
    ? `view:${activeView.id}`
    : state.tab
      ? `tab:${state.tab}`
      : presetTabs[0]
        ? `tab:${presetTabs[0].slug}`
        : "";

  const handleTabChange = (raw: string) => {
    if (raw.startsWith("tab:")) {
      const slug = raw.slice(4);
      onColumnsCommitted?.();
      setState(selectPresetTab(state, table, slug));
      return;
    }
    if (raw.startsWith("view:")) {
      const id = raw.slice(5);
      const found = savedViewsItems.find((item) => item.id === id);
      if (found) {
        onColumnsCommitted?.();
        setState(applySavedViewState(state, table, found));
      }
    }
  };

  const notifyActionError = (title: string, err: unknown) => {
    if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) return;
    const text = isApiError(err, "forbidden")
      ? t.shortcutsForbidden
      : isApiError(err, "session-refreshed")
        ? t.sessionRefreshed
        : isApiError(err, "not-found")
          ? t.notFoundText
          : isApiError(err, "throttled")
            ? retryAfterText(t, err.retryAfter)
            : isApiError(err, "validation")
              ? (Object.values(err.fieldErrors ?? {}).flat().find(Boolean) ?? title)
              : isApiError(err, "network")
                ? t.networkErrorText
                : t.serverErrorText;
    toast({ tone: "bad", title, text, duration: 0 });
  };

  const handleUpdateActiveView = async () => {
    if (!activeView || !activeView.can_manage || busyRef.current) return;
    busyRef.current = true;
    setUpdating(true);
    try {
      const updated = await api.updateSavedView(resource, activeView.id, { state: buildCurrentState() });
      queryClient.setQueryData<SavedViewsListResponse>(queryKeys.savedViews(panelId, resource), (old) =>
        old ? { items: old.items.map((it) => (it.id === updated.id ? updated : it)) } : { items: [updated] },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.savedViews(panelId, resource) });
      onColumnsCommitted?.();
      setState(applySavedViewState(state, table, updated), { replace: true });
      toast({ tone: "ok", title: t.shortcutsUpdatedToast(updated.name) });
    } catch (err) {
      notifyActionError(t.shortcutsSaveFailed, err);
    } finally {
      busyRef.current = false;
      setUpdating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem || busyRef.current) return;
    busyRef.current = true;
    setDeleting(true);
    const target = deletingItem;
    try {
      await api.deleteSavedView(resource, target.id);
      queryClient.setQueryData<SavedViewsListResponse>(queryKeys.savedViews(panelId, resource), (old) =>
        old ? { items: old.items.filter((it) => it.id !== target.id) } : { items: [] },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.savedViews(panelId, resource) });
      onColumnsCommitted?.();
      const fallbackTab = resolvedDefaultTab(table);
      setState(
        fallbackTab ? selectPresetTab({ ...state, view: target.id }, table, fallbackTab) : resetListFilters(state, table),
        { replace: true },
      );
      setDeletingItem(null);
      toast({ tone: "ok", title: t.shortcutsDeletedToast(target.name) });
    } catch (err) {
      notifyActionError(t.shortcutsDeleteFailed, err);
    } finally {
      busyRef.current = false;
      setDeleting(false);
    }
  };

  let trailing: React.ReactNode;
  if (savedViewsCap) {
    if (activeView && activeView.can_manage) {
      const menuItems: MenuItem[] = [
        ...(isDirty
          ? [
              {
                key: "save-new",
                label: t.shortcutsSave,
                icon: <Plus aria-hidden="true" className="size-4" strokeWidth={2} />,
                onSelect: () => setDialogTarget({ mode: "create" }),
              },
            ]
          : []),
        {
          key: "rename",
          label: t.shortcutsRename,
          icon: <Pencil aria-hidden="true" className="size-4" strokeWidth={2} />,
          onSelect: () => setDialogTarget({ mode: "rename", item: activeView }),
        },
        {
          key: "delete",
          label: t.shortcutsDelete,
          icon: <Trash2 aria-hidden="true" className="size-4" strokeWidth={2} />,
          tone: "danger" as const,
          onSelect: () => setDeletingItem(activeView),
        },
      ];
      trailing = (
        <>
          {isDirty && (
            <Button kind="secondary" size="sm" disabled={updating} onClick={() => void handleUpdateActiveView()}>
              {t.shortcutsUpdate}
            </Button>
          )}
          <Menu label={t.shortcutsActionsLabel(activeView.name)} items={menuItems} />
        </>
      );
    } else if (isDirty) {
      trailing = (
        <Button
          kind="secondary"
          size="sm"
          className="text-brand-ink!"
          onClick={() => setDialogTarget({ mode: "create" })}
        >
          {t.shortcutsSaveNew}
        </Button>
      );
    }
  }

  return (
    <>
      {pills && (tabItems.length > 0 || Boolean(trailing)) ? (
        <div className="flex min-w-0 items-center gap-1.5" data-spare-width={countlessTabs * 24}>
          {tabItems.length > 0 && (
            <FilterChips
              label={t.shortcutsLabel}
              value={activeValue}
              onChange={handleTabChange}
              options={[
                // Nothing to count needs no number.
                ...presetTabs.map((tab): [string, string, number?] => [
                  `tab:${tab.slug}`,
                  tab.label,
                  (tab.badge && tabCounts.data?.counts[tab.slug]) || undefined,
                ]),
                ...savedViewsItems.map((item): [string, string] => [`view:${item.id}`, item.name]),
              ]}
            />
          )}
          {trailing}
        </div>
      ) : tabItems.length > 0 || Boolean(trailing) ? (
        <PageTabs
          label={t.shortcutsLabel}
          value={activeValue}
          onChange={handleTabChange}
          tabs={tabItems}
          trailing={trailing}
          className="mb-0"
        />
      ) : null}
      <SaveShortcutDialog
        panelPath={panelPath}
        resource={resource}
        canShare={canShare}
        target={dialogTarget}
        buildState={buildCurrentState}
        onClose={() => setDialogTarget(null)}
        onSaved={(saved, mode) => {
          queryClient.setQueryData<SavedViewsListResponse>(queryKeys.savedViews(panelId, resource), (old) => {
            const list = old?.items ?? [];
            const exists = list.some((it) => it.id === saved.id);
            return { items: exists ? list.map((it) => (it.id === saved.id ? saved : it)) : [...list, saved] };
          });
          void queryClient.invalidateQueries({ queryKey: queryKeys.savedViews(panelId, resource) });
          onColumnsCommitted?.();
          setDialogTarget(null);
          if (mode === "create") {
            setState(applySavedViewState(state, table, saved));
            toast({ tone: "ok", title: t.shortcutsSavedToast(saved.name) });
          } else {
            toast({ tone: "ok", title: t.shortcutsUpdatedToast(saved.name) });
          }
        }}
      />
      <ConfirmDialog
        open={Boolean(deletingItem)}
        onClose={() => {
          if (!deleting) setDeletingItem(null);
        }}
        title={deletingItem ? t.shortcutsDeleteConfirmTitle(deletingItem.name) : ""}
        description={
          deletingItem
            ? deletingItem.is_shared
              ? t.shortcutsDeleteConfirmSharedText
              : t.shortcutsDeleteConfirmPersonalText
            : undefined
        }
        confirmLabel={t.delete}
        tone="danger"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
  );
}
