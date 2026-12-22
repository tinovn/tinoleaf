// What every column cell receives. One cell component per column type (text, number, money, badge, toggle,
// date); `index.tsx` maps a schema column to a DataTable column with it.
import type { Text } from "../../i18n";
import type { Column, Locale, Row, Scalar, TableDensity } from "../../schema";

export interface CellContext {
  locale: Locale;
  /** Boot.panel.timezone, for date-time columns. */
  timezone: string;
  text: Text;
  /** Active row density on customizable tables (`compact` moves auxiliary sub-lines into `title`). */
  density?: TableDensity;
  /** Resource slug on the resource's main list page (enables InlineEditPopover; omitted on widgets, relations, and PageTable). */
  resourceSlug?: string;
  /** Offline save handler for static documentation showcases (throws ApiError on validation failure). */
  onInlineCellSave?: (params: { row: Row; column: string; value: Scalar }) => void | Promise<void>;
}

export interface CellProps<C extends Column> {
  column: C;
  /** Value of `row[column.name]`; null when stored as null, undefined when the server left the key out. */
  value: Scalar | undefined;
  row: Row;
  ctx: CellContext;
}

/** Row value of a column key (dotted keys such as "category.name" are flat keys of the row). */
export function cellValue(row: Row, name: string): Scalar | undefined {
  const value = row[name];
  return typeof value === "object" && value !== null ? undefined : (value as Scalar | undefined);
}

/** Empty cells (null, undefined, "") show nothing: DataTable keeps the row height. */
export const isEmpty = (value: Scalar | undefined): value is null | undefined | "" =>
  value === null || value === undefined || value === "";
