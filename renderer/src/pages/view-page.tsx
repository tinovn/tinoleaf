// Read-only record detail page drawn from `infolist` (design pattern: showcase/src/patterns/chi-tiet):
// Breadcrumbs → PageHeader (title, optional custom actions slot, Edit/Delete gated by policy) →
// split main/aside cards with <dl> key-value rows or 2–3 column grids, and all 4 UI states.
import { useQuery } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  Breadcrumbs,
  Button,
  Card,
  EmptyState,
  PageGrid,
  PageHeader,
  Skeleton,
  cx,
  type DuoIconName,
} from "../tino-ui";
import { ActionDialog, actionIcon } from "../actions/action-dialog";
import { ConfirmDelete, type DeleteTarget } from "../actions/confirm-delete";
import { LinkActionButton } from "../actions/link-action";
import { actionButtonKind, actionRunKey, useCustomActionRunner } from "../actions/run-custom-action";
import { queryKeys, useApi } from "../api/queries";
import { useLocale, useText } from "../i18n";
import { EntryNode, type EntryContext, type EntryValue } from "../nodes/entries";
import { isSafeLinkUrl, pageHref, useRouter } from "../router";
import {
  isKnownEntry,
  type CustomAction,
  type Entry,
  type Infolist,
  type InfolistRecord,
  type InfolistSection,
  type Page,
  type UnknownNode,
} from "../schema";
import { ApiErrorView } from "../states/api-error-view";
import { clusterBreadcrumb, resourceNavIcon } from "../shell/cluster-nav";
import { RelationManagersSection } from "../relations/relation-section";
import { TrashedBanner } from "./trashed-banner";

export interface ViewPageActionContext {
  page: Page;
  record: InfolistRecord;
  actions: readonly CustomAction[];
}

export interface ViewPageProps {
  page: Page;
  infolist: Infolist;
  /** Optional custom header action nodes rendered before Edit/Delete. */
  headerActions?: ReactNode;
  /** Optional renderer for server-declared custom header actions once the record has loaded; by default
   * each of `page.actions` is a button that runs it (with its dialog when it has one). */
  renderActions?: (ctx: ViewPageActionContext) => ReactNode;
}

export interface InfolistViewProps {
  infolist: Infolist;
  data: Readonly<Record<string, EntryValue>>;
  ctx: EntryContext;
  /** Compact single-column stack for narrow containers such as the 640 px quick-view drawer. */
  compact?: boolean;
}

function sectionColumns(section: InfolistSection, infolist: Infolist, compact = false): 1 | 2 | 3 {
  let cols: 1 | 2 | 3 = 1;
  if (section.columns === 1 || section.columns === 2 || section.columns === 3) cols = section.columns;
  else if (section.aside) cols = 1;
  else if (infolist.columns === 2 || infolist.columns === 3) cols = infolist.columns;
  return compact && cols === 3 ? 2 : cols;
}

/** Label of an entry. An `app` entry may have none: screen readers then get the section title. */
function EntryTerm({ entry, section, className }: { entry: Entry; section: InfolistSection; className: string }) {
  if (entry.label) return <dt className={className}>{entry.label}</dt>;
  return <dt className="sr-only">{section.title ?? entry.name}</dt>;
}

function InfolistSectionCard({
  section,
  infolist,
  data,
  ctx,
  compact = false,
}: {
  section: InfolistSection;
  infolist: Infolist;
  data: Readonly<Record<string, EntryValue>>;
  ctx: EntryContext;
  compact?: boolean;
}) {
  const hasHeader = Boolean(section.title || section.description);
  const cols = sectionColumns(section, infolist, compact);
  const entries = section.entries as ReadonlyArray<Entry | UnknownNode>;

  return (
    <Card title={section.title} sub={section.description} flush>
      {cols === 1 ? (
        <dl>
          {entries.map((entry, j) => {
            const known = isKnownEntry(entry);
            const key = known ? entry.name : `unknown-${j}`;
            const app = known && entry.type === "app";
            const stacked = app || (known && entry.type === "json");
            return (
              <div
                key={key}
                className={cx(
                  stacked
                    ? "flex flex-col gap-1.5 px-5 py-3 text-sm max-sm:px-4"
                    : "flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm max-sm:px-4",
                  (hasHeader || j > 0) && "border-t border-line",
                )}
              >
                {known ? (
                  <>
                    <EntryTerm entry={entry} section={section} className="text-ink-3" />
                    <dd className={cx("min-w-0 text-ink", !app && "font-semibold", stacked ? "w-full" : "text-right")}>
                      <EntryNode entry={entry} value={data[entry.name]} ctx={ctx} />
                    </dd>
                  </>
                ) : (
                  <>
                    <dt className="sr-only">{String(entry.type)}</dt>
                    <dd className="w-full min-w-0">
                      <EntryNode entry={entry} value={undefined} ctx={ctx} />
                    </dd>
                  </>
                )}
              </div>
            );
          })}
        </dl>
      ) : (
        <dl
          className={cx(
            "grid grid-cols-1 gap-x-6 gap-y-4 px-5 py-4 text-sm max-sm:px-4",
            hasHeader && "border-t border-line",
            cols === 2 && "sm:grid-cols-2",
            cols === 3 && "sm:grid-cols-2 lg:grid-cols-3",
          )}
        >
          {entries.map((entry, j) => {
            const known = isKnownEntry(entry);
            const key = known ? entry.name : `unknown-${j}`;
            const full = !known || entry.type === "app" || entry.span === "full";
            return (
              <div key={key} className={cx("flex min-w-0 flex-col gap-1", full && "col-span-full")}>
                {known ? (
                  <>
                    <EntryTerm entry={entry} section={section} className="text-[12.5px] font-medium text-ink-3" />
                    <dd className={cx("min-w-0 text-ink", entry.type !== "app" && "font-semibold")}>
                      <EntryNode entry={entry} value={data[entry.name]} ctx={ctx} />
                    </dd>
                  </>
                ) : (
                  <>
                    <dt className="sr-only">{String(entry.type)}</dt>
                    <dd className="min-w-0">
                      <EntryNode entry={entry} value={undefined} ctx={ctx} />
                    </dd>
                  </>
                )}
              </div>
            );
          })}
        </dl>
      )}
    </Card>
  );
}

/** Pure layout component rendering infolist sections and entries; reused by documentation showcases and quick-view drawer. */
export function InfolistView({ infolist, data, ctx, compact = false }: InfolistViewProps) {
  const main = infolist.sections.filter((s) => !s.aside);
  const side = infolist.sections.filter((s) => s.aside);
  const hasSplit = !compact && main.length > 0 && side.length > 0;
  const flat = hasSplit ? [] : compact ? [...main, ...side] : main.length > 0 ? main : side;

  if (hasSplit) {
    return (
      <div className="grid grid-cols-(--cols-split) items-start gap-4">
        <div className="min-w-0 space-y-4">
          {main.map((section, i) => (
            <InfolistSectionCard key={i} section={section} infolist={infolist} data={data} ctx={ctx} />
          ))}
        </div>
        <div className="min-w-0 space-y-4">
          {side.map((section, i) => (
            <InfolistSectionCard key={i} section={section} infolist={infolist} data={data} ctx={ctx} />
          ))}
        </div>
      </div>
    );
  }

  if (!compact && flat.length > 1 && (infolist.columns === 2 || infolist.columns === 3)) {
    return (
      <PageGrid cols={infolist.columns === 3 ? 3 : 2}>
        {flat.map((section, i) => (
          <InfolistSectionCard key={i} section={section} infolist={infolist} data={data} ctx={ctx} />
        ))}
      </PageGrid>
    );
  }

  return (
    <div className="space-y-4">
      {flat.map((section, i) => (
        <InfolistSectionCard key={i} section={section} infolist={infolist} data={data} ctx={ctx} compact={compact} />
      ))}
    </div>
  );
}

function DetailLoading({ split, label }: { split: boolean; label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className={cx(split ? "grid grid-cols-(--cols-split) items-start gap-4" : "space-y-4")}
    >
      <Card>
        <Skeleton className="h-5 w-40" />
        <div className="mt-4 space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-3/4" />
        </div>
      </Card>
      {split && (
        <Card>
          <Skeleton className="h-5 w-32" />
          <div className="mt-4 space-y-3">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-4/5" />
          </div>
        </Card>
      )}
    </div>
  );
}

function ViewHeader({
  page,
  icon,
  actions,
}: {
  page: Page;
  icon?: DuoIconName;
  actions?: ReactNode;
}) {
  const resource = page.page.resource;
  return (
    <>
      {resource && (
        <Breadcrumbs
          className="mb-3"
          items={[...clusterBreadcrumb(page), [resource.label, pageHref(page.panel.path, resource.slug)], [page.page.title]]}
        />
      )}
      <PageHeader title={page.page.title} icon={icon} hue={icon ? "green" : undefined} actions={actions} />
    </>
  );
}

export function ViewPage({ page, infolist, headerActions, renderActions }: ViewPageProps) {
  const t = useText();
  const api = useApi();
  const router = useRouter();
  const locale = useLocale();
  const { timezone, path } = page.panel;
  const resource = page.page.resource;
  const recordKey = page.page.record_key;
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const custom = useCustomActionRunner({ resource: resource?.slug ?? "", panelPath: path });

  const icon = resource ? resourceNavIcon(page, resource.slug) : undefined;

  const hasSplit = infolist.sections.some((s) => !s.aside) && infolist.sections.some((s) => s.aside);
  const hasEntries = infolist.sections.some((s) => s.entries.length > 0);

  const record = useQuery({
    queryKey: queryKeys.infolist(resource?.slug ?? "", recordKey ?? ""),
    queryFn: () => api.infolist(resource!.slug, recordKey!),
    enabled: Boolean(resource && recordKey !== undefined),
    refetchOnMount: "always",
  });

  const ctx = useMemo<EntryContext>(
    () => ({
      locale,
      timezone,
      text: t,
      panelPath: path,
      resource: resource?.slug,
      recordKey,
      urls: record.data?._urls,
      appProps: record.data?._props,
      page: page.page,
    }),
    [locale, timezone, t, path, resource?.slug, recordKey, record.data?._urls, record.data?._props, page.page],
  );

  if (!resource || recordKey === undefined) {
    return <ViewHeader page={page} icon={icon} />;
  }

  if (record.isPending) {
    return (
      <>
        <ViewHeader page={page} icon={icon} />
        <DetailLoading split={hasSplit} label={t.loading} />
      </>
    );
  }

  if (record.data === undefined) {
    return (
      <>
        <ViewHeader page={page} icon={icon} />
        <ApiErrorView
          error={record.error}
          onRetry={() => void record.refetch()}
          home={pageHref(page.panel.path, "")}
        />
      </>
    );
  }

  const data = record.data;
  const listHref = pageHref(path, resource.slug);
  const editHref = pageHref(path, `${resource.slug}/${data.key}/edit`);
  const canUpdate = Boolean(page.page.can.update && data.can.update);
  const canDelete = Boolean(page.page.can.delete && data.can.delete);
  const pageActions = (page.actions ?? []).filter((a) => !a.link || isSafeLinkUrl(a.url));
  const target = {
    kind: "row" as const,
    key: data.key,
    name: page.page.title,
    expectedVersion: data.version,
  };
  const customActions = renderActions
    ? renderActions({ page, record: data, actions: pageActions })
    : pageActions.length > 0
      ? pageActions.map((action) =>
          action.link ? (
            <LinkActionButton
              key={action.name}
              action={action}
              url={action.url}
              kind={actionButtonKind(action.color)}
            />
          ) : (
            <Button
              key={action.name}
              kind={actionButtonKind(action.color)}
              icon={actionIcon(action.icon, "md")}
              disabled={custom.runningKey === actionRunKey(action.name, target)}
              onClick={() => custom.trigger(action, target)}
            >
              {action.label}
            </Button>
          ),
        )
      : null;
  const hasAnyAction = Boolean(headerActions || customActions || canUpdate || canDelete);

  const actions = hasAnyAction ? (
    <>
      {headerActions}
      {customActions}
      {canDelete && (
        <Button
          kind="secondary"
          icon={<Trash2 aria-hidden="true" className="size-[18px]" strokeWidth={2} />}
          onClick={() => setDeleting({ kind: "one", key: data.key, name: page.page.title })}
        >
          {t.delete}
        </Button>
      )}
      {canUpdate && (
        <Button
          kind="primary"
          href={editHref}
          icon={<Pencil aria-hidden="true" className="size-[18px]" strokeWidth={2} />}
        >
          {t.edit}
        </Button>
      )}
    </>
  ) : undefined;

  return (
    <>
      <ViewHeader page={page} icon={icon} actions={actions} />
      <TrashedBanner page={page} canRestore={data.can.restore} />
      {hasEntries ? (
        <InfolistView infolist={infolist} data={data.data} ctx={ctx} />
      ) : (
        <Card>
          <EmptyState icon={icon ?? "doc"} title={t.viewEmptyTitle} text={t.viewEmptyText} />
        </Card>
      )}
      <RelationManagersSection page={page} />
      <ConfirmDelete
        resource={resource.slug}
        singular={resource.singular_label}
        locale={locale}
        target={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => router.navigate(listHref, { replace: true })}
      />
      <ActionDialog
        resource={resource.slug}
        panelPath={path}
        timezone={timezone}
        state={custom.dialog}
        onClose={custom.closeDialog}
        onCompleted={custom.handleDialogCompleted}
      />
    </>
  );
}
