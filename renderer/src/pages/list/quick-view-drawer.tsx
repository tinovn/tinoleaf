// Right-side quick-view drawer on a resource list page (`Table.quick_view`, schema v1.20).
// Reuses `GET {path}/_infolist/{resource}/{key}`, `InfolistView compact`, `TrashedBanner`,
// and record actions (`expected_version` compatible). Stepping between viewable rows uses
// `replaceState`, while closing after opening from the list calls `history.back()`.
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Drawer, Skeleton, useTinoLink } from "../../tino-ui";
import { ActionDialog, actionIcon } from "../../actions/action-dialog";
import { ConfirmDelete, type DeleteTarget } from "../../actions/confirm-delete";
import { ConfirmForceDelete, type ForceDeleteTarget } from "../../actions/confirm-force-delete";
import { LinkActionButton, linkActionUrl } from "../../actions/link-action";
import { actionButtonKind, actionRunKey, isCustomAction, useCustomActionRunner } from "../../actions/run-custom-action";
import { queryKeys, useApi } from "../../api/queries";
import { useLocale, useText } from "../../i18n";
import type { EntryContext } from "../../nodes/entries";
import { redirectHref } from "../../actions/run-bulk-delete";
import { pageHref, useRouter } from "../../router";
import type { CustomAction, Infolist, Page, Row, Table } from "../../schema";
import { ApiErrorView } from "../../states/api-error-view";
import { TrashedBanner } from "../trashed-banner";
import { InfolistView } from "../view-page";

export interface QuickViewDrawerProps {
  page: Page;
  table: Table;
  infolist: Infolist;
  /** Active record key from `?preview=<key>`, or `null` when closed. */
  recordKey: string | null;
  /** Rows on the current list page where `_can.view === true`, in display order. */
  viewableRows: readonly Row[];
  /** Fallback row display title while `_infolist` is loading or on error. */
  rowNameOf: (row: Row) => string;
  /** Switches to another record in place (`replaceState`). */
  onStep: (nextKey: string) => void;
  /** Closes the drawer (`history.back()` when opened from list, or `replaceState` when opened from URL). */
  onClose: () => void;
}

function QuickViewSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-4">
      <Card>
        <Skeleton className="h-5 w-40" />
        <div className="mt-4 space-y-3">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-2/3" />
        </div>
      </Card>
    </div>
  );
}

export function QuickViewDrawer({
  page,
  table,
  infolist,
  recordKey,
  viewableRows,
  rowNameOf,
  onStep,
  onClose,
}: QuickViewDrawerProps) {
  const t = useText();
  const api = useApi();
  const router = useRouter();
  const locale = useLocale();
  const { Link: RouterLink } = useTinoLink();
  const { timezone, path } = page.panel;
  const resource = page.page.resource;
  const resourceSlug = resource?.slug ?? "";

  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const [forceDeleting, setForceDeleting] = useState<ForceDeleteTarget | null>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const custom = useCustomActionRunner({ resource: resourceSlug, panelPath: path, replaceRedirect: true });

  const open = recordKey !== null;

  const recordQuery = useQuery({
    queryKey: queryKeys.infolist(resourceSlug, recordKey ?? ""),
    queryFn: () => api.infolist(resourceSlug, recordKey!),
    enabled: open && Boolean(resourceSlug),
    refetchOnMount: "always",
  });

  // Guard against ever rendering a mismatched record while switching keys rapidly.
  const record = recordQuery.data && recordQuery.data.key === recordKey ? recordQuery.data : undefined;

  const currentIndex = useMemo(
    () => (recordKey !== null ? viewableRows.findIndex((row) => row._key === recordKey) : -1),
    [recordKey, viewableRows],
  );
  const currentRow = currentIndex >= 0 ? viewableRows[currentIndex] : undefined;
  const prevRow = currentIndex > 0 ? viewableRows[currentIndex - 1] : undefined;
  const nextRow = currentIndex >= 0 && currentIndex < viewableRows.length - 1 ? viewableRows[currentIndex + 1] : undefined;

  const hasChildOverlay = Boolean(deleting || forceDeleting || custom.dialog);

  // Keyboard shortcuts Alt+ArrowUp / Alt+ArrowDown to step through viewable rows inside the drawer.
  useEffect(() => {
    if (!open || hasChildOverlay) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key === "ArrowUp" && prevRow) {
        e.preventDefault();
        onStep(prevRow._key);
      } else if (e.key === "ArrowDown" && nextRow) {
        e.preventDefault();
        onStep(nextRow._key);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, hasChildOverlay, prevRow, nextRow, onStep]);

  const tableActionTypes = useMemo(() => new Set((table.actions ?? []).map((a) => a.type)), [table.actions]);
  const tableCustomActions = useMemo(
    () => (table.actions ?? []).filter(isCustomAction),
    [table.actions],
  );

  const viewedKey = record?.key ?? recordKey ?? undefined;
  const viewedTrashed = Boolean(record?.can.trashed);
  const syntheticViewPage = useMemo<Page>(
    () => ({
      ...page,
      page: {
        ...page.page,
        kind: "view",
        record_key: viewedKey,
        trashed: viewedTrashed,
      },
    }),
    [page, viewedKey, viewedTrashed],
  );

  const entryCtx = useMemo<EntryContext>(
    () => ({
      locale,
      timezone,
      text: t,
      panelPath: path,
      resource: resourceSlug,
      recordKey: viewedKey,
      urls: record?._urls,
      appProps: record?._props,
      colors: record?._colors,
      sections: record?._sections,
      page: syntheticViewPage.page,
    }),
    [locale, timezone, t, path, resourceSlug, viewedKey, record, syntheticViewPage],
  );

  const mergedActions = useMemo<CustomAction[]>(() => {
    if (!record || record.can.trashed) return [];
    const seen = new Set<string>();
    const list: CustomAction[] = [];
    for (const action of record.actions ?? []) {
      if (action.link && !linkActionUrl(action, action.url)) continue;
      if (seen.has(action.name)) continue;
      seen.add(action.name);
      list.push(action);
    }
    for (const action of tableCustomActions) {
      if (seen.has(action.name)) continue;
      const allowed = currentRow?._can.actions?.[action.name] ?? record.can.actions?.[action.name];
      if (!allowed) continue;
      if (action.link) {
        const resolvedUrl = currentRow?._action_urls?.[action.name] ?? action.url;
        if (!linkActionUrl(action, resolvedUrl)) continue;
        seen.add(action.name);
        list.push({ ...action, url: resolvedUrl });
      } else {
        seen.add(action.name);
        list.push(action);
      }
    }
    return list;
  }, [record, tableCustomActions, currentRow]);

  const fallbackTitle = currentRow
    ? rowNameOf(currentRow)
    : resource && recordKey
      ? `${resource.singular_label} ${recordKey}`
      : t.quickViewButton;
  const heading = record?.title || fallbackTitle;
  const sub = resource ? resource.label : undefined;

  const canOpenViewPage = Boolean(record?.can.view && tableActionTypes.has("view") && resourceSlug && recordKey);
  const viewHref = canOpenViewPage ? pageHref(path, `${resourceSlug}/${recordKey}`) : undefined;
  const canUpdate = Boolean(record && !record.can.trashed && tableActionTypes.has("edit") && record.can.update);
  const canDelete = Boolean(record && !record.can.trashed && tableActionTypes.has("delete") && record.can.delete);
  const canForceDelete = Boolean(
    record && record.can.trashed && tableActionTypes.has("force_delete") && record.can.force_delete,
  );

  const editHref = record && resourceSlug ? pageHref(path, `${resourceSlug}/${record.key}/edit`) : undefined;
  const actionTarget = record
    ? {
        kind: "row" as const,
        key: record.key,
        name: heading,
        expectedVersion: record.version,
      }
    : null;

  const footer = recordQuery.isError ? (
    <Button kind="secondary" className="max-sm:w-full" onClick={onClose}>
      {t.quickViewClose}
    </Button>
  ) : record && (mergedActions.length > 0 || canUpdate || canDelete || canForceDelete) ? (
    <>
      {mergedActions.map((action) =>
        action.link ? (
          <span key={action.name} className="contents [&>a]:max-sm:flex-auto">
            <LinkActionButton action={action} url={action.url} kind={actionButtonKind(action.color)} />
          </span>
        ) : (
          <Button
            key={action.name}
            kind={actionButtonKind(action.color)}
            className="max-sm:flex-auto"
            icon={actionIcon(action.icon, "md")}
            disabled={actionTarget !== null && custom.runningKey === actionRunKey(action.name, actionTarget)}
            onClick={() => actionTarget && custom.trigger(action, actionTarget)}
          >
            {action.label}
          </Button>
        ),
      )}
      {canDelete && (
        <Button
          kind="secondary"
          className="max-sm:flex-auto"
          icon={<Trash2 aria-hidden="true" className="size-[18px]" strokeWidth={2} />}
          onClick={() => setDeleting({ kind: "one", key: record.key, name: heading })}
        >
          {t.delete}
        </Button>
      )}
      {canForceDelete && (
        <Button
          kind="danger"
          className="max-sm:flex-auto"
          icon={<Trash2 aria-hidden="true" className="size-[18px]" strokeWidth={2} />}
          onClick={() => setForceDeleting({ kind: "one", key: record.key, name: heading })}
        >
          {t.forceDelete}
        </Button>
      )}
      {canUpdate && editHref && (
        <Button
          kind="primary"
          href={editHref}
          className="max-sm:basis-full"
          icon={<Pencil aria-hidden="true" className="size-[18px]" strokeWidth={2} />}
        >
          {t.edit}
        </Button>
      )}
    </>
  ) : undefined;

  const handleStepPrev = () => {
    if (!prevRow) return;
    // Move focus to the remaining sibling button before this button becomes disabled at the first row,
    // so keyboard focus never drops out of the drawer to document.body.
    if (currentIndex - 1 === 0) {
      const prevEl = navRef.current?.querySelector<HTMLButtonElement>('[data-qv-nav="prev"]');
      if (prevEl && document.activeElement === prevEl) {
        navRef.current?.querySelector<HTMLButtonElement>('[data-qv-nav="next"]')?.focus();
      }
    }
    onStep(prevRow._key);
  };

  const handleStepNext = () => {
    if (!nextRow) return;
    if (currentIndex + 1 === viewableRows.length - 1) {
      const nextEl = navRef.current?.querySelector<HTMLButtonElement>('[data-qv-nav="next"]');
      if (nextEl && document.activeElement === nextEl) {
        navRef.current?.querySelector<HTMLButtonElement>('[data-qv-nav="prev"]')?.focus();
      }
    }
    onStep(nextRow._key);
  };

  return (
    <>
      <Drawer open={open} onClose={onClose} size="lg" title={heading} sub={sub} footer={footer}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <div ref={navRef} className="flex items-center gap-1.5">
            <Button
              kind="secondary"
              size="sm"
              data-qv-nav="prev"
              aria-label={t.quickViewPrev}
              title={t.quickViewPrev}
              disabled={!prevRow}
              onClick={handleStepPrev}
              icon={<ChevronUp aria-hidden="true" className="size-4" strokeWidth={2} />}
            />
            <Button
              kind="secondary"
              size="sm"
              data-qv-nav="next"
              aria-label={t.quickViewNext}
              title={t.quickViewNext}
              disabled={!nextRow}
              onClick={handleStepNext}
              icon={<ChevronDown aria-hidden="true" className="size-4" strokeWidth={2} />}
            />
            {currentIndex >= 0 && (
              <span className="ml-1 text-xs font-medium text-ink-3 tabular-nums">
                {t.quickViewPosition(currentIndex + 1, viewableRows.length)}
              </span>
            )}
          </div>
          {viewHref && (
            <RouterLink
              href={viewHref}
              className="inline-flex items-center gap-1 text-sm font-semibold text-brand-ink hover:underline"
            >
              <span>{t.quickViewOpenDetail}</span>
              <ArrowUpRight aria-hidden="true" className="size-4" strokeWidth={2} />
            </RouterLink>
          )}
        </div>

        {recordQuery.isPending || (!record && !recordQuery.isError) ? (
          <QuickViewSkeleton label={t.quickViewLoading} />
        ) : recordQuery.isError ? (
          <ApiErrorView error={recordQuery.error} onRetry={() => void recordQuery.refetch()} />
        ) : record ? (
          <>
            {record.can.trashed && (
              <TrashedBanner
                page={syntheticViewPage}
                canRestore={Boolean(record.can.restore)}
                onRestored={() => void recordQuery.refetch()}
              />
            )}
            <InfolistView infolist={infolist} data={record.data} ctx={entryCtx} compact />
          </>
        ) : null}
      </Drawer>

      {resource && (
        <>
          <ActionDialog
            resource={resourceSlug}
            panelPath={path}
            timezone={timezone}
            replaceRedirect
            state={custom.dialog}
            onClose={custom.closeDialog}
            onCompleted={custom.handleDialogCompleted}
          />
          <ConfirmDelete
            resource={resourceSlug}
            singular={resource.singular_label}
            locale={locale}
            softDeletes={Boolean(table.soft_deletes)}
            target={deleting}
            onClose={() => setDeleting(null)}
            onDeleted={(result) => {
              const href = redirectHref(path, result?.redirect);
              if (href) {
                router.navigate(href, { replace: true });
              } else {
                onClose();
              }
            }}
          />
          <ConfirmForceDelete
            resource={resourceSlug}
            singular={resource.singular_label}
            locale={locale}
            target={forceDeleting}
            onClose={() => setForceDeleting(null)}
            onDeleted={(result) => {
              const href = redirectHref(path, result.redirect);
              if (href) {
                router.navigate(href, { replace: true });
              } else {
                onClose();
              }
            }}
          />
        </>
      )}
    </>
  );
}
