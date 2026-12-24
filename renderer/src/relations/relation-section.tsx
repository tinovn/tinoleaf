// Renders `page.relations` below an edit or view page (never on create, always outside parent <form>).
// - 1 relation: Card directly with heading + right action button.
// - >= 2 relations: PageTabs with per-tab loaded row counts + active Card panel. With `overview` (the record itself,
//   `Infolist.relation_tabs`) that is the first tab, and components of the application are tabs too.
import { useCallback, useId, useState, type ReactNode } from "react";
import { PageTabs, pageTabPanelProps, type PageTabItem } from "../tino-ui";
import type { RowsParams } from "../api/client";
import { useText } from "../i18n";
import { AppBlock } from "../pages/custom/app-block";
import type { AppSection, InfolistRecord, Page, RelationManager } from "../schema";
import { RelationTable } from "./relation-table";

export const relationQueryKeys = {
  all: (resource: string, key: string, relation: string) =>
    ["relation-rows", resource, key, relation] as const,
  rows: (resource: string, key: string, relation: string, params: RowsParams) =>
    ["relation-rows", resource, key, relation, params] as const,
  attachOptionsPrefix: (resource: string, key: string, relation: string) =>
    ["relation-attach-options", resource, key, relation] as const,
  attachOptions: (resource: string, key: string, relation: string, q: string) =>
    ["relation-attach-options", resource, key, relation, q] as const,
};

/** No relation has this name: slugs start with a letter or a digit. */
const OVERVIEW = "_overview";

/** Related records, or a component of the application (`Page.app_sections`). */
export type RecordSection = RelationManager | AppSection;

export const isAppSection = (section: RecordSection): section is AppSection => "component" in section;

/** Relations and components of a view page in the order the server declares, without components that got no props. */
export function recordSections(page: Page, record: InfolistRecord): RecordSection[] {
  const sections: RecordSection[] = [...(page.relations ?? [])];
  for (const section of [...(page.app_sections ?? [])].sort((a, b) => a.position - b.position)) {
    sections.splice(section.position, 0, section);
  }
  return sections.filter((section) => !isAppSection(section) || record._app_sections?.[section.name]);
}

/** Stays mounted, hidden, once opened: what the user typed is still there when they come back to the tab. */
function AppSectionPanel({
  section,
  page,
  props,
  onCount,
}: {
  section: AppSection;
  page: Page;
  props: unknown;
  onCount: (name: string, count: number | undefined) => void;
}) {
  const { name, component } = section;
  const setCount = useCallback((count: number | undefined) => onCount(name, count), [name, onCount]);
  return <AppBlock component={component} props={props} page={page.page} setCount={setCount} />;
}

export function RelationManagersSection({
  page,
  relations = page.relations,
  overview,
  appProps,
}: {
  page: Page;
  /** Components of the application need `overview`. */
  relations?: readonly RecordSection[];
  overview?: ReactNode;
  appProps?: InfolistRecord["_app_sections"];
}) {
  const t = useText();
  const tabsId = useId();
  const parentResource = page.page.resource?.slug;
  const parentKey = page.page.record_key;

  const [activeName, setActiveName] = useState<string>(() => (overview ? OVERVIEW : (relations?.[0]?.name ?? "")));
  const [counts, setCounts] = useState<Record<string, number | undefined>>({});
  const [openedApps, setOpenedApps] = useState<ReadonlySet<string>>(new Set());

  const handleTotalLoaded = useCallback((name: string, total: number | undefined) => {
    setCounts((prev) => (prev[name] === total ? prev : { ...prev, [name]: total }));
  }, []);

  if (page.page.kind === "create" || !parentResource || !parentKey || !relations || relations.length === 0) {
    return null;
  }

  const only = relations[0]!;
  if (relations.length === 1 && overview === undefined && !isAppSection(only)) {
    return (
      <div className="mt-5">
        <RelationTable
          key={`${parentResource}:${parentKey}:${only.name}`}
          page={page}
          parentResource={parentResource}
          parentKey={parentKey}
          relation={only}
        />
      </div>
    );
  }

  const active = relations.find((r) => r.name === activeName) ?? (overview === undefined ? only : undefined);
  const resolvedActive = active?.name ?? OVERVIEW;
  const open = (name: string) => {
    setActiveName(name);
    if (relations.some((r) => r.name === name && isAppSection(r))) setOpenedApps((prev) => new Set(prev).add(name));
  };
  const tabs: PageTabItem<string>[] = relations.map((r) => ({
    value: r.name,
    label: r.title,
    count: counts[r.name],
  }));
  if (overview !== undefined) tabs.unshift({ value: OVERVIEW, label: t.viewOverview });

  return (
    <div className={overview === undefined ? "mt-5 space-y-4" : "space-y-4"}>
      <PageTabs
        label={overview === undefined ? t.relationsTabsLabel : page.page.title}
        idPrefix={tabsId}
        value={resolvedActive}
        onChange={open}
        tabs={tabs}
      />
      {(!active || !isAppSection(active)) && (
        <div {...pageTabPanelProps(tabsId, resolvedActive)}>
          {active ? (
            <RelationTable
              key={`${parentResource}:${parentKey}:${active.name}`}
              page={page}
              parentResource={parentResource}
              parentKey={parentKey}
              relation={active}
              onTotalLoaded={handleTotalLoaded}
            />
          ) : (
            overview
          )}
        </div>
      )}
      {relations.map(
        (r) =>
          isAppSection(r) &&
          openedApps.has(r.name) && (
            <div key={r.name} {...pageTabPanelProps(tabsId, r.name)} hidden={r !== active}>
              <AppSectionPanel section={r} page={page} props={appProps?.[r.name]} onCount={handleTotalLoaded} />
            </div>
          ),
      )}
    </div>
  );
}
