// Catalog of real Tinoleaf components (from schema/v1/tinoleaf.schema.json, crates/tinoleaf, go/, and php/).
// Drives the visual Component Library gallery (`:::gallery`) and Markdown `.md` exports.
import type { Lang } from "../i18n";
import type { DocEdition, DocGalleryScope, DocShowcaseKind } from "../lib/docs-types";
import rawCatalog from "./component-catalog.json";

export type ComponentGroupKey =
  | "fields"
  | "layout"
  | "columns"
  | "filters"
  | "entries"
  | "actions"
  | "widgets"
  | "relations"
  | "pages";

export interface ComponentCatalogItem {
  id: DocShowcaseKind;
  slug: string;
  group: ComponentGroupKey;
  schemaType: string;
  rustName: string;
  goName: string;
  phpName: string;
  title: Record<Lang, string>;
  summary: Record<Lang, string>;
}

export const COMPONENT_GROUP_LABELS: Record<ComponentGroupKey, Record<Lang, string>> = rawCatalog.groupLabels;

export const COMPONENT_CATALOG: readonly ComponentCatalogItem[] = rawCatalog.items as ComponentCatalogItem[];

const SCOPE_GROUPS: Record<DocGalleryScope, readonly ComponentGroupKey[]> =
  rawCatalog.scopeGroups as Record<DocGalleryScope, readonly ComponentGroupKey[]>;

export function getGalleryGroups(scope: DocGalleryScope): Array<{
  key: ComponentGroupKey;
  items: ComponentCatalogItem[];
}> {
  return SCOPE_GROUPS[scope].map((key) => ({
    key,
    items: COMPONENT_CATALOG.filter((item) => item.group === key),
  }));
}

export function componentDisplayName(item: ComponentCatalogItem, edition: DocEdition): string {
  if (edition === "go") return item.goName;
  if (edition === "php") return item.phpName;
  return item.rustName;
}
