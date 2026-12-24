// Read-only record detail page drawn from `infolist` (design pattern: showcase/src/patterns/chi-tiet):
// Breadcrumbs → PageHeader (title, optional custom actions slot, Edit/Delete gated by policy) →
// split main/aside cards with <dl> key-value rows or 2–3 column grids, and all 4 UI states.
import { useQuery } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  FOCUS_RING,
  KpiStrip,
  PageGrid,
  PageHeader,
  Skeleton,
  cx,
  useTinoLink,
  type DuoIconName,
} from "../tino-ui";
import { ActionDialog, actionIcon } from "../actions/action-dialog";
import { ConfirmDelete, type DeleteTarget } from "../actions/confirm-delete";
import { isPanelUrl, LinkActionButton, linkActionUrl, NativeLinkLabel } from "../actions/link-action";
import { actionButtonKind, actionRunKey, isDuoIconName, useCustomActionRunner } from "../actions/run-custom-action";
import { queryKeys, useApi } from "../api/queries";
import { useLocale, useText } from "../i18n";
import { EntryNode, type EntryContext, type EntryValue } from "../nodes/entries";
import { TONE } from "../nodes/entries/badge-entry";
import { isEmpty } from "../nodes/entries/entry-props";
import { isSafeLinkUrl, pageHref, useRouter } from "../router";
import {
  isKnownEntry,
  type CustomAction,
  type Entry,
  type Infolist,
  type InfolistRecord,
  type InfolistSection,
  type Page,
  type RelationManager,
  type Scalar,
  type SectionLead,
  type UnknownNode,
} from "../schema";
import { CompactRelation } from "../relations/compact-relation";
import { ApiErrorView } from "../states/api-error-view";
import { resourceNavIcon } from "../shell/cluster-nav";
import { initialsOf } from "../shell/panel-shell";
import { PreviewRelation } from "../relations/preview-relation";
import {
  isAppSection,
  RelationManagersSection,
  recordSections,
  type OverviewTabs,
  type RecordSection,
} from "../relations/relation-section";
import { AppBlock } from "./custom/app-block";
import { PageTrail } from "./page-trail";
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
  /** Drawn below the sections of the main column, and of the side column. */
  mainEnd?: ReactNode;
  sideEnd?: ReactNode;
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

/** The record a section is about: its initials, its name and a second line. */
function LeadRow({ lead }: { lead: SectionLead }) {
  return (
    <div className="flex items-center gap-3 px-5 pb-3 text-sm max-sm:px-4">
      <span aria-hidden="true" className="shrink-0">
        <Avatar initials={initialsOf(lead.name)} hue="blue" size={40} />
      </span>
      <div className="min-w-0">
        <p className="text-[15px] leading-snug font-semibold break-words text-ink">{lead.name}</p>
        {lead.sub && <p className="text-[13px] break-words text-ink-3">{lead.sub}</p>}
      </div>
    </div>
  );
}

/** The link at the end of a section's title row: a page of the panel opens in place, any other address loads. */
function SectionLink({ text, url, base }: { text: string; url: string; base?: string }) {
  const { Link } = useTinoLink();
  return (
    <Link
      href={url}
      className={cx(
        "rounded-sm text-[13.5px] font-semibold whitespace-nowrap text-brand-ink underline-offset-2 hover:underline",
        FOCUS_RING,
      )}
    >
      {base !== undefined && isPanelUrl(url, base) ? text : <NativeLinkLabel label={text} />}
    </Link>
  );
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
  const head = section.name ? ctx.sections?.[section.name] : undefined;
  const link = section.link && isSafeLinkUrl(head?.url) && (
    <SectionLink text={section.link} url={head.url} base={ctx.panelPath} />
  );
  const hasTitle = Boolean(section.title || section.description || link);
  const hasHeader = hasTitle || Boolean(head?.lead);
  const cols = sectionColumns(section, infolist, compact);
  const entries = section.entries as ReadonlyArray<Entry | UnknownNode>;

  return (
    <Card title={section.title} sub={section.description} action={link || undefined} flush>
      {head?.lead && (
        <div className={hasTitle ? undefined : "pt-5 max-sm:pt-4"}>
          <LeadRow lead={head.lead} />
        </div>
      )}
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

/** A section and its place among the declared ones: a key that stays when a section before it is hidden. */
type ShownSection = InfolistSection & { at: number };

/** The sections this record has, and with `hide_empty` what is left once entries without a value are gone. */
function visibleSections(
  { sections, hide_empty }: Infolist,
  data: Readonly<Record<string, EntryValue>>,
  heads: InfolistRecord["_sections"],
): ShownSection[] {
  const placed = sections
    .map((section, at) => ({ ...section, at }))
    .filter((section) => !section.name || heads?.[section.name]);
  if (!hide_empty) return placed;
  const kept = placed.map((section) => ({
    ...section,
    entries: section.entries.filter((entry) => {
      if (!isKnownEntry(entry) || entry.type === "app") return true;
      const value = data[entry.name];
      return Array.isArray(value) ? value.length > 0 : !isEmpty(value as Scalar | undefined);
    }),
  }));
  return kept.filter(
    (section) => section.entries.length > 0 || (section.name && heads?.[section.name]?.lead),
  ) as ShownSection[];
}

/** Notes on a line of their own under the values, and every cell as high as the highest, all starting at the top. */
const FACT_CELLS =
  "[&_[data-kpi-value]+*]:basis-full [&>div]:auto-rows-fr [&_[data-kpi-cell]]:items-start [&_[data-kpi-cell]]:py-3.5";

/** Three to five values people look for first, in a strip under the title. */
function FactStrip({ infolist, record, ctx }: { infolist: Infolist; record: InfolistRecord; ctx: EntryContext }) {
  if (!infolist.facts) return null;
  return (
    <KpiStrip
      className={cx("mb-4", FACT_CELLS)}
      ariaLabel={ctx.text.viewFacts}
      items={infolist.facts.filter((fact) => isKnownEntry(fact) && fact.name in record.data).map((fact) => {
        const note = record._notes?.[fact.name];
        return {
          id: fact.name,
          label: fact.label ?? fact.name,
          value: <EntryNode entry={fact} value={record.data[fact.name]} ctx={ctx} />,
          note: note?.text,
          tone: note?.color ? TONE[note.color] : undefined,
        };
      })}
    />
  );
}

/**
 * Pure layout component rendering infolist sections and entries; reused by documentation showcases and quick-view drawer.
 * Both columns stay the same elements when `hide_empty` takes a section away: an `app` entry keeps its state.
 */
export function InfolistView({ infolist, data, ctx, mainEnd, sideEnd, compact = false }: InfolistViewProps) {
  const sections = visibleSections(infolist, data, ctx.sections);
  const main = sections.filter((s) => !s.aside);
  const side = sections.filter((s) => s.aside);
  const cards = (shown: ShownSection[]) =>
    shown.map((section) => (
      <InfolistSectionCard
        key={section.at}
        section={section}
        infolist={infolist}
        data={data}
        ctx={ctx}
        compact={compact}
      />
    ));

  const oneColumn = infolist.sections.every((s) => Boolean(s.aside) === Boolean(infolist.sections[0]?.aside));
  const cols = infolist.columns === 2 || infolist.columns === 3 ? infolist.columns : undefined;
  if (!compact && !mainEnd && !sideEnd && oneColumn && infolist.sections.length > 1 && cols) {
    return <PageGrid cols={cols}>{cards(sections)}</PageGrid>;
  }

  const hasMain = main.length > 0 || Boolean(mainEnd);
  const hasSide = side.length > 0 || Boolean(sideEnd);
  return (
    <div className={!compact && hasMain && hasSide ? "grid grid-cols-(--cols-split) items-start gap-4" : "space-y-4"}>
      {hasMain && (
        <div key="main" className="min-w-0 space-y-4">
          {cards(main)}
          {mainEnd}
        </div>
      )}
      {hasSide && (
        <div key="side" className="min-w-0 space-y-4">
          {cards(side)}
          {sideEnd}
        </div>
      )}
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
  infolist,
  record,
}: {
  page: Page;
  icon?: DuoIconName;
  actions?: ReactNode;
  infolist?: Infolist;
  record?: InfolistRecord;
}) {
  const tile = record?._tile && isDuoIconName(record._tile.icon) ? record._tile : undefined;
  const status = infolist?.badge?.options.find((option) => option.value === String(record?.data[infolist.badge!.name]));
  return (
    <>
      <PageTrail page={page} />
      <PageHeader
        title={page.page.title}
        sub={record?._subtitle}
        icon={tile ? (tile.icon as DuoIconName) : icon}
        hue={tile ? tile.hue : icon ? "green" : undefined}
        badge={status && [TONE[status.color], status.label]}
        actions={actions}
      />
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
      colors: record.data?._colors,
      sections: record.data?._sections,
      page: page.page,
    }),
    [locale, timezone, t, path, resource?.slug, recordKey, record.data, page.page],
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
  // The server refuses to save a record in the trash: it is restored first.
  const canUpdate = Boolean(page.page.can.update && data.can.update && !data.can.trashed);
  const canDelete = Boolean(page.page.can.delete && data.can.delete);
  const pageActions = (page.actions ?? []).filter((a) => !a.link || linkActionUrl(a, a.url));
  // One main button: Edit, or without it the first green action.
  const primary = canUpdate ? undefined : pageActions.find((a) => a.color === "success");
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
              kind={actionButtonKind(action.color, "secondary", action === primary)}
            />
          ) : (
            <Button
              key={action.name}
              kind={actionButtonKind(action.color, "secondary", action === primary)}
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

  const sections = recordSections(page, data).filter((section) => isAppSection(section) || !section.compact);
  const tables = sections.filter((section): section is RelationManager => !isAppSection(section));
  const apps = sections.filter(isAppSection);
  const inTabs = Boolean(infolist.relation_tabs) && (tables.length > 1 || apps.length > 0 || tables.some((table) => table.preview));
  const listsAt = (place: "main" | "aside", tabs?: OverviewTabs) => {
    const previews = (relation: RelationManager) => place === "main" && tabs && relation.preview;
    const lists = (page.relations ?? []).filter((relation) => relation.compact === place || previews(relation));
    if (lists.length === 0) return undefined;
    return lists.map((relation) =>
      relation.compact ? (
        <CompactRelation
          key={`${data.key}:${relation.name}`}
          page={page}
          relation={relation}
          hideEmpty={infolist.hide_empty}
        />
      ) : (
        <PreviewRelation
          key={`${data.key}:${relation.name}`}
          page={page}
          relation={relation}
          hideEmpty={infolist.hide_empty}
          onTotal={tabs!.setTotal}
          onOpen={tabs!.open}
        />
      ),
    );
  };
  const hasCards = visibleSections(infolist, data.data, data._sections).some(
    (section) => section.entries.length > 0 || (section.name && data._sections?.[section.name]?.lead),
  );
  const overview = (tabs?: OverviewTabs) => {
    const mainEnd = listsAt("main", tabs);
    const sideEnd = listsAt("aside");
    return mainEnd || sideEnd || hasCards ? (
      <InfolistView infolist={infolist} data={data.data} ctx={ctx} mainEnd={mainEnd} sideEnd={sideEnd} />
    ) : (
      <Card>
        <EmptyState icon={icon ?? "doc"} title={t.viewEmptyTitle} text={t.viewEmptyText} />
      </Card>
    );
  };

  const facts = <FactStrip infolist={infolist} record={data} ctx={ctx} />;
  // Without tabs, components declared before the first table stand above the tables, the others below.
  const firstTable = tables[0] ? sections.indexOf(tables[0]) : 0;
  const appCards = (shown: readonly RecordSection[]) =>
    shown.filter(isAppSection).map((app) => (
      <Card
        key={`${data.key}:${app.name}`}
        className="mt-5"
        title={app.title}
        icon={isDuoIconName(app.icon) ? app.icon : undefined}
        divider
      >
        <AppBlock component={app.component} props={data._app_sections?.[app.name]} page={page.page} />
      </Card>
    ));

  return (
    <>
      <ViewHeader page={page} icon={icon} actions={actions} infolist={infolist} record={data} />
      <TrashedBanner page={page} canRestore={data.can.restore} />
      {inTabs ? (
        <RelationManagersSection
          key={data.key}
          page={page}
          relations={sections}
          appProps={data._app_sections}
          overview={(tabs) => (
            <>
              {facts}
              {overview(tabs)}
            </>
          )}
        />
      ) : (
        <>
          {facts}
          {overview()}
          {appCards(sections.slice(0, firstTable))}
          <RelationManagersSection page={page} relations={tables} />
          {appCards(sections.slice(firstTable))}
        </>
      )}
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
