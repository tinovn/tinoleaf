// Renders `page.relations` below an edit or view page (never on create, always outside parent <form>).
// - 1 relation: Card directly with heading + right action button.
// - >= 2 relations: PageTabs with per-tab loaded row counts + active Card panel.
import { useCallback, useId, useState } from "react";
import { PageTabs, pageTabPanelProps, type PageTabItem } from "../tino-ui";
import type { RowsParams } from "../api/client";
import { useText } from "../i18n";
import type { Page } from "../schema";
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

export function RelationManagersSection({ page }: { page: Page }) {
  const t = useText();
  const tabsId = useId();
  const relations = page.relations;
  const parentResource = page.page.resource?.slug;
  const parentKey = page.page.record_key;

  const [activeName, setActiveName] = useState<string>(() => relations?.[0]?.name ?? "");
  const [counts, setCounts] = useState<Record<string, number>>({});

  const handleTotalLoaded = useCallback((name: string, total: number) => {
    setCounts((prev) => (prev[name] === total ? prev : { ...prev, [name]: total }));
  }, []);

  if (page.page.kind === "create" || !parentResource || !parentKey || !relations || relations.length === 0) {
    return null;
  }

  if (relations.length === 1) {
    const only = relations[0]!;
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

  const resolvedActive = relations.some((r) => r.name === activeName) ? activeName : relations[0]!.name;
  const activeRelation = relations.find((r) => r.name === resolvedActive) ?? relations[0]!;
  const tabs: PageTabItem<string>[] = relations.map((r) => ({
    value: r.name,
    label: r.title,
    count: counts[r.name],
  }));

  return (
    <div className="mt-5 space-y-4">
      <PageTabs
        label={t.relationsTabsLabel}
        idPrefix={tabsId}
        value={resolvedActive}
        onChange={setActiveName}
        tabs={tabs}
      />
      <div {...pageTabPanelProps(tabsId, resolvedActive)}>
        <RelationTable
          key={`${parentResource}:${parentKey}:${activeRelation.name}`}
          page={page}
          parentResource={parentResource}
          parentKey={parentKey}
          relation={activeRelation}
          onTotalLoaded={handleTotalLoaded}
        />
      </div>
    </div>
  );
}
