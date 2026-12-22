// Shared serializable types for Tinoleaf documentation across Server Components, static assets, and Client UI.
import type { HighlightedLine } from "./code-highlight";

export type DocEdition = "rust" | "go" | "php";
export type DocVersion = "0.x";
export type DocPreviewKind = "table" | "form" | "stats" | "modal" | "toast";

export type DocShowcaseKind =
  | "field-text"
  | "field-textarea"
  | "field-select"
  | "field-toggle"
  | "field-number"
  | "field-money"
  | "field-date"
  | "field-datetime"
  | "field-multi-select"
  | "field-checkbox-list"
  | "field-radio"
  | "field-tags"
  | "field-file-upload"
  | "field-repeater"
  | "layout-section"
  | "layout-tabs"
  | "layout-fieldset"
  | "column-text"
  | "column-number"
  | "column-money"
  | "column-badge"
  | "column-toggle"
  | "column-date"
  | "column-image"
  | "table-reorderable"
  | "table-inline-edit"
  | "table-shortcuts"
  | "table-summaries"
  | "filter-select"
  | "filter-ternary"
  | "filter-date-range"
  | "filter-advanced"
  | "entry-text"
  | "entry-number"
  | "entry-money"
  | "entry-badge"
  | "entry-boolean"
  | "entry-date"
  | "entry-image"
  | "action-edit"
  | "action-delete"
  | "action-restore"
  | "action-force-delete"
  | "action-bulk-delete"
  | "action-custom"
  | "action-export-csv"
  | "action-import-csv"
  | "widget-stats"
  | "widget-table"
  | "widget-chart"
  | "widget-period"
  | "relation-manager"
  | "custom-page";

export type DocGalleryScope = "all" | "forms" | "tables" | "infolists" | "actions" | "widgets" | "relations" | "pages";

export interface DocHeading {
  id: string;
  level: 2 | 3;
  text: string;
}

export interface DocCardLink {
  slug: string;
  title: string;
  description: string;
}

export type DocBlockData =
  | { kind: "p"; text: string }
  | { kind: "h2"; id: string; text: string }
  | { kind: "h3"; id: string; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "steps"; items: string[] }
  | {
      kind: "code";
      lang: string;
      file?: string;
      code: string;
      lines: HighlightedLine[];
      collapsible?: boolean;
    }
  | { kind: "callout"; tone: "info" | "warn"; text: string }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "cards"; items: DocCardLink[] }
  | { kind: "preview"; preview: DocPreviewKind }
  | { kind: "showcase"; showcase: DocShowcaseKind }
  | { kind: "gallery"; scope: DocGalleryScope }
  | { kind: "demo" };

export interface DocNavPage {
  /** "" for 0.x intro, "<section>" for section overview, "<section>/<page>" for guide page. */
  slug: string;
  title: string;
  navTitle: string;
  groupTitle: string | null;
  description: string;
  section: string | null;
}

export interface DocNavSection {
  id: string;
  title: string;
  overviewSlug: string;
  items: DocNavPage[];
}

export interface DocNavTree {
  edition: DocEdition;
  intro: DocNavPage;
  sections: DocNavSection[];
  /** Ordered sequence of pages for Previous / Next navigation. */
  flatOrder: DocNavPage[];
  /** All valid slugs in this edition. */
  allSlugs: string[];
}

export interface LoadedDocPage {
  edition: DocEdition;
  slug: string;
  section: string | null;
  sectionTitle: string | null;
  groupTitle: string | null;
  title: string;
  navTitle: string;
  description: string;
  order: number;
  headings: DocHeading[];
  blocks: DocBlockData[];
  exportedMarkdown: string;
}

export interface SearchDocEntry {
  href: string;
  section: string;
  title: string;
  headings: DocHeading[];
  excerpt: string;
}
